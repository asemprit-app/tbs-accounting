-- TBLP: edit a member's name and phone. Only the owner account may do it, and every change is logged.
-- Additive: one table, one function, and removal of direct UPDATE on loyalty_members for staff.

create table if not exists public.loyalty_member_edits (
 id uuid primary key default gen_random_uuid(),
 member_id uuid not null,
 program_id uuid not null,
 old_name text not null,
 new_name text not null,
 old_phone text not null,
 new_phone text not null,
 edited_by text not null,
 edited_at timestamptz not null default now()
);
create index if not exists loyalty_member_edits_member_idx on public.loyalty_member_edits(member_id,edited_at desc);

alter table public.loyalty_member_edits enable row level security;
drop policy if exists loyalty_member_edits_staff_read on public.loyalty_member_edits;
create policy loyalty_member_edits_staff_read on public.loyalty_member_edits for select to authenticated using (public.tbs_is_staff());
revoke all on public.loyalty_member_edits from public,anon,authenticated;
grant select on public.loyalty_member_edits to authenticated;

-- Staff could previously UPDATE members directly through the table API. From now on edits go through the function below.
revoke update on public.loyalty_members from public,anon,authenticated;

create or replace function public.loyalty_staff_update_member(p_member uuid,p_name text,p_phone text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
 m public.loyalty_members;
 v_email text:=lower(coalesce(auth.jwt()->>'email',''));
 v_name text:=trim(coalesce(p_name,''));
 v_phone text:=regexp_replace(coalesce(p_phone,''),'\D','','g');
begin
 if not public.tbs_is_staff() or v_email<>'asemprit@twelvestrategies.com' then raise exception 'TBLP:NOT_ALLOWED'; end if;
 if char_length(v_name) not between 2 and 80 then raise exception 'TBLP:NAME_INVALID'; end if;
 if v_phone !~ '^[0-9]{7,15}$' then raise exception 'TBLP:PHONE_INVALID'; end if;
 select * into m from public.loyalty_members where id=p_member for update;
 if not found then raise exception 'TBLP:MEMBER_INVALID'; end if;
 if m.name=v_name and m.phone=v_phone then return jsonb_build_object('changed',false,'name',m.name,'phone',m.phone); end if;
 begin
  update public.loyalty_members set name=v_name,phone=v_phone where id=m.id;
 exception when unique_violation then raise exception 'TBLP:ALREADY_REGISTERED';
 end;
 insert into public.loyalty_member_edits(member_id,program_id,old_name,new_name,old_phone,new_phone,edited_by)
 values(m.id,m.program_id,m.name,v_name,m.phone,v_phone,v_email);
 return jsonb_build_object('changed',true,'name',v_name,'phone',v_phone);
end $$;

revoke all on function public.loyalty_staff_update_member(uuid,text,text) from public,anon,authenticated;
grant execute on function public.loyalty_staff_update_member(uuid,text,text) to authenticated;
