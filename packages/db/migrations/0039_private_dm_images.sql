-- The images and files of private DMs were looked at in runs of their own, which admins could open: they join the run of their answer.
-- Only those whose own words are in what that answer's model read, looked at between the message and the answer, and never stored.
UPDATE "ai_usage" u
SET "run_id" = a."answer", "detail" = u."detail" || ' · MP privé'
FROM (
  SELECT f."look", (array_agg(f."answer"))[1] AS "answer"
  FROM (
    SELECT DISTINCT v."run_id" AS "look", d."run_id" AS "answer"
    FROM "decisions" d
    JOIN "ai_usage" v ON v."task" = 'vision' AND v."status" = 'ok' AND v."run_id" <> d."run_id" AND v."created_at" <= d."created_at"
      -- A Discord ID holds the time of its message.
      AND v."created_at" >= CASE WHEN d."message_id" ~ '^\d{17,20}$' THEN to_timestamp((floor(d."message_id"::numeric / 4194304) + 1420070400000)::float8 / 1000) END
    JOIN "ai_exchanges" x ON x."usage_id" = v."id"
    JOIN "ai_usage" r ON r."run_id" = d."run_id" AND r."task" = 'reply'
    JOIN "ai_exchanges" y ON y."usage_id" = r."id"
    CROSS JOIN LATERAL (SELECT btrim(regexp_replace(x."steps"->0->>'text', '\s+', ' ', 'g')) AS "text") s
    CROSS JOIN LATERAL (SELECT to_jsonb(left(s."text", 200))::text AS "json") q
    WHERE d."guild_id" IS NULL AND d."details"->>'private' = 'true'
      AND length(s."text") >= 40
      AND strpos(y."request"::text, substr(q."json", 2, length(q."json") - 2)) > 0
      AND NOT EXISTS (SELECT 1 FROM "message_images" i WHERE i."description" = s."text")
  ) f
  GROUP BY f."look"
  HAVING count(*) = 1
) a
WHERE u."run_id" = a."look" AND u."task" = 'vision';
