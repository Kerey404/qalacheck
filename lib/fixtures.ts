import type { Bounds, Issue, Place, Zone } from './model';

// The first two yards mirror 001_init_qalacheck.sql. The additional Esil yards are demo-only.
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
  {
    short_code: 'ESIL-043',
    courtyard: 'ЖК Самал',
    address: 'ул. Туркестан, 12',
    lng: 71.42467,
    lat: 51.11657,
  },
  {
    short_code: 'ESIL-044',
    courtyard: 'ЖК Көктем',
    address: 'ул. Туркестан, 16',
    lng: 71.42630,
    lat: 51.11662,
  },
  {
    short_code: 'ESIL-045',
    courtyard: 'ЖК Аққайың',
    address: 'ул. Туркестан, 14/1',
    lng: 71.42567,
    lat: 51.11583,
  },
];

function zone(
  { short_code, courtyard, address }: Place,
  name_ru: string,
  name_kk: string,
  [w, s, e, n]: Bounds,
  category: Zone['category'] = 'playground',
): Zone {
  return {
    short_code,
    courtyard,
    address,
    name_ru,
    name_kk,
    category,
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
  zone(
    places[2],
    'Дорожка к детской площадке',
    'Балалар алаңына апаратын жол',
    [71.42449, 51.11645, 71.42485, 51.11669],
    'path',
  ),
  zone(
    places[3],
    'Цветники у входа во двор',
    'Аулаға кіреберістегі гүлзарлар',
    [71.42612, 51.1165, 71.42648, 51.11674],
    'landscaping',
  ),
  zone(
    places[4],
    'Игровая зона с каруселью',
    'Каруселі бар ойын аймағы',
    [71.4255, 51.11572, 71.42584, 51.11594],
  ),
];

type SeedIssue = Pick<Issue, 'human_id' | 'status' | 'has_warranty_act'> & {
  description: string;
};

export const issues: Record<string, SeedIssue> = {
  'ESIL-042': {
    human_id: 1,
    status: 'confirmed',
    has_warranty_act: true,
    description:
      'Разошлось резиновое тартановое покрытие под левыми качелями, виден край бетонного основания.',
  },
  'SARY-076': {
    human_id: 2,
    status: 'submitted',
    has_warranty_act: false,
    description: 'Ржавая горка и сломанный борт песочницы в общем дворе двух домов.',
  },
  // Keep new seed numbers separate from reports already saved in local demos.
  'ESIL-043': {
    human_id: 900001,
    status: 'resolved',
    has_warranty_act: true,
    description: 'Просевшие плитки на дорожке заменены, перепад высоты устранён.',
  },
  'ESIL-044': {
    human_id: 900002,
    status: 'in_progress',
    has_warranty_act: true,
    description: 'Подрядчик восстанавливает сломанное ограждение цветника.',
  },
  'ESIL-045': {
    human_id: 900003,
    status: 'submitted',
    has_warranty_act: false,
    description: 'У карусели шатается поручень.',
  },
};
