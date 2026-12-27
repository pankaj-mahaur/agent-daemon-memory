---
name: presigned-upload-recipe
description: "Use when adding a file upload that goes from the browser or app straight to object storage through a signed URL: key builder, limits and completion check."
---
# Presigned upload recipe

The server signs a short-lived URL, the client sends the file to storage, the server then verifies what arrived.

## When to use

- Users upload files too large or too costly to pass through your server.
- You are adding another upload type to an app that already has one. Read that one first and match it.

## Not for

- Small files your server must read anyway. Post them to the server.
- Processing after upload. That is a background job.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | one change |
| scope | project |
| roles | none |
| gate | plan, per-action |
| isolation | workspace |

1. Set the limits first: allowed types, maximum bytes, URL lifetime (5 to 15 minutes is a sensible start; large files on slow links need more), uploads per user.
2. Write one key builder and make it the only place a key is formed: stage (`pending` or `final`), owner id, kind, record id, then an extension taken from the allowed type. Never use the client's filename or a client-supplied owner id in the key.
3. Request endpoint: authenticate, check the declared type and size against the limits, and check the per-user count or rate, counting `pending` rows, atomically with the insert. Insert a `pending` row with owner and both keys, then sign for the pending key only. Row first, so no object can exist without a record.
4. Sign the exact method, key and content type. A plain signed PUT generally cannot express a size range. If your store supports signed POST policies, use a content length range; otherwise enforce size at step 7 and delete oversize objects.
5. Allow your web origin, the method and the headers you send in the bucket's cross-origin rules. A server-side test passes without this and the browser still fails.
6. Client: send the file with the same content type you signed, show idle, progress, success and error, and allow retry with a fresh URL. Where `fetch` gives no upload progress, use `XMLHttpRequest`.
7. Completion endpoint: take only the record id. A signed URL stays usable until it expires, so never verify or serve the key the client can write. Check ownership and claim the row with a conditional update from `pending` to `checking`; a call that claims nothing changes nothing. Have the server copy the object to the final key, then read the final object's metadata, compare size and type, and check its first bytes when the type matters, since the content type is only what the client claimed. Mark it `ready` on a pass. On a fail, delete both objects and mark it `failed`.
8. Sweep, over a window well past the URL lifetime (for example 24 hours): stale `pending` and `checking` rows with their objects, and any leftover object under a pending key.
9. Test: wrong type, oversize, over the per-user limit, another user's record id, completion before upload, completion twice, and a second PUT of different content to the same URL after completion followed by another completion call (the served file must not change).

## Stops

- The bucket is public or downloads need no authorisation: settle access before adding uploads.
- Changing bucket rules or lifecycle on a live bucket: a person approves it.
- The app has no authenticated user: do not invent an owner.

## Done means

A real upload from the real client reaches `ready`, the tests in step 9 give refusals or no change as intended, and the sweep has run once on test data. Hand lessons to wrap-up.

## Failure modes

- 403 on the upload: header or content type differs from what was signed, the URL expired, or the server clock is wrong.
- The client reports success and the row stays `pending`: it never called completion. A storage event can back this up where available.
- Files served back with a type the user chose can run script in your origin. Serve them from a separate origin or force download.
