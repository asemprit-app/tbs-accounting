-- Append-only email acceptance evidence. Previously created requests keep no fabricated send dates.
create table public.tbs_client_request_email_events (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.tbs_client_requests(id) on delete cascade,
  accepted_at timestamptz not null default clock_timestamp(),
  sent_by uuid references auth.users(id) on delete set null,
  provider_message_id text
);
create index tbs_client_request_email_events_request_idx
  on public.tbs_client_request_email_events (request_id, accepted_at desc, id desc);
create index tbs_client_request_email_events_sent_by_idx
  on public.tbs_client_request_email_events (sent_by);
alter table public.tbs_client_request_email_events enable row level security;
revoke all on public.tbs_client_request_email_events from public, anon, authenticated;
-- The same visible request controls this read. No browser may create or edit evidence.
grant select (id,request_id,accepted_at) on public.tbs_client_request_email_events to authenticated;
grant select, insert on public.tbs_client_request_email_events to service_role;
create policy tbs_request_email_events_visible_request
  on public.tbs_client_request_email_events for select to authenticated
  using (exists (
    select 1 from public.tbs_client_requests r
    where r.id = tbs_client_request_email_events.request_id
  ));
notify pgrst, 'reload schema';
