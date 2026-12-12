import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { TerraDraw, TerraDrawPolygonMode, TerraDrawSelectMode, type HexColor } from 'terra-draw';
import { TerraDrawMapLibreGLAdapter } from 'terra-draw-maplibre-gl-adapter';
import { Map as GLMap, LngLatBounds } from 'maplibre-gl';
import { Plus, RotateCcw, ScanQrCode, Satellite, Map as MapIcon } from 'lucide-react';
import { getStyle, plainStyle } from '@/lib/layers';
import { categories, type Category } from '@/lib/model';
import { zoneTitle, type Board, type Plot } from '@/lib/hoa/types';
import tokens from '@/design-freeze/v4.0/tokens.json';
import type { Tools } from './client';

const pine = tokens.color['brand-hover'] as HexColor,
  white = tokens.color['bg-surface'] as HexColor;
const imagery =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
function setup(m: GLMap, board: Board, zone: Plot | undefined) {
  m.addSource('esri', {
    type: 'raster',
    tiles: [imagery],
    tileSize: 256,
    maxzoom: 19,
    attribution: 'Imagery © Esri, Maxar, Earthstar Geographics, GIS User Community',
  });
  m.addLayer({ id: 'esri-layer', source: 'esri', type: 'raster', layout: { visibility: 'none' } });
  m.addSource('courtyard_zones', {
    type: 'geojson',
    data: {
      type: 'FeatureCollection',
      features: board.zones
        .filter((z) => z.short_code !== zone?.short_code)
        .map((z) => ({
          type: 'Feature',
          properties: {},
          geometry: z.geom,
        })),
    },
  });
  m.addLayer({
    id: 'other-zones',
    type: 'fill',
    source: 'courtyard_zones',
    paint: { 'fill-color': pine, 'fill-opacity': 0.12 },
  });
  m.addLayer({
    id: 'other-lines',
    type: 'line',
    source: 'courtyard_zones',
    paint: { 'line-color': pine, 'line-width': 2, 'line-dasharray': [3, 2] },
  });
  const draw = new TerraDraw({
    adapter: new TerraDrawMapLibreGLAdapter({ map: m, coordinatePrecision: 9 }),
    modes: [
      new TerraDrawPolygonMode({
        styles: {
          fillColor: pine,
          fillOpacity: 0.19,
          outlineColor: pine,
          outlineWidth: 3,
          closingPointColor: pine,
          closingPointOutlineColor: white,
          coordinatePointColor: pine,
          coordinatePointOutlineColor: white,
        },
      }),
      new TerraDrawSelectMode({
        flags: {
          polygon: {
            feature: {
              draggable: true,
              selfIntersectable: false,
              coordinates: { draggable: true, midpoints: true, deletable: true },
            },
          },
        },
        styles: {
          selectedPolygonColor: pine,
          selectedPolygonOutlineColor: pine,
          selectedPolygonOutlineWidth: 3,
          selectedPolygonFillOpacity: 0.19,
          selectionPointColor: pine,
          selectionPointOutlineColor: white,
          selectionPointWidth: 7,
          midPointColor: white,
          midPointOutlineColor: pine,
          midPointWidth: 5,
        },
      }),
    ],
  });
  draw.start();
  if (zone) {
    const bounds = new LngLatBounds();
    for (const [lng, lat] of zone.geom.coordinates[0]) bounds.extend([lng, lat]);
    m.fitBounds(bounds, { duration: 0, padding: 85, maxZoom: 19 });
    draw.setMode('select');
    const [result] = draw.addFeatures([
      {
        type: 'Feature',
        id: draw.getFeatureId(),
        properties: { mode: 'polygon' },
        geometry: structuredClone(zone.geom),
      },
    ]);
    if (!result.valid || result.id === undefined) throw new Error('Invalid geometry');
    draw.selectFeature(result.id);
  } else draw.setMode('polygon');
  return draw;
}

function CanvasForm({
  tools,
  zone,
  select,
}: {
  tools: Tools;
  zone?: Plot;
  select: (code: string) => void;
}) {
  const { board, busy, save, download } = tools;
  const t = useTranslations();
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<GLMap | null>(null);
  const draw = useRef<TerraDraw | null>(null);
  const [satellite, toggle] = useState(false);
  const [error, fail] = useState('');
  const [ready, start] = useState(false);
  const [editing, edit] = useState(!!zone);
  useEffect(() => {
    const abort = new AbortController();
    let m: GLMap;
    start(false);
    fail('');
    toggle(false);
    getStyle(abort.signal)
      .catch(() => plainStyle)
      .then((style) => {
        if (!element.current || abort.signal.aborted) return;
        m = new GLMap({
          container: element.current,
          center: [board.court.lng, board.court.lat],
          zoom: 17.7,
          style,
          maxPitch: 0,
          dragRotate: false,
          attributionControl: { compact: true },
        });
        map.current = m;
        m.on('error', () => fail('tiles'));
        m.once('load', () => {
          try {
            const d = setup(m, board, zone);
            draw.current = d;
            edit(!!zone);
            start(true);
            d.on('finish', (id, context) => {
              if (context.mode !== 'polygon') return;
              queueMicrotask(() => {
                if (abort.signal.aborted) return;
                d.setMode('select');
                d.selectFeature(id);
                edit(true);
                fail('');
              });
            });
          } catch {
            fail('badShape');
          }
        });
      })
      .catch(() => fail('webgl'));
    return () => {
      abort.abort();
      draw.current?.stop();
      draw.current = null;
      m?.remove();
      map.current = null;
    };
  }, [board, zone]);
  return (
    <div className="workspace">
      <section className="mapbox box">
        <div ref={element} className="absolute inset-0" />
        <div className="base-switch">
          {[false, true].map((value) => (
            <button
              key={String(value)}
              disabled={!ready}
              aria-pressed={value === satellite}
              onClick={() => {
                map.current?.setLayoutProperty('esri-layer', 'visibility', value ? 'visible' : 'none');
                toggle(value);
                fail('');
              }}
            >
              {value ? <Satellite size={17} /> : <MapIcon size={17} />}
              {t(value ? 'satellite' : 'scheme')}
            </button>
          ))}
        </div>
        <div className="plusminus">
          <button aria-label={t('zoomIn')} onClick={() => map.current?.zoomIn()}>
            +
          </button>
          <button aria-label={t('zoomOut')} onClick={() => map.current?.zoomOut()}>
            −
          </button>
        </div>
      </section>
      <section className="box review">
        <h2>{t(zone ? 'editZone' : 'newZone')}</h2>
        <ol className="grid list-decimal gap-xs rounded-card bg-bg-canvas py-md pl-8 pr-md text-ink-secondary">
          <li>{t(zone ? 'drawRedrawStep' : 'drawVerticesStep')}</li>
          <li>{t('drawCloseStep')}</li>
          <li>{t('drawSaveStep')}</li>
        </ol>
        {editing && <p className="text-ink-secondary">{t('editHelp')}</p>}
        <button
          className="secondary"
          disabled={!ready}
          onClick={() => {
            draw.current?.clear();
            draw.current?.setMode('polygon');
            edit(false);
            fail('');
          }}
        >
          <RotateCcw size={16} />
          {t('redraw')}
        </button>
        {error && (
          <p role="alert" className="text-status-err-text">
            {t(error)}
          </p>
        )}
        <form
          className="form"
          onSubmit={async (e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const read = (key: string) => String(data.get(key)).trim();
            const geom = draw.current
              ?.getSnapshot()
              .find((f) => f.geometry.type === 'Polygon')?.geometry;
            if (geom?.type !== 'Polygon' || !editing) {
              fail('badShape');
              return;
            }
            const short_code = read('code').toUpperCase();
            if (
              await save({
                kind: 'zone',
                create: !zone,
                zone: {
                  short_code,
                  category: read('category') as Category,
                  name_ru: read('ru'),
                  name_kk: read('kk'),
                  geom,
                },
              })
            )
              select(short_code);
          }}
        >
          <label>
            {t('code')}
            <input
              required
              name="code"
              readOnly={!!zone}
              defaultValue={zone?.short_code}
              className="font-mono uppercase"
              placeholder="ESIL-042"
              pattern="[A-Za-z0-9]{2,16}-[A-Za-z0-9]{1,16}"
            />
          </label>
          <label>
            {t('category')}
            <select name="category" defaultValue={zone?.category}>
              {categories.map((k) => (
                <option key={k} value={k}>
                  {t(k)}
                </option>
              ))}
            </select>
          </label>
          {(['ru', 'kk'] as const).map((k) => (
            <label key={k}>
              {t('name_' + k)}
              <input
                maxLength={140}
                name={k}
                required
                defaultValue={zone?.[k === 'ru' ? 'name_ru' : 'name_kk']}
              />
            </label>
          ))}
          <button className="primary" disabled={busy || !ready || !editing}>
            {t('saveZone')}
          </button>
        </form>
        {zone && (
          <div className="claim">
            <h3 className="flex items-center gap-sm">
              <ScanQrCode size={18} />
              {t('qrSign')}
            </h3>
            <p className="text-caption text-ink-secondary">{t('qrHelp')}</p>
            <div className="two">
              {(['svg', 'pdf'] as const).map((format) => (
                <button
                  key={format}
                  disabled={busy}
                  className="secondary"
                  onClick={() => download(format, zone.short_code)}
                >
                  {format.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export default function Editor(tools: Tools) {
  const t = useTranslations(),
    locale = useLocale();
  const { zones } = tools.board;
  const [code, select] = useState(zones[0]?.short_code ?? '');
  const zone = zones.find((z) => z.short_code === code);
  return (
    <>
      <div className="zone-line">
        <select value={code} aria-label={t('code')} onChange={(e) => select(e.target.value)}>
          <option value="">{t('newZone')}</option>
          {zones.map((z) => (
            <option key={z.short_code} value={z.short_code}>
              {z.short_code} · {zoneTitle(z, locale)}
            </option>
          ))}
        </select>
        <button className="secondary" disabled={!code} onClick={() => select('')}>
          <Plus size={17} />
          {t('newZone')}
        </button>
      </div>
      <CanvasForm key={code} tools={tools} zone={zone} select={select} />
    </>
  );
}
