# Platform table

Read when: the platform is known.

## How to pick and how to go back

| Platform | Picking | Going back |
|---|---|---|
| One virtual server with a process manager or service unit | Release directories; two local instances if no blip is allowed | Move the current link to the previous release and reload |
| Container orchestrator | Rolling is the usual default; canary or blue-green need extra routing | Return to the previous revision, for Kubernetes deployments `kubectl rollout undo` |
| Managed application platform | Use what the platform offers for preview, gradual traffic and promotion | Promote or redeploy the previous deployment |

Check the exact command and its limits in the platform's documentation before you write it into the rollback list. None of these undoes database changes.
