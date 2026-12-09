-- Undo for 20261209_bubbles_launch_kit.sql: removes the invite, waitlist and evidence-page review tables and their register line. Nothing else is touched.
begin;
drop table if exists public.bubbles_invite_joins;
drop table if exists public.bubbles_invites;
drop table if exists public.bubbles_android_waitlist;
drop table if exists public.bubbles_learn_review;
delete from public.bubbles_schema_migrations where name = '20261209_bubbles_launch_kit';
commit;
