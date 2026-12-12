-- Keep the spatial filter on the indexed geometry. These functions run with
-- the caller's permissions and the public SELECT policies from 001.
create or replace function public.get_zones_in_bbox(
  min_lng double precision, min_lat double precision,
  max_lng double precision, max_lat double precision
) returns table (
  short_code text, category text, name_ru text, name_kk text,
  courtyard text, address text, geom jsonb
) language sql stable security invoker as $$
  select z.short_code, z.category, z.name_ru, z.name_kk, c.name, c.address,
         ST_AsGeoJSON(z.geom)::jsonb
  from public.courtyard_zones z
  join public.courtyards c on c.id = z.courtyard_id
  where z.geom && ST_MakeEnvelope(min_lng,min_lat,max_lng,max_lat,4326)
    and ST_Intersects(z.geom, ST_MakeEnvelope(min_lng,min_lat,max_lng,max_lat,4326));
$$;

create or replace function public.search_map_zones(q text)
returns table (short_code text, courtyard text, address text, lng double precision, lat double precision)
language sql stable security invoker as $$
  select z.short_code, c.name, c.address,
         ST_X(ST_PointOnSurface(z.geom)), ST_Y(ST_PointOnSurface(z.geom))
  from public.courtyard_zones z join public.courtyards c on c.id = z.courtyard_id
  where strpos(lower(c.name || ' ' || c.address || ' ' || z.short_code), lower(q)) > 0
  order by lower(z.short_code) = lower(q) desc, c.name, z.short_code
  limit 8;
$$;
