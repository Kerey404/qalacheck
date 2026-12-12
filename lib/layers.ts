import type { GeoJSONSource, Map, StyleSpecification } from 'maplibre-gl';
import type { Status, ViewportData } from './model';
import tokens from '@/design-freeze/v4.0/tokens.json';

const { color } = tokens;

const styleUrl =
  process.env.NEXT_PUBLIC_MAP_STYLE_URL || 'https://tiles.openfreemap.org/styles/positron';
const fonts = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';

export async function getStyle(signal: AbortSignal): Promise<StyleSpecification> {
  const response = await fetch(styleUrl, { signal });
  if (!response.ok) throw new Error('Style unavailable');
  const style: StyleSpecification = await response.json();
  style.glyphs ||= fonts;
  style.layers = style.layers.filter(
    (layer) =>
      !/(^|[-_])(poi|shop|cafe|restaurant)s?([-_]|$)/i.test(layer.id) &&
      !('source-layer' in layer && layer['source-layer'] === 'poi'),
  );
  return style;
}

export const plainStyle: StyleSpecification = {
  version: 8,
  sources: {},
  glyphs: fonts,
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': color['bg-canvas'] } }],
};

export const fills: Record<Status, string> = {
  submitted: color['status-err-text'],
  confirmed: color['status-warn-text'],
  in_progress: color['status-warn-text'],
  resolved: color['status-ok-text'],
};

// Generate small reusable textures once. MapLibre draws all instances in one symbol layer.
function pin(status: Status, missing: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = 120;
  canvas.height = 132;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(2, 2);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.fillStyle = fills[status];
  ctx.strokeStyle = color['bg-surface'];
  ctx.lineWidth = 3;
  const shape = new Path2D('M30 64 C26 60 7 44 7 30 A23 23 0 1 1 53 30 C53 44 34 60 30 64Z');
  ctx.fill(shape);
  ctx.stroke(shape);
  const path =
    status === 'submitted'
      ? 'M30 20V31 M30 38v0.3'
      : status === 'resolved'
        ? 'M20 30l7 7 13-15'
        : 'M30 19a11 11 0 1 0 .01 0 M30 24v6l5 3';
  ctx.stroke(new Path2D(path));
  if (missing) {
    ctx.beginPath();
    ctx.arc(48, 12, 10, 0, 2 * Math.PI);
    ctx.fillStyle = color['bg-surface'];
    ctx.fill();
    ctx.strokeStyle = color['brand-primary'];
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = color['brand-primary'];
    ctx.font = 'bold 16px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText('?', 48, 18);
  }
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

export function addLayers(map: Map) {
  const empty = { type: 'FeatureCollection' as const, features: [] };
  map.addSource('courtyard_zones', { type: 'geojson', data: empty });
  map.addSource('issues', {
    type: 'geojson',
    data: empty,
    cluster: true,
    clusterMaxZoom: 16,
    clusterRadius: 52,
  });
  map.addLayer({
    id: 'zone-fill',
    type: 'fill',
    source: 'courtyard_zones',
    paint: { 'fill-color': color['status-ok-text'], 'fill-opacity': 0.15 },
  });
  map.addLayer({
    id: 'zone-line',
    type: 'line',
    source: 'courtyard_zones',
    paint: { 'line-color': color['brand-hover'], 'line-width': 2, 'line-dasharray': [3, 2] },
  });
  map.addLayer({
    id: 'zone-name',
    type: 'symbol',
    source: 'courtyard_zones',
    minzoom: 15,
    layout: {
      'text-field': ['get', 'courtyard'],
      'text-font': ['Noto Sans Bold'],
      'text-size': 14,
      'text-anchor': 'top',
      'text-offset': [0, 0.8],
      'text-allow-overlap': true,
    },
    paint: {
      'text-color': color['brand-primary'],
      'text-halo-color': color['bg-surface'],
      'text-halo-width': 2,
    },
  });
  map.addLayer({
    id: 'clusters',
    type: 'circle',
    source: 'issues',
    filter: ['has', 'point_count'],
    paint: {
      'circle-radius': 23,
      'circle-color': color['brand-primary'],
      'circle-stroke-width': 3,
      'circle-stroke-color': color['bg-surface'],
    },
  });
  map.addLayer({
    id: 'numbers',
    type: 'symbol',
    source: 'issues',
    filter: ['has', 'point_count'],
    layout: {
      'text-field': ['get', 'point_count_abbreviated'],
      'text-font': ['Noto Sans Bold'],
      'text-size': 15,
      'text-allow-overlap': true,
    },
    paint: { 'text-color': color['bg-surface'] },
  });
  for (const status of Object.keys(fills) as Status[]) {
    for (const missing of [false, true]) {
      map.addImage(status + (missing ? '-unknown' : ''), pin(status, missing), { pixelRatio: 2 });
    }
  }
  map.addLayer({
    id: 'pins',
    type: 'symbol',
    source: 'issues',
    filter: ['!', ['has', 'point_count']],
    layout: {
      'icon-image': [
        'concat',
        ['get', 'status'],
        ['case', ['get', 'has_warranty_act'], '', '-unknown'],
      ],
      'icon-anchor': 'bottom',
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
    },
  });
}

export function updateLayers(map: Map, { issues, zones }: ViewportData) {
  map.getSource<GeoJSONSource>('courtyard_zones')?.setData({
    type: 'FeatureCollection',
    features: zones.map(({ geom, ...properties }) => ({
      type: 'Feature',
      geometry: geom,
      properties,
    })),
  });
  map.getSource<GeoJSONSource>('issues')?.setData({
    type: 'FeatureCollection',
    features: issues.map(({ lng, lat, ...properties }) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lng, lat] },
      properties,
    })),
  });
}
