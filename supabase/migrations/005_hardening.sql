-- Run as migration owner after 004. No user data is rewritten.
revoke create on schema public from public,anon,authenticated;
drop policy if exists "HOA update own issues" on public.issues;
drop policy if exists "HOA manage own zones" on public.courtyard_zones;
drop policy if exists "HOA manage own warranties" on public.warranty_contracts;
revoke all on public.hoa_memberships,public.hoa_profiles,public.resident_receipts,
 public.courtyards,public.courtyard_zones,public.issues,public.issue_photos,
 public.issue_events,public.warranty_contracts from public,anon,authenticated;
grant select on public.courtyards,public.courtyard_zones,public.issues,public.issue_photos,
 public.issue_events to anon,authenticated;
grant select(id,zone_id,contractor_name,contract_number,acceptance_date,warranty_months,created_at)
 on public.warranty_contracts to anon,authenticated;
grant select on public.hoa_memberships to authenticated;
grant select,update on public.courtyard_zones to service_role;
grant select on public.courtyards,public.warranty_contracts to service_role;
grant select,insert,update on public.issues,public.issue_photos,public.issue_events to service_role;
grant usage on sequence public.issues_human_id_seq to service_role;

alter table public.courtyard_zones add constraint astana_polygon check (
 ST_IsValid(geom) and not ST_IsEmpty(geom) and ST_NPoints(geom)<=200
 and ST_NumInteriorRings(geom)=0 and ST_CoveredBy(geom,ST_MakeEnvelope(70.7,50.7,72.1,51.6,4326))
);

CREATE OR REPLACE FUNCTION public.get_issues_in_bbox(
  min_lng DOUBLE PRECISION,
  min_lat DOUBLE PRECISION,
  max_lng DOUBLE PRECISION,
  max_lat DOUBLE PRECISION
)
RETURNS TABLE (
  id UUID,
  human_id INT,
  zone_id UUID,
  short_code TEXT,
  category TEXT,
  status TEXT,
  has_warranty_act BOOLEAN,
  lng DOUBLE PRECISION,
  lat DOUBLE PRECISION,
  created_at TIMESTAMPTZ
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$
  SELECT
    i.id,
    i.human_id,
    i.zone_id,
    z.short_code,
    COALESCE(z.category, 'playground') AS category,
    i.status,
    EXISTS (
      SELECT 1 FROM warranty_contracts wc
      WHERE wc.zone_id = i.zone_id AND wc.acceptance_date IS NOT NULL
    ) AS has_warranty_act,
    ST_X(i.location) AS lng,
    ST_Y(i.location) AS lat,
    i.created_at
  FROM issues i
  LEFT JOIN courtyard_zones z ON z.id = i.zone_id
  WHERE min_lng>=70.7 and max_lng<=72.1 and min_lat>=50.7 and max_lat<=51.6
    and max_lng>min_lng and max_lat>min_lat and max_lng-min_lng<=0.85 and max_lat-min_lat<=0.55 AND i.merged_into_id IS NULL
    AND i.location && ST_MakeEnvelope(min_lng, min_lat, max_lng, max_lat, 4326) LIMIT 500;
$$;

-- RPC 2: Duplicate Check within radius (default 15 meters)
CREATE OR REPLACE FUNCTION public.get_nearby_open_issues(
  p_lng DOUBLE PRECISION,
  p_lat DOUBLE PRECISION,
  radius_meters DOUBLE PRECISION DEFAULT 15
)
RETURNS TABLE (
  id UUID,
  human_id INT,
  status TEXT,
  description TEXT,
  distance_m DOUBLE PRECISION,
  created_at TIMESTAMPTZ
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$
  SELECT
    i.id,
    i.human_id,
    i.status,
    i.description,
    ST_Distance(
      i.location::geography,
      ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography
    ) AS distance_m,
    i.created_at
  FROM issues i
  WHERE i.merged_into_id IS NULL
    AND i.status <> 'resolved'
    AND p_lng between 70.7 and 72.1 and p_lat between 50.7 and 51.6
    AND radius_meters between 0 and 15
    AND ST_DWithin(
      i.location::geography,
      ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography,
      radius_meters
    )
  ORDER BY distance_m ASC
  LIMIT 5;
$$;

create or replace function public.get_zones_in_bbox(
  min_lng double precision, min_lat double precision,
  max_lng double precision, max_lat double precision
) returns table (
  short_code text, category text, name_ru text, name_kk text,
  courtyard text, address text, geom jsonb
) language sql stable security invoker set search_path = public, pg_temp as $$
  select z.short_code, z.category, z.name_ru, z.name_kk, c.name, c.address,
         ST_AsGeoJSON(z.geom)::jsonb
  from public.courtyard_zones z
  join public.courtyards c on c.id = z.courtyard_id
  where min_lng>=70.7 and max_lng<=72.1 and min_lat>=50.7 and max_lat<=51.6
    and max_lng>min_lng and max_lat>min_lat and max_lng-min_lng<=0.85 and max_lat-min_lat<=0.55 and z.geom && ST_MakeEnvelope(min_lng,min_lat,max_lng,max_lat,4326)
    and ST_Intersects(z.geom, ST_MakeEnvelope(min_lng,min_lat,max_lng,max_lat,4326)) limit 500;
$$;

create or replace function public.search_map_zones(q text)
returns table (short_code text, courtyard text, address text, lng double precision, lat double precision)
language sql stable security invoker set search_path = public, pg_temp as $$
  select z.short_code, c.name, c.address,
         ST_X(ST_PointOnSurface(z.geom)), ST_Y(ST_PointOnSurface(z.geom))
  from public.courtyard_zones z join public.courtyards c on c.id = z.courtyard_id
  where length(q)<=100 and strpos(lower(c.name || ' ' || c.address || ' ' || z.short_code), lower(q)) > 0
  order by lower(z.short_code) = lower(q) desc, c.name, z.short_code
  limit 8;
$$;

alter function public.get_zone_card(text) security invoker;
alter function public.get_zone_card(text) set search_path = public, pg_temp;
alter function public.submit_resident_report(jsonb) set search_path = public, pg_temp;
alter function public.record_issue_status() set search_path = public, pg_temp;
alter function public.hoa_apply(uuid,jsonb) set search_path = public, pg_temp;
-- Board reads private act keys only after the explicit membership check in 004.
alter function public.hoa_board(uuid) security definer;
alter function public.hoa_board(uuid) set search_path = public, pg_temp;
revoke execute on function public.hoa_apply(uuid,jsonb),public.record_issue_status(),
 public.hoa_board(uuid), public.submit_resident_report(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.submit_resident_report(jsonb) to service_role;
grant execute on function public.hoa_board(uuid) to authenticated;

-- No browser role can call the internal mutation function. The verified manager ID
-- comes exclusively from the server. Preserve reviewer attribution in the trigger.
create function public.hoa_execute(p_manager uuid,p_court uuid,p jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare reviewer text; ticket uuid; photo jsonb:=p->'photo';
begin
 select display_name into reviewer from public.hoa_memberships where user_id=p_manager
   and courtyard_id=p_court and role='hoa_manager' for share;
 if not found then raise insufficient_privilege; end if;
 perform set_config('request.jwt.claim.sub',p_manager::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',p_manager)::text,true);
 if p->>'kind'='repair' then
   perform 1 from public.courtyards where id=p_court for update;
   select i.id into ticket from public.issues i join public.courtyard_zones z on z.id=i.zone_id
    where i.human_id=(p->>'number')::int and z.courtyard_id=p_court and i.merged_into_id is null for update of i;
   if not found then raise insufficient_privilege; end if;
   insert into public.issue_photos(issue_id,url_full,url_thumb,photo_type,captured_at,blur_score)
    values(ticket,photo->>'url_full',photo->>'url_thumb','after_repair',(photo->>'captured_at')::timestamptz,
    (photo->>'blur_score')::numeric);
   insert into public.issue_events(issue_id,actor_role,actor_name,event_type)
    values(ticket,'hoa_manager',reviewer,'after_repair_added');
 else
   perform public.hoa_apply(p_court,p);
 end if;
end;
$$;
revoke all on function public.hoa_execute(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.hoa_execute(uuid,uuid,jsonb) to service_role;

-- One row per HMAC(IP,scope). Row locking makes the sliding window atomic across replicas.
create table public.ip_windows (
 key_hash text primary key, hits timestamptz[] not null default '{}', expires timestamptz not null default now()
);
create index ip_expiry on public.ip_windows(expires);
alter table public.ip_windows enable row level security;
revoke all on public.ip_windows from public,anon,authenticated;
create function public.take_ip_slot(p_key text,p_limit int,p_seconds int)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare recent timestamptz[]; stamp timestamptz; span interval;
begin
 if p_key is null or p_key !~ '^[0-9a-f]{64}$' or p_limit not between 1 and 100
   or p_seconds not between 1 and 3600 or p_limit is null or p_seconds is null then raise invalid_parameter_value; end if;
 span:=make_interval(secs=>p_seconds);
 delete from public.ip_windows where key_hash in
   (select key_hash from public.ip_windows where expires<now() limit 32 for update skip locked);
 insert into public.ip_windows(key_hash) values(p_key) on conflict do nothing;
 select hits into recent from public.ip_windows where key_hash=p_key for update;
 stamp:=clock_timestamp();
 recent:=array(select h from unnest(recent) h where h>stamp-span);
 if cardinality(recent)>=p_limit then return false; end if;
 update public.ip_windows set hits=array_append(recent,stamp),expires=stamp+span where key_hash=p_key;
 return true;
end;
$$;
revoke all on function public.take_ip_slot(text,int,int) from public,anon,authenticated;
grant execute on function public.take_ip_slot(text,int,int) to service_role;

update storage.buckets set public=false where id='hoa-acts';
do $$
begin
 if to_regclass('storage.objects') is not null then
   execute 'create policy "QalaCheck private acts" on storage.objects as restrictive for all to anon,authenticated
      using (bucket_id <> ''hoa-acts'') with check (bucket_id <> ''hoa-acts'')';
   execute 'create policy "QalaCheck server photos" on storage.objects as restrictive for insert to anon,authenticated
      with check (bucket_id <> ''issue-photos'')';
   execute 'create policy "QalaCheck immutable photos" on storage.objects as restrictive for update to anon,authenticated
      using (bucket_id <> ''issue-photos'') with check (bucket_id <> ''issue-photos'')';
   execute 'create policy "QalaCheck retain photos" on storage.objects as restrictive for delete to anon,authenticated
      using (bucket_id <> ''issue-photos'')';
 end if;
end;
$$;

-- Restrict execution to the exact API roles, including installations with broad default grants.
do $$
declare f regprocedure;
begin
 foreach f in array array[
   'public.get_issues_in_bbox(float8,float8,float8,float8)'::regprocedure,
   'public.get_zones_in_bbox(float8,float8,float8,float8)'::regprocedure,
   'public.get_nearby_open_issues(float8,float8,float8)'::regprocedure,
   'public.search_map_zones(text)'::regprocedure,
   'public.get_zone_card(text)'::regprocedure] loop
   execute format('revoke all on function %s from public',f);
   execute format('grant execute on function %s to anon,authenticated,service_role',f);
 end loop;
end;
$$;
