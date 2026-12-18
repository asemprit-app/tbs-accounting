-- TBLP smoke test. Run on a COPY / test database after the migration and the demo seed.
-- Every check raises an exception on failure; ends with "SMOKE_TEST_PASSED".
create temp table _ctx(k text primary key,v text);
grant all on _ctx to anon,authenticated;
insert into _ctx select 'client',id::text from public.clients where name='Demo TBLP - Gimnasio Pulso';
insert into _ctx select 'prog',id::text from public.loyalty_programs where client_id=(select v::uuid from _ctx where k='client');
insert into _ctx select 'reward',id::text from public.loyalty_rewards where points_cost=60 and program_id=(select v::uuid from _ctx where k='prog');
insert into _ctx select 'key',public.tbs_loyalty_secret();
insert into public.loyalty_devices(client_id,program_id,label,key_hash)
 select client_id,id,'Smoke test',public.tbs_loyalty_hash((select v from _ctx where k='key')) from public.loyalty_programs where id=(select v::uuid from _ctx where k='prog');

set role anon;
do $$
declare r jsonb; tok text; code text; dk text:=(select v from _ctx where k='key'); n int; ok boolean;
begin
 -- anon cannot read tables
 begin perform 1 from public.loyalty_members limit 1; raise exception 'FAIL anon read members';
 exception when insufficient_privilege then null; end;
 begin perform 1 from public.loyalty_ledger limit 1; raise exception 'FAIL anon read ledger';
 exception when insufficient_privilege then null; end;
 -- registration validations
 begin perform public.loyalty_register('demogym01','Prueba Uno','7875559991',false); raise exception 'FAIL consent';
 exception when others then if sqlerrm<>'TBLP:CONSENT_REQUIRED' then raise; end if; end;
 begin perform public.loyalty_register('demogym01','Prueba Uno','12','true'::boolean); raise exception 'FAIL phone';
 exception when others then if sqlerrm<>'TBLP:PHONE_INVALID' then raise; end if; end;
 begin perform public.loyalty_register('nope','Prueba Uno','7875559991',true); raise exception 'FAIL slug';
 exception when others then if sqlerrm<>'TBLP:PROGRAM_NOT_FOUND' then raise; end if; end;
 r:=public.loyalty_register('demogym01','Prueba Uno','(787) 555-9991',true);
 tok:=r->>'token'; if (r->>'balance')::int<>25 then raise exception 'FAIL welcome bonus %',r; end if;
 begin perform public.loyalty_register('demogym01','Otra Persona','7875559991',true); raise exception 'FAIL duplicate';
 exception when others then if sqlerrm<>'TBLP:ALREADY_REGISTERED' then raise; end if; end;
 -- cashier flow
 begin perform public.loyalty_cashier_create_ticket('bad-key',10); raise exception 'FAIL bad device';
 exception when others then if sqlerrm<>'TBLP:DEVICE_INVALID' then raise; end if; end;
 r:=public.loyalty_cashier_create_ticket(dk,12); code:=r->>'code';
 if (r->>'points')::int<>20 then raise exception 'FAIL points %',r; end if;
 r:=public.loyalty_public_ticket(code); if (r->>'claimed')::boolean then raise exception 'FAIL claimed flag'; end if;
 r:=public.loyalty_claim_ticket(tok,code);
 if (r->>'earned')::int<>20 or (r->>'balance')::int<>45 then raise exception 'FAIL claim %',r; end if;
 begin perform public.loyalty_claim_ticket(tok,code); raise exception 'FAIL double claim';
 exception when others then if sqlerrm<>'TBLP:TICKET_ALREADY_CLAIMED' then raise; end if; end;
 begin perform public.loyalty_claim_ticket('wrong-token',code); raise exception 'FAIL wrong token';
 exception when others then if sqlerrm<>'TBLP:MEMBER_INVALID' then raise; end if; end;
 -- redeem needs 60 points: not enough (45), then earn 20 more
 begin perform public.loyalty_cashier_redeem(dk,tok,(select v::uuid from _ctx where k='reward')); raise exception 'FAIL insufficient';
 exception when others then if sqlerrm<>'TBLP:INSUFFICIENT_POINTS' then raise; end if; end;
 r:=public.loyalty_cashier_create_ticket(dk,12); perform public.loyalty_claim_ticket(tok,r->>'code');
 r:=public.loyalty_cashier_lookup(dk,tok); if (r->>'balance')::int<>65 then raise exception 'FAIL lookup %',r; end if;
 r:=public.loyalty_cashier_redeem(dk,tok,(select v::uuid from _ctx where k='reward'));
 if (r->>'balance')::int<>5 then raise exception 'FAIL redeem %',r; end if;
 -- daily cap (100 pts): 5 more visits would exceed
 for n in 1..4 loop
  r:=public.loyalty_cashier_create_ticket(dk,12);
  begin perform public.loyalty_claim_ticket(tok,r->>'code'); exception when others then if sqlerrm='TBLP:DAILY_CAP_REACHED' then ok:=true; exit; else raise; end if; end;
 end loop;
 if ok is not true then raise exception 'FAIL daily cap not enforced'; end if;
 -- staff functions are not callable by anon
 begin perform public.loyalty_monthly_summary((select v::uuid from _ctx where k='client'),date_trunc('month',current_date)::date); raise exception 'FAIL anon summary';
 exception when insufficient_privilege then null; end;
 begin perform public.tbs_loyalty_card(gen_random_uuid()); raise exception 'FAIL anon helper';
 exception when insufficient_privilege then null; end;
end $$;
reset role;

-- staff: summary and KPI publishing
insert into public.profiles(id,role) values('00000000-0000-0000-0000-0000000000aa','staff') on conflict do nothing;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000aa',false);
do $$
declare s jsonb; c uuid:=(select v::uuid from _ctx where k='client'); per date:=date_trunc('month',current_date)::date; n int;
begin
 s:=public.loyalty_monthly_summary(c,per);
 if (s->>'members_total')::int<41 then raise exception 'FAIL members %',s; end if;
 if (s->>'points_issued')::int<=0 then raise exception 'FAIL issued %',s; end if;
 s:=public.loyalty_publish_kpis(c,per,4000);
 if s->>'sales_base_source'<>'engine' then raise exception 'FAIL base source'; end if;
 select count(*) into n from public.tbs_operational_metric_values where client_id=c and period_month=per;
 if n<5 then raise exception 'FAIL kpi values %',n; end if;
 perform public.loyalty_publish_kpis(c,per,4000);  -- idempotent
 select count(*) into n from public.tbs_operational_metrics where client_id=c and name like 'TBLP%';
 if n<5 or n>7 then raise exception 'FAIL duplicate metric definitions %',n; end if;
 raise notice 'Summary: %',s;
end $$;
reset role;
-- a logged-in NON-staff user gets nothing
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000bb',false);
do $$ begin
 if (select count(*) from public.loyalty_members)<>0 then raise exception 'FAIL non-staff can read members'; end if;
 begin perform public.loyalty_publish_kpis((select v::uuid from _ctx where k='client'),date_trunc('month',current_date)::date); raise exception 'FAIL non-staff publish';
 exception when others then if sqlerrm<>'Staff only' then raise; end if; end;
end $$;
reset role;
select 'SMOKE_TEST_PASSED' as result;
