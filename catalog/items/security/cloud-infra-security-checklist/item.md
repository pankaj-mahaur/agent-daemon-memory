---
name: cloud-infra-security-checklist
description: "Use when reviewing a cloud account, CI pipeline or hosting setup: who can access what, whether storage or a database is public, and whether backups restore. Read-only checks with pass or fail."
---
# Cloud and CI security checklist

Read when: a cloud, pipeline or hosting setup needs a security review.

## How to use it

- Work read-only: list and get calls only. Every change is a separate, planned step.
- Mark each row pass, fail, not applicable or not checked, with the evidence. An unverified row is never a pass.
- Keep secret values out of the evidence; record names and dates.
- A console setting can say "private" while a policy or a second rule grants access. Check the effective access.
- Confirm command flags in the tool's help before you run them.

## Check first: the usual leaks

Public storage, a publicly reachable database, default or shared credentials, open admin ports, over-broad roles, a secret committed to a repository.

## Identity

| Check | Fail | Pass | Prove it |
|---|---|---|---|
| Root account | used daily or has keys | kept for emergencies, multi-factor on | credential report, last use |
| Privileged users | password only | multi-factor on all | user list with factor status |
| Workload and pipeline credentials | long-lived keys | roles or workload identity | list access keys and their age |
| Permissions | all actions on all resources | named actions on named resources (two read actions on one bucket) | read the attached policies |
| Leftovers | unused users and keys | removed, reviewed on a schedule | last-used dates |

## Secrets

| Check | Fail | Pass | Prove it |
|---|---|---|---|
| Storage | in code, images, plain config | managed secret store with access logging | secret scan of the history and images |
| Rotation | never | automatic for databases; API keys at least quarterly (heuristic) | last-rotation date per secret |
| Leakage | in logs or error text | masked | search recent logs for key patterns |

After a rotation, confirm the application reads the new value and not a cached copy.

## Network and storage

| Check | Fail | Pass | Prove it |
|---|---|---|---|
| Database reach | public address open | private, app network only | list rules open to any source (the all-zero IPv4 or IPv6 range) and justify each |
| Admin and database ports (22, 3389, 5432, 3306) | open to the internet | VPN or jump host | same list |
| Outbound | unrestricted by habit | limited where practical | egress rules |
| Object storage | public read or write | blocked at account level; deliberate public site excepted | account-level and bucket-level settings |

## Logging and alerts

| Check | Fail | Pass | Prove it |
|---|---|---|---|
| Admin audit log | off or one region | all regions, central, out of reach of a compromised workload | make a harmless event and see it arrive |
| Retention | default, unknown | set; 90 days is a common floor, check your obligations | retention setting |
| Alerts | none | new admin, new key, public exposure, spend spike | list alert rules and their recipients |
| Sensitive data | passwords, tokens, card data logged | never logged | sample the logs |

## CI and CD

| Check | Fail | Pass | Prove it |
|---|---|---|---|
| Third-party actions and images | tag or branch (can be moved) | full commit id or digest | search workflow files for references that are not a full commit id or digest |
| Job token | broad default | read-only, raised per job | the permissions block and the repository default token setting |
| Cloud login | stored keys | federation, trust limited to this repository and branch or environment | the federation trust condition; stored secret names |
| Builds from forks | secrets available, or fork code run under an event that carries them | neither | list workflows run by events that carry secrets for forks |
| Titles, branch names and other outside text | pasted into a shell line | passed as variables | search run steps for event fields inserted into the script |
| Default branch and workflow files | direct pushes | required review | branch protection and code owner settings |
| Pipeline scans | none | secret, dependency and image scans; install from the lock file | workflow steps and a recent run log |

## Edge

| Check | Fail | Pass | Prove it |
|---|---|---|---|
| TLS behind a proxy or CDN | encrypted only to the edge | strict end to end | the TLS mode between edge and origin |
| Public endpoints | no filtering | web firewall rules and rate limits | firewall and rate limit rules |
| Headers | missing | nosniff, frame-ancestors or frame denial, referrer policy, permissions policy, HSTS | fetch the response headers |
| Origin | reachable around the edge | accepts edge traffic only | on your own site, request the origin address directly |

## Backups

| Check | Fail | Pass | Prove it |
|---|---|---|---|
| Automation | manual | scheduled, retention set, point-in-time recovery where offered | backup list |
| Deletion | normal admin can delete all copies | one protected copy; deletion protection on databases | policy and setting |
| Encryption | none | at rest | setting |
| Restore | never tried | tested about quarterly (heuristic), recovery time and data loss targets written | date of last restore test |

A backup you have never restored is unproven.

## Service names

| Concern | AWS | GCP | Azure |
|---|---|---|---|
| Identity | IAM | Cloud IAM | Entra ID and RBAC |
| Secrets | Secrets Manager | Secret Manager | Key Vault |
| Audit log | CloudTrail | Cloud Audit Logs | Activity log |
| Network rules | security groups | VPC firewall rules | network security groups |
| Storage block | S3 Block Public Access | public access prevention | disable anonymous blob access |
| Pipeline login | OIDC role | workload identity federation | federated credentials |
| Edge firewall | AWS WAF | Cloud Armor | Web Application Firewall |
