---
name: billable-resources-by-provider
description: "Use when you need to find what is still billing at a cloud, GPU or model API provider. How to list it, which stopped states still charge, and what ends the charge."
---
# Billable resources by provider

Read when: you have to list what can still bill at a provider, or decide whether stop is enough.

Checked in each provider's documentation on 2026-12-24. Commands and billing rules change: open the current page before you rely on a row. Prices are left out on purpose.

## The trap

Stopped is not free. Compute usually ends while disks, reserved addresses and permanent volumes go on. Deleting ends the charge and can take the data with it, so list first, copy what matters, then delete.

## GPU rental: RunPod

| What | List it | Still charges after stopping | Ends the charge |
|---|---|---|---|
| Pods | `runpodctl pod list --all` | the volume disk, at a higher rate than while running; an attached network volume until the volume itself is deleted | `runpodctl pod delete <pod-id>` |
| Serverless endpoints | `runpodctl serverless list --include-workers` | active workers run all the time; container disk and network volumes | set minimum workers to 0, or delete the endpoint; an attached network volume bills until it is deleted itself |
| Network volumes | `runpodctl network-volume list` | billed whether or not anything uses them | delete the volume |

- Without `--all`, the pod list leaves out stopped pods.
- A serverless worker also bills while it starts and loads the model, and during the idle timeout after a job.
- At a zero balance, pods are stopped, and pods without a network volume are terminated with their data.

## Virtual machines

| Provider | List it | Still charges after stopping | Ends the charge |
|---|---|---|---|
| AWS EC2 | `aws ec2 describe-instances --region <region>` | EBS volumes, Elastic IP addresses | terminate, then check volumes and addresses |
| Azure | `az vm list -d` | a VM shown as `Stopped` still bills compute; disks bill even when deallocated | `az vm deallocate`; delete disks and addresses you no longer need |
| Google Compute Engine | `gcloud compute instances list` | disks, snapshots, external IP addresses | delete the instance, then the leftovers |

Deleting an instance can leave these behind, so list them on their own:

| Provider | Disks | Addresses | Snapshots |
|---|---|---|---|
| AWS EC2 | `aws ec2 describe-volumes --region <region>` | `aws ec2 describe-addresses --region <region>` | `aws ec2 describe-snapshots --owner-ids self --region <region>` |
| Azure | `az disk list` | `az network public-ip list` | `az snapshot list` |
| Google Compute Engine | `gcloud compute disks list` | `gcloud compute addresses list` | `gcloud compute snapshots list` |

- Each AWS command covers one region. Repeat it for each region you might have used.
- The Azure commands cover the current subscription, the Google ones the current project. Check the others.
- On Azure, shutting down from inside the machine leaves it allocated and billed.

## Model APIs: batch jobs

A batch keeps working after your script exits.

| Provider | List it | Stop it | What you still pay |
|---|---|---|---|
| Anthropic | `GET /v1/messages/batches` | cancel the batch | requests that succeeded; cancelled and expired ones are not billed |
| OpenAI | `GET /v1/batches` | `POST /v1/batches/{batch_id}/cancel` | completed work |

- Anthropic lists only the batches of the workspace the key belongs to. Check each workspace.
- An OpenAI cancel can take up to 10 minutes while requests in flight finish.

## A provider that is not listed

Find these five answers in its documentation and add a dated row:

1. Which command or console page lists every resource, and whether it hides stopped ones.
2. What scope one listing covers: region, project, workspace, team.
3. What goes on charging after stop.
4. What delete removes, data included.
5. What happens at a zero balance or an unpaid bill.

Also look at things that start new charges on their own: autoscaling minimums, scheduled jobs, scheduled agents, automatic top-up.
