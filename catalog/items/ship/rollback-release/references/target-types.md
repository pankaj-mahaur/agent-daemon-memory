# Rollback by target type

Read when: the deploy facts name the target and you are about to roll back.

## Release folders

Point the current link back to the previous folder, then restart or reload the service. Keep the bad folder until the cause is known.

## Containers

Run the previous image by digest or a fixed tag; a moving tag does not tell you which build runs. Volumes are not rolled back.

## Static site or CDN

Publish the previous file set or branch commit again, or use the host's previous deployment if it has one (check the provider's docs). Purge changed paths. Old hashed assets must still exist.

## Merge revert

Revert the merge commit and let the normal pipeline deploy it.

## Copied files

Copy the previous set back and compare checksums. A file that only the new release added stays until you remove it.
