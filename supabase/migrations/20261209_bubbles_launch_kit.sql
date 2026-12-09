-- Bubbles launch kit (renovation plan Phase N): personal invite links, the Android waitlist and which evidence pages the owner has reviewed.
-- Apply ONCE in the Supabase SQL editor. Safe to run twice. Undo: supabase/undo/20261209_bubbles_launch_kit_undo.sql
--
-- What is stored, and what is not:
--   * an invite link keeps only the SHA-256 of its random code (the code itself is shown once, to the person who made it);
--   * a join keeps an HMAC of the new person's id (counts people once, cannot name them) and the day, nothing else;
--   * a waitlist row keeps an email, the version of the consent text the person ticked and the time. It is deleted when the one
--     "the app is live" email has been sent, when the person removes it, or after 18 months;
--   * a review row says a /learn page is open to search engines (the owner sets it in the admin console).
-- Browsers cannot read or write any of these tables: row level security is on with no policies and nothing is granted to anon or
-- authenticated. Only the trusted backend (service role) uses them.

begin;

create table if not exists public.bubbles_invites (
  code_hash text primary key,
  inviter_id uuid not null references auth.users (id) on delete cascade,
  first_name text,            -- only when the inviter chose to show it
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index if not exists bubbles_invites_inviter_idx on public.bubbles_invites (inviter_id);

create table if not exists public.bubbles_invite_joins (
  joiner_hash text primary key,   -- HMAC of the new person's id with a server secret: counts each person once, cannot name them
  code_hash text not null references public.bubbles_invites (code_hash) on delete cascade,
  joined_on date not null default current_date
);
create index if not exists bubbles_invite_joins_code_idx on public.bubbles_invite_joins (code_hash);

create table if not exists public.bubbles_android_waitlist (
  email_hash text primary key,    -- SHA-256 of the lower-cased email: one row per address
  email text not null check (char_length(email) <= 254),
  consent_version text not null,
  created_at timestamptz not null default now()
);
create index if not exists bubbles_android_waitlist_created_idx on public.bubbles_android_waitlist (created_at);

create table if not exists public.bubbles_learn_review (
  slug text primary key,
  reviewed boolean not null default false,
  reviewed_at timestamptz
);

alter table public.bubbles_invites enable row level security;
alter table public.bubbles_invite_joins enable row level security;
alter table public.bubbles_android_waitlist enable row level security;
alter table public.bubbles_learn_review enable row level security;
revoke all on table public.bubbles_invites from anon, authenticated;
revoke all on table public.bubbles_invite_joins from anon, authenticated;
revoke all on table public.bubbles_android_waitlist from anon, authenticated;
revoke all on table public.bubbles_learn_review from anon, authenticated;
grant select, insert, update, delete on table public.bubbles_invites to service_role;
grant select, insert, update, delete on table public.bubbles_invite_joins to service_role;
grant select, insert, update, delete on table public.bubbles_android_waitlist to service_role;
grant select, insert, update, delete on table public.bubbles_learn_review to service_role;

insert into public.bubbles_schema_migrations (name) values ('20261209_bubbles_launch_kit') on conflict (name) do nothing;

commit;

-- Verify (all four should say rowsecurity = true and return no grants to anon or authenticated):
--   select tablename, rowsecurity from pg_tables where tablename in ('bubbles_invites', 'bubbles_invite_joins', 'bubbles_android_waitlist', 'bubbles_learn_review');
--   select grantee, privilege_type from information_schema.role_table_grants
--     where table_name in ('bubbles_invites', 'bubbles_invite_joins', 'bubbles_android_waitlist', 'bubbles_learn_review') and grantee in ('anon', 'authenticated');
