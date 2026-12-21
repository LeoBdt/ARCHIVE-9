-- The wait before triage goes from 8 s to 5 s; a value set by hand stays.
UPDATE "settings" SET "value" = '5000' WHERE "key" = 'debounce_ms' AND "value" = '8000';
