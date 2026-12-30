-- Some answers in private DMs were recorded without their mark (every model down, the budget reached, a pause).
-- Only since their DMs were last made private: before that, nobody can tell which ones were.
UPDATE "decisions" d
SET "details" = CASE WHEN jsonb_typeof(d."details") = 'object' THEN d."details" ELSE '{}'::jsonb END || '{"private": true}'::jsonb
FROM "members" m
WHERE m."id" = d."author_id" AND d."guild_id" IS NULL AND m."dm_private_at" <= d."created_at"
  AND d."details"->>'private' IS DISTINCT FROM 'true';
