begin;
create table if not exists public.agri_whatsapp_guest_sessions (
 token_hash text primary key,
 state jsonb not null default '{}'::jsonb,
 expires_at timestamptz not null default (now()+interval '12 hours'),
 created_at timestamptz not null default now()
);
create table if not exists public.agri_whatsapp_guest_requests (
 id text primary key,
 token_hash text not null references public.agri_whatsapp_guest_sessions(token_hash),
 contact_name text not null,
 contact_phone text not null,
 village text not null default '',
 equipment_id text not null references public.agri_equipment(id),
 requested_start timestamptz not null,
 requested_end timestamptz not null,
 units numeric not null check(units>0),
 status text not null default 'Needs review' check(status in ('Needs review','Reviewed')),
 created_at timestamptz not null default now()
);
create table if not exists public.agri_whatsapp_guest_messages (
 token_hash text not null references public.agri_whatsapp_guest_sessions(token_hash),
 message_id text not null,
 message_text text not null,
 reply_text text not null,
 request_id text references public.agri_whatsapp_guest_requests(id),
 created_at timestamptz not null default now(),
 primary key(token_hash,message_id)
);
create index if not exists agri_wa_guest_messages_time_idx on public.agri_whatsapp_guest_messages(token_hash,created_at);
create index if not exists agri_wa_guest_requests_status_idx on public.agri_whatsapp_guest_requests(status,created_at desc);
create index if not exists agri_wa_guest_sessions_expiry_idx on public.agri_whatsapp_guest_sessions(expires_at);
alter table public.agri_whatsapp_guest_sessions enable row level security;
alter table public.agri_whatsapp_guest_messages enable row level security;
alter table public.agri_whatsapp_guest_requests enable row level security;
revoke all on public.agri_whatsapp_guest_sessions,public.agri_whatsapp_guest_messages,public.agri_whatsapp_guest_requests from public,anon,authenticated,agri_runtime;
commit;
