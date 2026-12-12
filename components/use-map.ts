import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Map, GeoJSONSource } from 'maplibre-gl';
import { useLocale, useTranslations } from 'next-intl';
import { home, type Category, type ViewportData, type Place } from '@/lib/model';
import { addLayers, getStyle, plainStyle, updateLayers } from '@/lib/layers';

export type Selection = { code: string | null; issue?: number; report?: boolean };
const initial: ViewportData = { issues: [], zones: [] };

export function useMap(category: Category | null, code?: string, place?: Place) {
  const container = useRef<HTMLDivElement>(null);
  const target = useRef<[number, number] | null>(place ? [place.lng, place.lat] : null);
  const t = useTranslations();
  const locale = useLocale();
  const [map, setMap] = useState<Map>();
  const [data, setData] = useState(initial);
  const [selection, select] = useState<Selection | undefined>(code ? { code } : undefined);
  const [problem, setProblem] = useState<'webgl' | 'tiles'>();
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [attempt, retry] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    let instance: Map | undefined;
    async function init() {
      const [gl, style] = await Promise.all([
        import('maplibre-gl'),
        getStyle(AbortSignal.any([abort.signal, AbortSignal.timeout(8000)])).catch(() => {
          if (!abort.signal.aborted) setProblem('tiles');
          return plainStyle;
        }),
      ]);
      if (!container.current || abort.signal.aborted) return;
      const m = new gl.Map({
        container: container.current,
        style,
        center: home,
        zoom: 16.6,
        minZoom: 12,
        maxBounds: [
          [70.7, 50.7],
          [72.1, 51.6],
        ],
        maxZoom: 20,
        maxPitch: 0,
        dragRotate: false,
        touchPitch: false,
        renderWorldCopies: false,
        attributionControl: { compact: true },
      });
      instance = m;
      m.touchZoomRotate.disableRotation();
      m.on('error', (e) => {
        if (!abort.signal.aborted && ('sourceId' in e || !m.isStyleLoaded())) setProblem('tiles');
      });
      m.once('style.load', () => {
        if (abort.signal.aborted) return;
        addLayers(m);
        if (target.current) m.jumpTo({ center: target.current, zoom: 17 });
        setMap(m);
        const interactive = ['pins', 'clusters', 'zone-fill', 'zone-name'];
        m.on('mousemove', (e) => {
          m.getCanvas().style.cursor = m.queryRenderedFeatures(e.point, { layers: interactive }).length
            ? 'pointer'
            : '';
        });
        m.on('click', async (e) => {
          const features = m.queryRenderedFeatures(e.point, { layers: interactive });
          const cluster = features.find((f) => f.layer.id === 'clusters');
          if (cluster && cluster.geometry.type === 'Point') {
            const [lng, lat] = cluster.geometry.coordinates;
            const source = m.getSource<GeoJSONSource>('issues')!;
            const zoom = await source
              .getClusterExpansionZoom(cluster.properties.cluster_id)
              .catch(() => 17);
            if (!abort.signal.aborted) m.easeTo({ center: [lng, lat], zoom });
            return;
          }
          const feature = features.find((f) => f.layer.id === 'pins') ?? features[0];
          const p = feature?.properties;
          select(p ? { code: p.short_code ?? null, issue: p.human_id } : undefined);
        });
      });
    }
    init().catch(() => {
      if (!abort.signal.aborted) {
        setProblem('webgl');
        setLoading(false);
      }
    });
    return () => {
      abort.abort();
      instance?.remove();
    };
  }, []);

  useEffect(() => {
    if (!map) return;
    map.getCanvas().setAttribute('aria-label', t('map'));
    const summary = map.getContainer().querySelector('summary.maplibregl-ctrl-attrib-button');
    summary?.setAttribute('title', t('attribution'));
    summary?.setAttribute('aria-label', t('attribution'));
    if (
      !process.env.NEXT_PUBLIC_MAP_STYLE_URL ||
      process.env.NEXT_PUBLIC_MAP_STYLE_URL === 'https://tiles.openfreemap.org/styles/positron'
    ) {
      for (const id of ['highway-name-path', 'highway-name-minor', 'highway-name-major']) {
        if (map.getLayer(id))
          map.setLayoutProperty(id, 'text-field', [
            'coalesce',
            ['get', 'name:' + locale],
            ['get', 'name'],
            ['get', 'name:latin'],
            '',
          ]);
      }
    }
  }, [map, locale, t]);

  useEffect(() => {
    if (!map) return;
    let timer: ReturnType<typeof setTimeout>;
    let request: AbortController | undefined;
    function cancel() {
      clearTimeout(timer);
      request?.abort();
    }
    function schedule() {
      cancel();
      timer = setTimeout(async () => {
        const rect = map!.getBounds();
        const center = map!.getCenter();
        const bounds = [
          Math.max(70.7, rect.getWest(), center.lng - 0.424),
          Math.max(50.7, rect.getSouth(), center.lat - 0.274),
          Math.min(72.1, rect.getEast(), center.lng + 0.424),
          Math.min(51.6, rect.getNorth(), center.lat + 0.274),
        ]
          .map((n) => n.toFixed(7))
          .join(',');
        request = new AbortController();
        const { signal } = request;
        setLoading(true);
        try {
          const response = await fetch('/api/map/viewport?bbox=' + bounds, { signal });
          if (!response.ok) throw new Error();
          const result: ViewportData = await response.json();
          if (!signal.aborted) {
            setData(result);
            setFailed(false);
          }
        } catch {
          if (!signal.aborted) {
            setFailed(true);
            setData(initial);
          }
        } finally {
          if (!signal.aborted) setLoading(false);
        }
      }, 200);
    }
    map.on('movestart', cancel);
    map.on('moveend', schedule);
    window.addEventListener('qalacheck:sent', schedule);
    window.addEventListener('online', schedule);
    schedule();
    return () => {
      cancel();
      map.off('movestart', cancel);
      map.off('moveend', schedule);
      window.removeEventListener('qalacheck:sent', schedule);
      window.removeEventListener('online', schedule);
    };
  }, [map, attempt]);

  // Filter before clustering so hidden issues never contribute to a count.
  const visible = useMemo(
    () =>
      category
        ? {
            zones: data.zones.filter((z) => z.category === category),
            issues: data.issues.filter((i) => i.category === category),
          }
        : data,
    [data, category],
  );
  useEffect(() => {
    if (map) updateLayers(map, visible);
  }, [map, visible]);

  const move = useCallback(
    (lng: number, lat: number) => {
      target.current = [lng, lat];
      map?.easeTo({ center: [lng, lat], zoom: 17, duration: 650 });
    },
    [map],
  );
  return {
    container,
    map,
    visible,
    selection,
    select,
    move,
    problem,
    failed,
    loading,
    retry: () => retry((n) => n + 1),
  };
}
