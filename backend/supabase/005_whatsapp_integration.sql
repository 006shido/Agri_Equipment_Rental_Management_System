-- Additive migration for the existing custom-auth database. No duplicate fleet.
begin;
create table if not exists public.agri_whatsapp_sessions (
 channel_key text primary key,
 state jsonb not null default '{}'::jsonb,
 updated_at timestamptz not null default now()
);
create table if not exists public.agri_whatsapp_events (
 message_id text primary key,
 channel_key text not null,
 farmer_id text references public.agri_farmers(id),
 channel text not null check(channel in ('simulator','whatsapp')),
 message_text text not null,
 reply_text text not null,
 booking_id text references public.agri_bookings(id),
 reply_status text not null default 'pending' check(reply_status in ('pending','sent','failed','simulated')),
 created_at timestamptz not null default now()
);
create index if not exists agri_whatsapp_events_channel_time_idx on public.agri_whatsapp_events(channel_key,created_at desc);
create index if not exists agri_whatsapp_events_time_idx on public.agri_whatsapp_events(created_at desc);
create index if not exists agri_whatsapp_events_farmer_idx on public.agri_whatsapp_events(farmer_id);
alter table public.agri_whatsapp_sessions enable row level security;
alter table public.agri_whatsapp_events enable row level security;
revoke all on public.agri_whatsapp_sessions,public.agri_whatsapp_events from public,anon,authenticated,agri_runtime;
-- Accessible only through the backend's private connection and role checks.
commit;
