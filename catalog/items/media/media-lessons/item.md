---
name: media-lessons
description: "Use when an AI video, image or voice came out wrong: a face changes between shots, the style drifts, sound and picture are out of sync, or the export will not play. Goes from the symptom to the fix."
---
# Media generation traps and fixes

Read only rows whose When fits the job, and check Not when first. Numbers and model habits are observations: measure again on your tool. Import as pending notes for review, never as accepted memory. Add a row only after a real failure.

## Lessons

| When | Symptom | Cause | Fix | Not when |
|---|---|---|---|---|
| Many clips, one character | Face drifts | Look not restated | Repeated the identity block in every prompt | One clip |
| Camera-held look | A phone appears in frame | The word selfie | Wrote arm's-length front camera view | Model tested clean |
| Words inside an image | Misspelled | Model drew them | Composited exact text afterwards | Short text, verified model |
| 5+ scenes chained on last frames | Style slides away | Errors compound | Gave each scene its own prompt and negative prompt | Under 5 scenes |
| Batch of clips | Stray text or logos | Model habit | Reseeded before editing around it | Rate measured as low |
| Image edit | Dark border or ghost face | No negative prompt | Added one before raising steps | Model takes none |
| Person into new scene | Someone else | Mood words, no features | Named hair and clothes; mid guidance | The edit touches no person |
| New pose wanted | Old pose stays | Not excluded | Put old pose in negative prompt; stayed near the original | Pose unchanged |
| Background or face swap | Halos, black void | One source image | Used several references or a mask tool | Tested dedicated tool |
| Pause in synthetic voice | None heard | Ellipsis relied on | Inserted silence after | Break tags documented |
| Scene timing | Voice and picture disagree | Set from script | Measured real voiceover first | Silent video |
| Spoken line in a clip | Speech cut off | Over the model's limit | Capped words per clip | Longer cap documented |
| Hosted presenter video | Lines reworded, pauses padded | Service treats the script as a guide | Told the user it is a concept, not a transcript | Verbatim verified |
| Trim by stream copy | Picture lost | The cut point was not on a keyframe | Re-encoded | Cut on keyframe |
| Web export | Will not play | Odd dimensions, unsupported pixel format or index at the end of the file | Even size, yuv420p, fast start | Edit intermediate |
| File plays | Sync or length faults | Tracks unchecked | Probed durations and timestamps | Still image |
| Auto grade | Sunset or neon flattened | Silent correction | Showed the change first | Correction asked |
| Overlay seen in player | Missing from file | Player-only layer | Checked a rendered frame | Frame already shows it |
| Text does not fit | Unreadably small | Shrunk it | Changed the layout before shrinking the text | One short label |
| Hide a face or plate | All blurred | Full-frame blur | Said a tracked mask is needed | Mask exists |
| First render | Missing program | Not checked | Checked tools on path | Already run |
| GPU encoder claimed | Used CPU | No proof | Read the log | None requested |
| Long job | User sees nothing | Silent background | Reported progress while waiting | Finishes at once |
| Binary or lookup file | Context filled | Printed it | Read name, size, properties | Never |
| ID on screen | Looks like a label | Voice or avatar ID shown | Removed it | ID is the subject |
| Videos one by one | Batch made | Request misread | Finished each publishing pack first | Batch asked |
| Install into existing folder | Nested second copy | Path doubled | Looked for doubled path | Empty target |
| Copy a voice or face | No written consent | Request taken as enough | Offered a consented route | Your own |
