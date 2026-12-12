-- QalaCheck MVP v1.0 — PostgreSQL + PostGIS Schema, RPCs, RLS & Seed Data
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Courtyards (ЖК / Дворы)
CREATE TABLE courtyards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  district TEXT NOT NULL CHECK (district IN ('Есиль', 'Нура', 'Сарыарка', 'Алматы', 'Байконур', 'Сарайшык')),
  address TEXT NOT NULL,
  center GEOMETRY(Point, 4326) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. HOA Managers mapping (for RLS scoping)
CREATE TABLE hoa_memberships (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  courtyard_id UUID NOT NULL REFERENCES courtyards(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'hoa_manager',
  display_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, courtyard_id)
);

-- 3. Courtyard Zones (each zone has its own acceptance date & warranty)
CREATE TABLE courtyard_zones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  courtyard_id UUID NOT NULL REFERENCES courtyards(id) ON DELETE CASCADE,
  short_code TEXT UNIQUE NOT NULL,
  name_ru TEXT NOT NULL,
  name_kk TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('playground', 'path', 'landscaping')),
  geom GEOMETRY(Polygon, 4326) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Warranty Contracts & Acceptance Acts
CREATE TABLE warranty_contracts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_id UUID NOT NULL REFERENCES courtyard_zones(id) ON DELETE CASCADE,
  contractor_name TEXT NOT NULL,
  contract_number TEXT,
  acceptance_date DATE, -- NULL means "Warranty Unknown"
  warranty_months INT CHECK (warranty_months IS NULL OR warranty_months > 0),
  document_url TEXT,
  clause_reference TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Issues (Defect status strictly decoupled from warranty status)
CREATE TABLE issues (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  human_id SERIAL UNIQUE,
  zone_id UUID REFERENCES courtyard_zones(id) ON DELETE SET NULL,
  location GEOMETRY(Point, 4326) NOT NULL,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'confirmed', 'in_progress', 'resolved')),
  description TEXT,
  merged_into_id UUID REFERENCES issues(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. Issue Photos (Evidence + Seasonal tracking)
CREATE TABLE issue_photos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_id UUID NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  url_full TEXT NOT NULL,
  url_thumb TEXT NOT NULL,
  photo_type TEXT NOT NULL DEFAULT 'defect' CHECK (photo_type IN ('defect', 'overview', 'after_repair')),
  season_label TEXT,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  gps_verified BOOLEAN NOT NULL DEFAULT false,
  blur_score NUMERIC
);

-- 7. Issue Events (Audit log / Timeline)
CREATE TABLE issue_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_id UUID NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  actor_role TEXT NOT NULL CHECK (actor_role IN ('resident', 'hoa_manager', 'system')),
  actor_name TEXT,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Spatial & Lookup Indexes
CREATE INDEX idx_courtyards_center ON courtyards USING GIST (center);
CREATE INDEX idx_zones_geom ON courtyard_zones USING GIST (geom);
CREATE INDEX idx_issues_loc ON issues USING GIST (location);
CREATE INDEX idx_issues_status ON issues (status);
CREATE INDEX idx_zones_short_code ON courtyard_zones (short_code);

-- RPC 1: Fast Viewport Query (returns GeoJSON-ready rows inside map bbox)
CREATE OR REPLACE FUNCTION get_issues_in_bbox(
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
LANGUAGE sql STABLE AS $$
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
  WHERE i.merged_into_id IS NULL
    AND i.location && ST_MakeEnvelope(min_lng, min_lat, max_lng, max_lat, 4326);
$$;

-- RPC 2: Duplicate Check within radius (default 15 meters)
CREATE OR REPLACE FUNCTION get_nearby_open_issues(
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
LANGUAGE sql STABLE AS $$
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
    AND ST_DWithin(
      i.location::geography,
      ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography,
      radius_meters
    )
  ORDER BY distance_m ASC
  LIMIT 5;
$$;

-- Row Level Security (RLS)
ALTER TABLE courtyards ENABLE ROW LEVEL SECURITY;
ALTER TABLE courtyard_zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE warranty_contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE issue_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE issue_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoa_memberships ENABLE ROW LEVEL SECURITY;

-- Public Read Policies
CREATE POLICY "Public read courtyards" ON courtyards FOR SELECT USING (true);
CREATE POLICY "Public read zones" ON courtyard_zones FOR SELECT USING (true);
CREATE POLICY "Public read warranties" ON warranty_contracts FOR SELECT USING (true);
CREATE POLICY "Public read issues" ON issues FOR SELECT USING (true);
CREATE POLICY "Public read photos" ON issue_photos FOR SELECT USING (true);
CREATE POLICY "Public read events" ON issue_events FOR SELECT USING (true);

-- Resident Insert Policies (rate-limited at API / Edge layer + Turnstile)
CREATE POLICY "Public create issues" ON issues FOR INSERT WITH CHECK (status = 'submitted');
CREATE POLICY "Public add photos" ON issue_photos FOR INSERT WITH CHECK (true);
CREATE POLICY "Public add resident events" ON issue_events FOR INSERT WITH CHECK (actor_role = 'resident');

-- HOA Manager Scoped Write Policies
CREATE POLICY "HOA manage own zones" ON courtyard_zones
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM hoa_memberships hm
      WHERE hm.user_id = auth.uid() AND hm.courtyard_id = courtyard_zones.courtyard_id
    )
  );

CREATE POLICY "HOA manage own warranties" ON warranty_contracts
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM courtyard_zones z
      JOIN hoa_memberships hm ON hm.courtyard_id = z.courtyard_id
      WHERE z.id = warranty_contracts.zone_id AND hm.user_id = auth.uid()
    )
  );

CREATE POLICY "HOA update own issues" ON issues
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM courtyard_zones z
      JOIN hoa_memberships hm ON hm.courtyard_id = z.courtyard_id
      WHERE z.id = issues.zone_id AND hm.user_id = auth.uid()
    )
  );

CREATE POLICY "HOA read own membership" ON hoa_memberships
  FOR SELECT USING (user_id = auth.uid());

-- ============================================================================
-- SEED DATA (Real Astana Pilot Coordinates: Yessil & Saryarka)
-- ============================================================================
WITH c1 AS (
  INSERT INTO courtyards (name, district, address, center)
  VALUES ('ЖК Арман', 'Есиль', 'ул. Туркестан, 14', ST_SetSRID(ST_MakePoint(71.4255, 51.1165), 4326))
  RETURNING id
),
c2 AS (
  INSERT INTO courtyards (name, district, address, center)
  VALUES ('Двор пр. Республики, 76', 'Сарыарка', 'пр. Республики, 76', ST_SetSRID(ST_MakePoint(71.4228, 51.1742), 4326))
  RETURNING id
),
z1 AS (
  INSERT INTO courtyard_zones (courtyard_id, short_code, name_ru, name_kk, category, geom)
  SELECT c1.id, 'ESIL-042', 'Детская площадка, зона качелей (подъезд №2)', 'Балалар алаңы, әткеншек аймағы (№2 кіреберіс)', 'playground',
         ST_GeomFromText('POLYGON((71.4252 51.1163, 71.4258 51.1163, 71.4258 51.1167, 71.4252 51.1167, 71.4252 51.1163))', 4326)
  FROM c1 RETURNING id
),
z2 AS (
  INSERT INTO courtyard_zones (courtyard_id, short_code, name_ru, name_kk, category, geom)
  SELECT c2.id, 'SARY-076', 'Детская горка и песочница', 'Балалар сырғанағы мен құмсалғыш', 'playground',
         ST_GeomFromText('POLYGON((71.4225 51.1740, 71.4231 51.1740, 71.4231 51.1744, 71.4225 51.1744, 71.4225 51.1740))', 4326)
  FROM c2 RETURNING id
),
w1 AS (
  INSERT INTO warranty_contracts (zone_id, contractor_name, contract_number, acceptance_date, warranty_months, clause_reference)
  SELECT z1.id, 'ТОО «Астана-Двор Строй»', '№ 5789-Г', DATE '2026-06-10', 12, 'п. 4.2 договора'
  FROM z1 RETURNING id
),
i1 AS (
  INSERT INTO issues (zone_id, location, status, description)
  SELECT z1.id, ST_SetSRID(ST_MakePoint(71.4255, 51.1165), 4326), 'confirmed',
         'Разошлось резиновое тартановое покрытие под левыми качелями, виден край бетонного основания.'
  FROM z1 RETURNING id
),
i2 AS (
  INSERT INTO issues (zone_id, location, status, description)
  SELECT z2.id, ST_SetSRID(ST_MakePoint(71.4228, 51.1742), 4326), 'submitted',
         'Ржавая горка и сломанный борт песочницы в общем дворе двух домов.'
  FROM z2 RETURNING id
)
INSERT INTO issue_events (issue_id, actor_role, actor_name, event_type, payload)
SELECT i1.id, 'hoa_manager', 'А. Сериков (Председатель ОСИ)', 'status_confirmed', '{"note": "Поломка подтверждена при осмотре"}'::jsonb
FROM i1;
