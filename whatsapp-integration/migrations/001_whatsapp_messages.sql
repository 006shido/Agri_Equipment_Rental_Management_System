-- Review against the shared schema before applying.
create table if not exists public.whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  meta_message_id text not null unique,
  sender_phone text not null,
  phone_number_id text not null,
  message_type text not null,
  message_text text,
  media_id text,
  received_at timestamptz not null default now(),
  reply_status text not null default 'pending'
    check (reply_status in ('pending', 'sent', 'failed', 'not_applicable'))
);

alter table public.whatsapp_messages enable row level security;
revoke all on public.whatsapp_messages from anon, authenticated;
grant select, insert, update on public.whatsapp_messages to service_role;
