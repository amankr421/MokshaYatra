-- Run only after the new Worker build is live. Re-running leaves later admin edits alone.
UPDATE site_content
SET payload=json_remove(json_set(payload,'$.data.enabled',json('true')),'$.data.launchPending'), version=version+1
WHERE id IN ('tourism-pricing:gaya-ji-darshan','tourism-pricing:bodh-gaya-explorer','tourism-pricing:gaya-bodh-gaya-complete-tour')
  AND json_extract(payload,'$.data.launchPending')=1;
