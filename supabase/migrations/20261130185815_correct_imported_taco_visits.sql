-- Correct only the audited February 2026 OSM import cohort.
-- A private backup of all 4,413 original flags was saved before applying this.
-- Ratings, notes, photos, recorded visits, and every other place field are protected.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $migration$
declare
  candidate_ids bigint[];
  candidate_ids_hash text;
  protected_before text;
  protected_after text;
  changed_rows integer;
begin
  -- Keep the eligibility checks and update atomic with respect to new reviews.
  lock table public.taco_places in access exclusive mode;
  lock table public."review-photos", public.review_visit_events in share mode;

  select array_agg(t.id order by t.id),
         md5(string_agg(t.id::text, ',' order by t.id))
  into candidate_ids, candidate_ids_hash
  from public.taco_places t
  where t.status = 'visited'
    and t.visit_count = 1
    and t.rating is null
    and nullif(btrim(t.notes), '') is null
    and t.google_place_id like 'osm:%'
    and t.created_at >= timestamptz '2026-02-01 00:00:00+00'
    and t.created_at < timestamptz '2026-02-04 00:00:00+00'
    and not exists (
      select 1 from public."review-photos" p
      where p.entity_type = 'taco' and p.place_id = t.id
    )
    and not exists (
      select 1 from public.review_visit_events v
      where v.entity_type = 'taco' and v.place_id = t.id
    );

  -- Abort if the cohort changed after the backup, including any new visit evidence.
  if coalesce(cardinality(candidate_ids), 0) <> 4413
     or candidate_ids_hash is distinct from 'fd3721f6dc9174ccaed8ea6d1b3dfb84' then
    raise exception 'Taco import cleanup cohort differs from the backed-up 4,413 rows';
  end if;

  -- Hash every unaffected row in full and all other fields on the corrected rows.
  select md5(string_agg(md5((
    case when t.id = any(candidate_ids)
      then to_jsonb(t) - 'status' - 'visit_count'
      else to_jsonb(t)
    end
  )::text), '' order by t.id))
  into protected_before
  from public.taco_places t;

  alter table public.taco_places alter column status set default 'unvisited';

  update public.taco_places
  set status = 'unvisited', visit_count = 0
  where id = any(candidate_ids);
  get diagnostics changed_rows = row_count;

  if changed_rows <> 4413 then
    raise exception 'Expected 4,413 corrected taco rows; changed %', changed_rows;
  end if;

  select md5(string_agg(md5((
    case when t.id = any(candidate_ids)
      then to_jsonb(t) - 'status' - 'visit_count'
      else to_jsonb(t)
    end
  )::text), '' order by t.id))
  into protected_after
  from public.taco_places t;

  if protected_before is distinct from protected_after then
    raise exception 'Protected taco data changed; aborting import cleanup';
  end if;
  if exists (
    select 1 from public.taco_places
    where id = any(candidate_ids)
      and (status is distinct from 'unvisited' or visit_count is distinct from 0)
  ) then
    raise exception 'Corrected taco rows failed final validation';
  end if;

  perform pg_notify('pgrst', 'reload schema');
end;
$migration$;
