-- TBLP: customer-facing display. A second screen polls the latest receipt created by the same register (device key).
create or replace function public.loyalty_cashier_latest_ticket(p_device_key text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare d public.loyalty_devices; p public.loyalty_programs; t public.loyalty_tickets;
begin
 d:=public.tbs_loyalty_device(p_device_key);
 select * into p from public.loyalty_programs where id=d.program_id;
 select * into t from public.loyalty_tickets
  where device_id=d.id and created_at>now()-interval '10 minutes'
  order by created_at desc limit 1;
 if not found then return jsonb_build_object('program',p.name,'ticket',null); end if;
 return jsonb_build_object('program',p.name,'ticket',jsonb_build_object(
  'code',t.code,'amount',t.amount,'points',public.tbs_loyalty_points(p.earn_mode,p.earn_rate,t.amount),
  'claimed',t.claimed_at is not null,'created_at',t.created_at));
end $$;

revoke all on function public.loyalty_cashier_latest_ticket(text) from public,anon,authenticated;
grant execute on function public.loyalty_cashier_latest_ticket(text) to anon,authenticated;
