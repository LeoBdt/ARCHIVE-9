ALTER TABLE "profile_facts" ADD COLUMN "merged_into" text;--> statement-breakpoint
CREATE INDEX "profile_facts_ref_all_idx" ON "profile_facts" USING btree ("ref");--> statement-breakpoint
-- A new fragment (number 0) draws a reference no fragment ever had, dead ones included.
CREATE OR REPLACE FUNCTION a9_fragment_number() RETURNS trigger AS $$
BEGIN
  IF NEW.number IS NULL OR NEW.number = 0 THEN
    PERFORM pg_advisory_xact_lock(hashtext('a9_fragment_number:' || NEW.member_id));
    SELECT coalesce(max(number), 0) + 1 INTO NEW.number FROM profile_facts WHERE member_id = NEW.member_id;
    WHILE EXISTS (SELECT 1 FROM profile_facts WHERE ref = NEW.ref) LOOP
      NEW.ref := a9_fragment_ref();
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
-- Fragments a merge removed say where they went, from the tidy's own record.
UPDATE profile_facts a SET merged_into = k.ref
FROM fact_operations o
CROSS JOIN LATERAL jsonb_array_elements(coalesce(o.details->'merged', '[]'::jsonb)) e
JOIN profile_facts k ON k.id = o.fact_id
WHERE o.op = 'merge' AND o.status IN ('done', 'applied') AND a.id = (e->>'id')::uuid AND a.deleted_at IS NOT NULL;--> statement-breakpoint
-- Removed by the analysis: signed with the member's ID, but no correction of theirs.
UPDATE profile_facts f SET deleted_by = 'analysis'
WHERE f.deleted_at IS NOT NULL AND f.deleted_by = f.member_id
  AND NOT EXISTS (SELECT 1 FROM fact_corrections c WHERE c.fact_id = f.id);
