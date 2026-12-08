-- Bubbles admin portal: one more kind of technical event ("inspector" = the daily look over people's logs: how many people a run looked at, how
-- many it skipped, how many failed, how long it took, and how often an item was marked Useful, Not now or Fewer like this).
--
-- Apply ONCE in the Supabase SQL editor (Dashboard > SQL editor > New query > paste > Run), after 20261016_bubbles_ops_funnel.sql.
-- Until it is applied nothing breaks: the API keeps these events in memory only and every other event is saved as before.
--
-- Privacy: an inspector row holds whole-number counts and one of a few fixed names (event: batch or feedback; action: useful, later, fewer,
-- answered; item kind: insight, question, nudge, milestone, care, review). No user id, no text, no health value. The API refuses any other
-- value before it reaches this table. RLS and the revoked grants from the ops migration still apply (nothing here changes them).
-- Rows are kept 90 days by the API's own pruning, like the funnel.
--
-- Idempotent: it replaces the one check constraint on bubbles_ops_events.kind and can be run twice.
-- Undo: supabase/undo/20261208_bubbles_ops_inspector_undo.sql

begin;

alter table public.bubbles_ops_events drop constraint if exists bubbles_ops_events_kind_check;
alter table public.bubbles_ops_events
  add constraint bubbles_ops_events_kind_check
  check (kind in ('api', 'ai_attempt', 'ai_reply', 'error', 'audit', 'funnel', 'client', 'inspector'));

do $$
begin
  if to_regclass('public.bubbles_schema_migrations') is not null then
    insert into public.bubbles_schema_migrations (name) values ('20261208_bubbles_ops_inspector') on conflict (name) do nothing;
  end if;
end $$;

commit;

-- Verification (run after the script; every line must match the expectation in its comment):
--
-- select pg_get_constraintdef(oid) from pg_constraint where conname = 'bubbles_ops_events_kind_check';
--   -> a check that lists api, ai_attempt, ai_reply, error, audit, funnel, client, inspector
-- select count(*) from pg_policies where tablename = 'bubbles_ops_events';
--   -> 0 (still no policy)
-- select relrowsecurity from pg_class where relname = 'bubbles_ops_events';
--   -> true
