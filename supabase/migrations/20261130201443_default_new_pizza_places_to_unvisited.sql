-- New pizza locations start unvisited when an insert omits status.
-- This changes only the column default: existing rows, including null statuses,
-- visits, ratings, and written reviews are intentionally left untouched.
set local lock_timeout = '5s';
set local statement_timeout = '30s';

alter table public.pizza_places
  alter column status set default 'unvisited';

notify pgrst, 'reload schema';
