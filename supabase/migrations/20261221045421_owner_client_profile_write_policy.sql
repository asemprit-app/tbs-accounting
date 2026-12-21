-- Allow verified owner direct profile mutations only for client profiles.
-- The restrictive owner guards and trigger installed in the earlier migration
-- remain in effect, and owner-only workspaces cannot be assigned to external users.
create policy tbs_owner_client_profile_insert on public.profiles for insert to authenticated
 with check ((select tbs_access.is_owner()) and role='client' and client_id is not null
 and client_id not in ('1c1153da-0789-4981-a2d0-e2efb320c284'::uuid,'ca067f47-b0b1-410c-ab16-5ca36f9ac975'::uuid));
create policy tbs_owner_client_profile_update on public.profiles for update to authenticated
 using ((select tbs_access.is_owner()) and role='client')
 with check ((select tbs_access.is_owner()) and role='client' and client_id is not null
 and client_id not in ('1c1153da-0789-4981-a2d0-e2efb320c284'::uuid,'ca067f47-b0b1-410c-ab16-5ca36f9ac975'::uuid));
create policy tbs_owner_client_profile_delete on public.profiles for delete to authenticated
 using ((select tbs_access.is_owner()) and role='client');
