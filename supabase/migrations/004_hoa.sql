-- Manager-only profile and private acceptance documents. Original acts remain in the registry.
create table public.hoa_profiles(
 courtyard_id uuid primary key references public.courtyards on delete cascade,
 name text not null, bin text not null check(bin ~ '^[0-9]{12}$'), contact text not null, signer text not null
);
alter table public.hoa_profiles enable row level security;
create policy "Manager profile" on public.hoa_profiles for select to authenticated using
 (exists(select 1 from public.hoa_memberships m where m.courtyard_id=hoa_profiles.courtyard_id and m.user_id=auth.uid() and m.role='hoa_manager'));
grant select on public.hoa_profiles to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('hoa-acts','hoa-acts',false,15728640,array['application/pdf'])
on conflict(id) do update set public=false,file_size_limit=15728640,allowed_mime_types=array['application/pdf'];

create or replace function public.hoa_board(p_court uuid default null)
returns jsonb language plpgsql stable security invoker as $$
declare options jsonb; chosen jsonb; cid uuid;
begin
 select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'address',c.address,'manager',m.display_name,
 'lng',ST_X(c.center),'lat',ST_Y(c.center)) order by c.name) into options
 from public.hoa_memberships m join public.courtyards c on c.id=m.courtyard_id
 where m.role='hoa_manager' and m.user_id=auth.uid();
 select value into chosen from jsonb_array_elements(options)
 where p_court is null or value->>'id'=p_court::text limit 1;
 if chosen is null then raise insufficient_privilege; end if;
 cid:=(chosen->>'id')::uuid;
 return jsonb_build_object('demo',false,'courts',options,'court',chosen,
  'profile',(select to_jsonb(f)-'courtyard_id' from public.hoa_profiles f where f.courtyard_id=cid),
  'zones',coalesce((select jsonb_agg(jsonb_build_object('short_code',z.short_code,'category',z.category,'name_ru',z.name_ru,'name_kk',z.name_kk,
   'geom',ST_AsGeoJSON(z.geom)::jsonb) order by z.short_code) from public.courtyard_zones z where z.courtyard_id=cid),'[]'),
  'acts',coalesce((select jsonb_agg(jsonb_build_object('id',w.id,'code',z.short_code,'contractor_name',w.contractor_name,
    'contract_number',w.contract_number,'acceptance_date',w.acceptance_date,'warranty_months',w.warranty_months,
    'clause',coalesce(w.clause_reference,''),'document',w.document_url) order by w.created_at desc)
    from public.warranty_contracts w join public.courtyard_zones z on z.id=w.zone_id where z.courtyard_id=cid),'[]'),
  'tickets',coalesce((select jsonb_agg(item||jsonb_build_object('code',z.short_code,'lng',ST_X(i.location),'lat',ST_Y(i.location)) order by i.created_at desc)
    from public.courtyard_zones z cross join lateral public.get_zone_card(z.short_code) card
    cross join lateral jsonb_array_elements(card.issues) item join public.issues i on i.human_id=(item->>'human_id')::int
    where z.courtyard_id=cid and i.zone_id=z.id),'[]'));
end;
$$;

-- Serialize decisions per courtyard. Only the authenticated user's assigned courtyard can be changed.
create or replace function public.hoa_apply(p_court uuid, p jsonb)
returns void language plpgsql security definer set search_path=pg_catalog,public,extensions as $$
declare
 reviewer text; kind text:=p->>'kind'; action text:=p->>'action';
 src public.issues%rowtype; dest public.issues%rowtype;
 z jsonb:=p->'zone'; f jsonb:=p->'profile'; g geometry; zid uuid;
begin
 select display_name into reviewer from public.hoa_memberships
 where user_id=auth.uid() and courtyard_id=p_court and role='hoa_manager' for share;
 if not found then raise insufficient_privilege; end if;
 perform 1 from public.courtyards where id=p_court for update;
 if kind='profile' then
   insert into public.hoa_profiles values(p_court,f->>'name',f->>'bin',f->>'contact',f->>'signer')
   on conflict(courtyard_id) do update set name=excluded.name,bin=excluded.bin,contact=excluded.contact,signer=excluded.signer;
 elsif kind='zone' then
   g:=ST_SetSRID(ST_GeomFromGeoJSON(z->'geom'),4326);
   if not ST_IsValid(g) or ST_IsEmpty(g) or GeometryType(g)<>'POLYGON' or ST_NPoints(g)>500 or
     not ST_CoveredBy(g,ST_MakeEnvelope(-180,-90,180,90,4326)) or (z->>'short_code')!~'^[A-Z0-9]{2,16}-[A-Z0-9]{1,16}$'
     then raise invalid_parameter_value; end if;
   if (p->>'create')::boolean then
    insert into public.courtyard_zones(courtyard_id,short_code,name_ru,name_kk,category,geom)
      values(p_court,z->>'short_code',z->>'name_ru',z->>'name_kk',z->>'category',g);
   else
    update public.courtyard_zones set name_ru=z->>'name_ru',name_kk=z->>'name_kk',category=z->>'category',geom=g
      where courtyard_id=p_court and short_code=z->>'short_code';
    if not found then raise insufficient_privilege; end if;
   end if;
 elsif kind='act' then
   select id into zid from public.courtyard_zones where courtyard_id=p_court and short_code=p->>'code' for share;
   if not found then raise insufficient_privilege; end if;
   if p->>'document' is not null and (p->>'document')!~('^'||p_court::text||'/[0-9a-f-]{36}[.]pdf$') then raise invalid_parameter_value; end if;
   insert into public.warranty_contracts(zone_id,contractor_name,contract_number,clause_reference,acceptance_date,warranty_months,document_url)
   values(zid,p->>'contractor_name',p->>'contract_number',p->>'clause',(p->>'acceptance_date')::date,(p->>'warranty_months')::int,p->>'document');
 elsif kind='review' then
   select i.* into src from public.issues i join public.courtyard_zones cz on cz.id=i.zone_id
    where cz.courtyard_id=p_court and i.human_id=(p->>'number')::int and i.merged_into_id is null for update of i;
   if not found then raise insufficient_privilege; end if;
   if src.status='resolved' then raise invalid_parameter_value; end if;
   if action='request' then
     insert into public.issue_events(issue_id,actor_role,actor_name,event_type)
       values(src.id,'hoa_manager',reviewer,'overview_requested');
   elsif action='merge' then
     select * into dest from public.issues where human_id=(p->>'target')::int and zone_id=src.zone_id
       and id<>src.id and merged_into_id is null and status<>'resolved' for update;
     if not found then raise invalid_parameter_value; end if;
     update public.issue_photos set issue_id=dest.id where issue_id=src.id;
     update public.issues set merged_into_id=dest.id
       where zone_id=src.zone_id and (id=src.id or merged_into_id=src.id);
     insert into public.issue_events(issue_id,actor_role,actor_name,event_type,payload) values
       (dest.id,'hoa_manager',reviewer,'issues_merged',jsonb_build_object('note','№'||src.human_id)),
       (src.id,'hoa_manager',reviewer,'merged_into',jsonb_build_object('note','№'||dest.human_id));
   elsif (action='confirm' and src.status='submitted') or
      (action='start' and src.status in ('submitted','confirmed')) or
      (action='resolve' and src.status in ('confirmed','in_progress')) then
     update public.issues set status=case action when 'confirm' then 'confirmed' when 'start' then 'in_progress' else 'resolved' end where id=src.id;
   else raise invalid_parameter_value; end if;
 else raise invalid_parameter_value; end if;
end;
$$;
revoke all on function public.hoa_apply(uuid,jsonb),public.hoa_board(uuid) from public,anon;
grant execute on function public.hoa_apply(uuid,jsonb),public.hoa_board(uuid) to authenticated;
