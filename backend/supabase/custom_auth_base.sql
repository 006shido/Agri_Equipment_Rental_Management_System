-- Custom application authentication. Passwords are hashed by Express with bcrypt.
-- No public/client key can read these credentials or issue sessions.
create table if not exists public.app_users (
 id uuid primary key default gen_random_uuid(),
 name text not null check(length(trim(name)) between 2 and 100),
 email text not null check(length(email)<=254 and position('@' in email)>1),
 phone text check(phone ~ '^[0-9]{10}$'),
 password_hash text check(password_hash is null or password_hash ~ '^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$'),
 role text not null default 'customer' check(role in ('customer','staff','admin')),
 is_active boolean not null default true,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 check(not is_active or password_hash is not null)
);
create unique index if not exists app_users_email_unique_idx on public.app_users(lower(trim(email)));
create index if not exists app_users_role_active_idx on public.app_users(role) where is_active;
create table if not exists public.app_sessions (
 id uuid primary key default gen_random_uuid(),user_id uuid not null references public.app_users(id) on delete cascade,
 token_hash text not null unique check(token_hash ~ '^[a-f0-9]{64}$'),
 created_at timestamptz not null default now(),expires_at timestamptz not null,revoked_at timestamptz,
 check(expires_at>created_at)
);
create index if not exists app_sessions_user_active_idx on public.app_sessions(user_id) where revoked_at is null;
create index if not exists app_sessions_expiry_idx on public.app_sessions(expires_at);
alter table public.app_users enable row level security;
alter table public.app_sessions enable row level security;
revoke all on public.app_users,public.app_sessions from public,anon,authenticated;

-- Profiles remain as safe, non-secret references used by all existing business records.
create table if not exists public.agri_profiles (
 id uuid primary key,display_name text not null default '',
 role text not null default 'customer' check(role in ('customer','staff','admin')),
 phone text,created_at timestamptz not null default now()
);
-- Preserve old profile IDs and their linked business records. Do not copy passwords
-- or silently enable old accounts. An administrator must provision credentials.
insert into public.app_users(id,name,email,phone,password_hash,role,is_active,created_at)
select id,case when length(trim(display_name))>=2 then left(trim(display_name),100) else 'Migrated account' end,
 'legacy-'||id::text||'@migration.invalid',case when phone ~ '^[0-9]{10}$' then phone else null end,null,role,false,created_at
from public.agri_profiles on conflict(id) do nothing;
do $$declare c record;begin
 for c in select conname from pg_constraint where conrelid='public.agri_profiles'::regclass and contype='f' and confrelid='auth.users'::regclass loop
 execute format('alter table public.agri_profiles drop constraint %I',c.conname);
 end loop;
 if not exists(select 1 from pg_constraint where conrelid='public.agri_profiles'::regclass and conname='agri_profiles_app_user_fk') then
 alter table public.agri_profiles add constraint agri_profiles_app_user_fk foreign key(id) references public.app_users(id) on delete restrict;
 end if;
end $$;
-- Remove only our previous Auth integration hook; existing auth.users are untouched.
drop trigger if exists agri_auth_user_created on auth.users;
create or replace function public.app_sync_profile() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.agri_profiles(id,display_name,role,phone) values(new.id,new.name,new.role,new.phone)
 on conflict(id) do update set display_name=excluded.display_name,role=excluded.role,phone=excluded.phone;
 return new;
end $$;
revoke all on function public.app_sync_profile() from public,anon,authenticated;
drop trigger if exists app_users_profile_sync on public.app_users;
create trigger app_users_profile_sync after insert or update of name,role,phone on public.app_users for each row execute function public.app_sync_profile();

-- This role cannot log in. Express connects using DATABASE_URL and SET LOCAL ROLE
-- after validating the opaque session. Never grant membership to anon/authenticated.
do $$begin
 if not exists(select 1 from pg_roles where rolname='agri_runtime') then create role agri_runtime nologin noinherit;end if;
end $$;
grant agri_runtime to postgres;
grant usage on schema public to agri_runtime;
revoke all on public.app_users,public.app_sessions from agri_runtime;
create or replace function public.agri_current_user() returns uuid language sql stable set search_path='' as $$
 select nullif(current_setting('app.user_id',true),'')::uuid
$$;
create or replace function public.agri_role() returns text language sql stable security definer set search_path='' as $$
 select role from public.app_users where id=public.agri_current_user() and is_active
$$;
revoke all on function public.agri_current_user(),public.agri_role() from public,anon,authenticated;
grant execute on function public.agri_current_user(),public.agri_role() to agri_runtime;
