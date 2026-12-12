-- Public, zone-scoped read. Only expose fields displayed by the resident app.
create index if not exists issues_by_zone on public.issues(zone_id);
create index if not exists events_by_issue on public.issue_events(issue_id,created_at);
create index if not exists photos_by_issue on public.issue_photos(issue_id,captured_at);
create index if not exists contracts_by_zone on public.warranty_contracts(zone_id);
create index if not exists nearby_geography on public.issues using gist ((location::geography));

create or replace function public.get_zone_card(p_code text)
returns table(short_code text, courtyard text, address text, category text, name_ru text, name_kk text,
              lng float8,lat float8,contract jsonb,issues jsonb)
language sql stable security invoker as $$
 select z.short_code,c.name,c.address,z.category,z.name_ru,z.name_kk,
        ST_X(ST_PointOnSurface(z.geom)),ST_Y(ST_PointOnSurface(z.geom)),
   (select jsonb_build_object('acceptance_date',w.acceptance_date,'warranty_months',w.warranty_months,
      'contract_number',w.contract_number,'contractor_name',w.contractor_name)
    from public.warranty_contracts w where w.zone_id=z.id
    order by w.acceptance_date desc nulls last,w.created_at desc limit 1),
   coalesce((select jsonb_agg(jsonb_build_object(
      'human_id',i.human_id,'status',i.status,'description',i.description,'created_at',i.created_at,
      'events',coalesce((select jsonb_agg(jsonb_build_object('actor_role',e.actor_role,
         'actor_name',e.actor_name,'event_type',e.event_type,'created_at',e.created_at,'note',e.payload->>'note')
         order by e.created_at) from public.issue_events e where e.issue_id=i.id),'[]'::jsonb),
      'photos',coalesce((select jsonb_agg(jsonb_build_object('photo_type',p.photo_type,'url_full',p.url_full,
         'url_thumb',p.url_thumb,'captured_at',p.captured_at,'blur_score',p.blur_score)
         order by p.captured_at) from public.issue_photos p where p.issue_id=i.id),'[]'::jsonb)
    ) order by i.created_at desc) from public.issues i where i.zone_id=z.id and i.merged_into_id is null),'[]'::jsonb)
 from public.courtyard_zones z join public.courtyards c on c.id=z.courtyard_id where z.short_code=p_code;
$$;

-- Residents submit through the validated Next route. No direct writes with the anon key.
drop policy if exists "Public create issues" on public.issues;
drop policy if exists "Public add photos" on public.issue_photos;
drop policy if exists "Public add resident events" on public.issue_events;
-- The manager policies in 001 consult this membership through RLS.
alter policy "HOA read own membership" on public.hoa_memberships
  to authenticated using (user_id = auth.uid() and role = 'hoa_manager');

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('issue-photos','issue-photos',true,512000,array['image/webp'])
on conflict(id) do nothing;

create table public.resident_receipts (
  request_id uuid primary key,
  device_hash text not null,
  human_id int not null,
  created_at timestamptz not null default now()
);
alter table public.resident_receipts enable row level security;
revoke all on public.resident_receipts from anon,authenticated;
grant select, insert on public.resident_receipts to service_role;
create index receipts_by_device on public.resident_receipts(device_hash,created_at);

-- The transaction also rechecks duplicates for requests replayed after an outage.
create or replace function public.submit_resident_report(p jsonb)
returns jsonb language plpgsql security invoker as $$
declare
  req uuid := (p->>'requestId')::uuid;
  dev text := p->>'device';
  target int := (p->>'target')::int;
  result int;
  ticket uuid;
  zone public.courtyard_zones%rowtype;
  point geometry;
  near_ids int[];
begin
  perform pg_advisory_xact_lock(hashtextextended(dev,1));
  select human_id into result from public.resident_receipts where request_id=req;
  if found then return jsonb_build_object('number',result); end if;
  if (select count(*) from public.resident_receipts where device_hash=dev and created_at>now()-interval '1 hour')>=5
    then return '{"error":"limit"}'::jsonb; end if;
  select * into strict zone from public.courtyard_zones where short_code=p->>'code' for update;
  point := ST_PointOnSurface(zone.geom);
  near_ids := array(select human_id from public.get_nearby_open_issues(ST_X(point),ST_Y(point),15));
  if target is null then
    if not (near_ids <@ array(select value::int from jsonb_array_elements_text(p->'seen')))
      then return '{"error":"review"}'::jsonb; end if;
    insert into public.issues(zone_id,location,description) values(zone.id,point,p->>'description')
      returning id,human_id into ticket,result;
    insert into public.issue_events(issue_id,actor_role,event_type) values(ticket,'resident','status_submitted');
  else
    select id,human_id into ticket,result from public.issues
      where human_id=target and target=any(near_ids) and status<>'resolved' and merged_into_id is null for update;
    if not found then return '{"error":"review"}'::jsonb; end if;
    insert into public.issue_events(issue_id,actor_role,event_type,payload)
      values(ticket,'resident','photo_added',jsonb_build_object('note',p->>'description'));
  end if;
  insert into public.issue_photos(issue_id,url_full,url_thumb,photo_type,captured_at,blur_score)
    select ticket,f.url_full,f.url_thumb,f.photo_type,f.captured_at,f.blur_score
    from jsonb_to_recordset(p->'photos') f(url_full text,url_thumb text,photo_type text,captured_at timestamptz,blur_score numeric);
  insert into public.resident_receipts(request_id,device_hash,human_id) values(req,dev,result);
  return jsonb_build_object('number',result);
end;
$$;
revoke all on function public.submit_resident_report(jsonb) from public,anon,authenticated;
grant execute on function public.submit_resident_report(jsonb) to service_role;

-- Record moderator changes in the same transaction, even outside the dashboard.
create function public.record_issue_status() returns trigger language plpgsql security definer
set search_path = pg_catalog, public as $$
declare reviewer text;
begin
  select hm.display_name into reviewer from public.hoa_memberships hm
  join public.courtyard_zones z on z.courtyard_id=hm.courtyard_id
  where z.id=new.zone_id and hm.user_id=auth.uid() and hm.role='hoa_manager';
  insert into public.issue_events(issue_id,actor_role,actor_name,event_type)
  values(new.id,case when reviewer is null then 'system' else 'hoa_manager' end,
         reviewer,'status_'||new.status);
  return new;
end;
$$;
create trigger log_issue_status after update of status on public.issues
for each row when (new.status is distinct from old.status) execute function public.record_issue_status();
