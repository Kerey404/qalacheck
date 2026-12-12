import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { Map as MapLibreMap, MapMouseEvent, GeoJSONSource } from 'maplibre-gl';
import type { Status, Zone } from '@/lib/model';
import { findPlaces } from './search';

type Pin = { human_id: number; short_code: string | null; status: Status; has_warranty_act: boolean };
type Hover = { left: number; top: number; above: boolean; count: number; pins: Pin[] };

export function MapHover({ map, zones }: { map?: MapLibreMap; zones: Zone[] }) {
  const t = useTranslations();
  const [hover, show] = useState<Hover>();
  const [courtNames, remember] = useState<Record<string, string | null>>({});

  useEffect(() => {
    if (!map) return;
    const instance = map;
    const canvas = instance.getCanvas();
    const desktop = window.matchMedia('(min-width: 768px) and (hover: hover) and (pointer: fine)');
    let current = '';
    let request = 0;
    const clear = () => {
      if (!current) return;
      current = '';
      request++;
      show(undefined);
    };
    function inspect(event: MapMouseEvent) {
      if (!desktop.matches || instance.isMoving()) return clear();
      const [feature] = instance.queryRenderedFeatures(event.point, { layers: ['pins', 'clusters'] });
      if (!feature || feature.geometry.type !== 'Point') return clear();
      const cluster = feature.layer.id === 'clusters';
      const id = Number(cluster ? feature.properties.cluster_id : feature.properties.human_id);
      const key = `${feature.layer.id}:${id}`;
      if (!Number.isInteger(id) || current === key) return;
      current = key;
      const revision = ++request;
      const { x, y } = event.point;
      const above = y > canvas.clientHeight / 2;
      const position = {
        left: Math.max(8, Math.min(x + 16, canvas.clientWidth - 248)),
        top: y + (above ? -16 : 16),
        above,
      };
      if (!cluster) {
        show({ ...position, count: 1, pins: [feature.properties as Pin] });
        return;
      }
      const count = Number(feature.properties.point_count);
      show({ ...position, count, pins: [] });
      instance
        .getSource<GeoJSONSource>('issues')
        ?.getClusterLeaves(id, Math.min(count, 500), 0)
        .then((leaves) => {
          if (revision === request)
            show({ ...position, count, pins: leaves.map((leaf) => leaf.properties as Pin) });
        })
        .catch(() => {
          // Keep the cluster count visible while its source is being replaced.
        });
    }
    instance.on('mousemove', inspect);
    instance.on('movestart', clear);
    instance.on('resize', clear);
    instance.on('click', clear);
    function onSource(event: { sourceId?: string }) {
      if (event.sourceId === 'issues') clear();
    }
    instance.on('sourcedata', onSource);
    canvas.addEventListener('mouseleave', clear);
    desktop.addEventListener('change', clear);
    return () => {
      clear();
      instance.off('mousemove', inspect);
      instance.off('movestart', clear);
      instance.off('resize', clear);
      instance.off('click', clear);
      instance.off('sourcedata', onSource);
      canvas.removeEventListener('mouseleave', clear);
      desktop.removeEventListener('change', clear);
    };
  }, [map]);

  useEffect(() => {
    if (!hover) return;
    const codes = [...new Set(hover.pins.flatMap((pin) => pin.short_code ?? []))].slice(0, 3);
    const missing = codes.filter(
      (code) => !Object.hasOwn(courtNames, code) && !zones.some((zone) => zone.short_code === code),
    );
    if (!missing.length) return;
    const controller = new AbortController();
    void Promise.all(
      missing.map(async (code) => {
        const matches = await findPlaces(code, controller.signal).catch(() => []);
        return [code, matches.find((place) => place.short_code === code)?.courtyard ?? null] as const;
      }),
    ).then((entries) => {
      if (!controller.signal.aborted) {
        remember((names) => ({ ...names, ...Object.fromEntries(entries) }));
      }
    });
    return () => controller.abort();
  }, [hover, zones, courtNames]);

  if (!hover) return null;
  const { count, pins } = hover;
  const names = [
    ...new Set(
      pins.flatMap((pin) => {
        const code = pin.short_code;
        const name =
          code &&
          (zones.find((zone) => zone.short_code === code)?.courtyard ?? courtNames[code] ?? code);
        return name ? [name] : [];
      }),
    ),
  ];
  const statuses = [...new Set(pins.map((pin) => pin.status))];
  const acts = pins.filter((pin) => pin.has_warranty_act).length;
  return (
    <div
      aria-hidden="true"
      className={
        'panel pointer-events-none absolute z-[2] hidden w-60 break-words p-md md:block ' +
        (hover.above ? '-translate-y-full' : '')
      }
      style={{ left: hover.left, top: hover.top }}
    >
      <strong className="block text-brand-primary">
        {count > 1 ? t('clusterTitle', { count }) : (names[0] ?? t('issue'))}
      </strong>
      {count > 1 && names.length > 0 && (
        <p className="mt-xs text-ink-secondary">
          {names.slice(0, 3).join(' · ')}
          {names.length > 3 && ' ' + t('clusterMore', { count: names.length - 3 })}
        </p>
      )}
      {!!statuses.length && (
        <p className="mt-xs text-ink-secondary">{statuses.map((status) => t(status)).join(' · ')}</p>
      )}
      {!!pins.length && (
        <p className="text-ink-secondary">
          {t(acts === 0 ? 'missing' : acts === pins.length ? 'act' : 'clusterSomeActs')}
        </p>
      )}
      <p className="mt-sm border-t border-border-default pt-xs text-caption text-ink-secondary">
        {t('mapClickToOpen')}
      </p>
    </div>
  );
}
