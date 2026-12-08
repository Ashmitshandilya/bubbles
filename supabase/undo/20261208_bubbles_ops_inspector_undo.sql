-- Undo for 20261208_bubbles_ops_inspector.sql: back to the seven kinds before it. Inspector rows are deleted first (the older check would
-- refuse them). Safe to run twice.

begin;

delete from public.bubbles_ops_events where kind = 'inspector';

alter table public.bubbles_ops_events drop constraint if exists bubbles_ops_events_kind_check;
alter table public.bubbles_ops_events
  add constraint bubbles_ops_events_kind_check check (kind in ('api', 'ai_attempt', 'ai_reply', 'error', 'audit', 'funnel', 'client'));

do $$
begin
  if to_regclass('public.bubbles_schema_migrations') is not null then
    delete from public.bubbles_schema_migrations where name = '20261208_bubbles_ops_inspector';
  end if;
end $$;

commit;
