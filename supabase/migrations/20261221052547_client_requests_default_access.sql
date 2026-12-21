-- Client Requests is a standard module for every authenticated client.
-- Reuse the existing own-client portal scope; preserve staff-only request
-- creation, client reply/upload checks, private-workspace guards and all other
-- module restrictions. Child messages/files/storage inherit request visibility.
alter policy tbs_client_module_guard on public.tbs_client_requests
 using (tbs_access.module_allowed(client_id,'portal'))
 with check (tbs_access.module_allowed(client_id,'portal'));
