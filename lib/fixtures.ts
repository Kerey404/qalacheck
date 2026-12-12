import type { Bounds, Issue, Place, Zone } from './model';

// Mirrors the two rectangular polygons and issue locations in 001_init_qalacheck.sql.
export const places: Place[] = [
  {
    short_code: 'ESIL-042',
    courtyard: 'ЖК Арман',
    address: 'ул. Туркестан, 14',
    lng: 71.4255,
    lat: 51.1165,
  },
  {
    short_code: 'SARY-076',
    courtyard: 'Двор пр. Республики, 76',
    address: 'пр. Республики, 76',
    lng: 71.4228,
    lat: 51.1742,
  },
];

function zone(
  { short_code, courtyard, address }: Place,
  name_ru: string,
  name_kk: string,
  [w, s, e, n]: Bounds,
): Zone {
  return {
    short_code,
    courtyard,
    address,
    name_ru,
    name_kk,
    category: 'playground',
    geom: {
      type: 'Polygon',
      coordinates: [
        [
          [w, s],
          [e, s],
          [e, n],
          [w, n],
          [w, s],
        ],
      ],
    },
  };
}

export const zones = [
  zone(
    places[0],
    'Детская площадка, зона качелей (подъезд №2)',
    'Балалар алаңы, әткеншек аймағы (№2 кіреберіс)',
    [71.4252, 51.1163, 71.4258, 51.1167],
  ),
  zone(
    places[1],
    'Детская горка и песочница',
    'Балалар сырғанағы мен құмсалғыш',
    [71.4225, 51.174, 71.4231, 51.1744],
  ),
];
export const issues: Issue[] = places.map(({ short_code, lng, lat }, i) => ({
  short_code,
  lng,
  lat,
  human_id: i + 1,
  category: 'playground',
  status: i === 0 ? 'confirmed' : 'submitted',
  has_warranty_act: i === 0,
}));
