-- TBLP demo client: "Demo TBLP - Gimnasio Pulso" (synthetic data only).
-- Run in the Supabase SQL editor AFTER 20261218_tblp_loyalty_program.sql, preferably on a copy
-- of the project. Safe to re-run: it stops if the demo program already exists.
-- Outputs (see "Messages"): the cashier device key and two demo member tokens, shown once.
-- Replace the liability/expense GL codes below with accounts that exist for this client.

do $$
declare
 v_client uuid; v_prog uuid; v_member uuid; v_ticket uuid; v_reward uuid;
 v_key text; v_tok text; v_dev uuid;
 m int; d date; v_bal int; v_life int; v_ts timestamptz; v_claimed boolean; v_joined date;
 v_start date:=(date_trunc('month',current_date)-interval '2 months')::date;
 v_prob numeric; v_cost int; v_cash numeric; v_rname text;
begin
 select id into v_client from public.clients where name='Demo TBLP - Gimnasio Pulso';
 if v_client is null then
  insert into public.clients(name,financial_reports_required) values('Demo TBLP - Gimnasio Pulso',true) returning id into v_client;
 end if;
 if exists(select 1 from public.loyalty_programs where client_id=v_client) then
  raise notice 'Demo program already exists; nothing changed.'; return;
 end if;

 begin
  insert into public.accounts(client_id,code,name,type) values
   (v_client,'2450','Pasivo por puntos de lealtad','Liability'),
   (v_client,'6850','Gasto programa de lealtad','Expense');
 exception when others then
  raise notice 'Accounts 2450/6850 were not created (%). Create them in the Engine or edit the program GL codes.',sqlerrm;
 end;

 insert into public.loyalty_programs(client_id,name,industry,earn_mode,earn_rate,welcome_bonus,value_per_point,daily_cap_points,liability_gl,expense_gl,public_slug)
 values(v_client,'Pulso Rewards','gym','per_visit',20,25,0.05,100,'2450','6850','demogym01') returning id into v_prog;
 insert into public.loyalty_rewards(client_id,program_id,name,points_cost,cash_cost) values
  (v_client,v_prog,'Batido gratis',60,2.50),(v_client,v_prog,'Clase para un invitado',100,6.00),(v_client,v_prog,'Mes con 20% de descuento',400,30.00);

 v_key:=public.tbs_loyalty_secret();
 insert into public.loyalty_devices(client_id,program_id,label,key_hash) values(v_client,v_prog,'Recepcion demo',public.tbs_loyalty_hash(v_key)) returning id into v_dev;

 perform setseed(0.42);
 for m in 1..40 loop
  v_tok:=public.tbs_loyalty_secret();
  v_joined:=v_start+((random()*20)::int);
  insert into public.loyalty_members(client_id,program_id,name,phone,token_hash,consent_at,joined_at)
  values(v_client,v_prog,'Socio Demo '||lpad(m::text,2,'0'),'787555'||lpad((100+m)::text,4,'0'),public.tbs_loyalty_hash(v_tok),
         v_joined+time '09:00',v_joined+time '09:00') returning id into v_member;
  if m in (1,2) then raise notice 'Demo member % token: %',m,v_tok; end if;
  insert into public.loyalty_ledger(client_id,program_id,member_id,kind,points,note,created_at)
  values(v_client,v_prog,v_member,'welcome',25,'Bono de bienvenida',v_joined+time '09:00');
  v_bal:=25; v_life:=25;
  v_prob:=case when m%5=0 then 0.15 when m%3=0 then 0.35 else 0.6 end;
  for d in select generate_series(v_joined,current_date,interval '1 day')::date loop
   if extract(isodow from d)<7 and random()<v_prob then
    v_ts:=d+time '06:00'+((random()*600)::int||' minutes')::interval;
    v_claimed:=random()<0.7;
    insert into public.loyalty_tickets(client_id,program_id,code,amount,source,device_id,created_at,claimed_by,claimed_at)
    values(v_client,v_prog,upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),12.00,'demo',v_dev,v_ts,
           case when v_claimed then v_member end,case when v_claimed then v_ts+interval '20 minutes' end)
    returning id into v_ticket;
    if v_claimed then
     insert into public.loyalty_ledger(client_id,program_id,member_id,kind,points,ticket_id,note,created_at)
     values(v_client,v_prog,v_member,'earn',20,v_ticket,'Asistencia',v_ts+interval '20 minutes');
     v_bal:=v_bal+20; v_life:=v_life+20;
     if v_bal>=60 and random()<0.07 then
      select id,points_cost,cash_cost,name into v_reward,v_cost,v_cash,v_rname from public.loyalty_rewards
       where program_id=v_prog and points_cost<=v_bal order by random() limit 1;
      insert into public.loyalty_ledger(client_id,program_id,member_id,kind,points,reward_id,cash_cost,note,created_at)
      values(v_client,v_prog,v_member,'redeem',-v_cost,v_reward,v_cash,v_rname,v_ts+interval '1 hour');
      v_bal:=v_bal-v_cost;
     end if;
    end if;
   end if;
  end loop;
 end loop;
 raise notice 'Demo client id: %',v_client;
 raise notice 'Cashier device key (shown once): %',v_key;
 raise notice 'Registration slug: demogym01  ->  /loyalty.html?p=demogym01';
end $$;
