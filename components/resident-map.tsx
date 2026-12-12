'use client';

import { useCallback, useState, useEffect } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Language } from './language';
import { useTranslations } from 'next-intl';
import {
  ChevronRight,
  CircleHelp,
  Footprints,
  LayoutGrid,
  List,
  LocateFixed,
  MapPin,
  Minus,
  Plus,
  ScanQrCode,
  Trees,
  X,
} from 'lucide-react';
import { categories, home, type Category, type Place } from '@/lib/model';
import { fills } from '@/lib/layers';
import { PlaceSearch } from '@/components/search';
import { Legend, Sheet, ZoneDetails } from '@/components/details';
import { Scanner } from '@/components/scanner';
import { useMap } from '@/components/use-map';
import { ZoneSheet } from './zone-card';
import { Outbox } from './outbox';
import { Verification } from './verification';
import type { Draft } from '@/lib/outbox';
import type { ZoneCard } from '@/lib/resident';

function Playground() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="19"
      height="19"
      stroke="currentColor"
      fill="none"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M2 21 6 4h12l4 17M4 4h16M9 4v11m6-11v11m-7 0h8v2H8z" />
    </svg>
  );
}
const icons = { all: LayoutGrid, playground: Playground, path: Footprints, landscaping: Trees };

export default function ResidentMap({ code, initial }: { code?: string; initial?: ZoneCard }) {
  const t = useTranslations();
  const router = useRouter();
  const [draft, resume] = useState<Draft>();
  const [category, filter] = useState<Category | null>(null);
  const [panel, show] = useState<'scan' | 'legend' | 'list'>();
  const [geoError, warn] = useState(false);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    function update() {
      setOffline(!navigator.onLine);
    }
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  const { map, container, visible, selection, select, move, loading, problem, failed, retry } = useMap(
    category,
    code,
    initial,
  );
  const { zones, issues } = visible;
  const selectedZone = zones.find((z) => z.short_code === selection?.code);
  const selectedIssues = issues.filter((i) =>
    selection?.issue ? i.human_id === selection.issue : i.short_code === selection?.code,
  );
  const choose = useCallback(
    (place: Place) => {
      show(undefined);
      filter(null);
      select(undefined);
      warn(false);
      move(place.lng, place.lat);
    },
    [move, select],
  );

  function locate() {
    warn(false);
    if (!navigator.geolocation) return warn(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        move(coords.longitude, coords.latitude);
      },
      () => warn(true),
      { timeout: 8000 },
    );
  }

  const message = geoError ? 'locationError' : failed ? 'failed' : problem;
  return (
    <main>
      <Verification />
      <header>
        <div className="flex items-center gap-sm">
          <Image src="/qala.svg" width={38} height={38} alt="" unoptimized priority />
          <h1 className="text-h1 text-brand-primary">QalaCheck</h1>
        </div>
        <PlaceSearch choose={choose} />
        <div className="flex items-center gap-md sm:gap-xl">
          <button
            className="city"
            aria-label={t('home')}
            onClick={() => {
              warn(false);
              move(...home);
            }}
          >
            <MapPin size={17} />
            {t('city')}
          </button>
          <Language />
        </div>
      </header>
      <section className="map-area" aria-label={t('map')}>
        <div ref={container} className="absolute inset-0" />
        <Outbox
          resume={(item) => {
            resume(item);
            select({ code: item.code });
          }}
        />
        <div className="filters">
          {(['all', ...categories] as const).map((key) => {
            const Icon = icons[key];
            const active = (category ?? 'all') === key;
            return (
              <button
                className="chip"
                key={key}
                aria-pressed={active}
                onClick={() => filter(active || key === 'all' ? null : key)}
              >
                <Icon size={18} />
                {t(key)}
              </button>
            );
          })}
        </div>
        {offline ? (
          <p role="status" className="notice panel">
            {t('offlineMode')}
          </p>
        ) : message ? (
          <div className="notice panel" role="alert">
            {t(message)}
            {geoError ? (
              <button aria-label={t('close')} className="icon" onClick={() => warn(false)}>
                <X size={18} />
              </button>
            ) : (
              <button
                className="px-sm font-semibold underline"
                onClick={() => (failed ? retry() : location.reload())}
              >
                {t('retry')}
              </button>
            )}
          </div>
        ) : (
          (loading || (!issues.length && category)) && (
            <p className="notice panel" role="status">
              {t(loading ? 'loading' : 'empty')}
            </p>
          )
        )}
        <aside className="key panel">
          <h2 className="mb-lg text-h2">{t('legend')}</h2>
          <Legend />
          <button className="view-list" onClick={() => show('list')}>
            <List size={18} />
            {t('list')}
            <code className="ml-auto">{issues.length}</code>
            <ChevronRight size={16} />
          </button>
        </aside>
        <div className="controls">
          <div className="panel grid divide-y divide-border-default">
            <button className="icon" aria-label={t('zoomIn')} onClick={() => map?.zoomIn()}>
              <Plus />
            </button>
            <button className="icon" aria-label={t('zoomOut')} onClick={() => map?.zoomOut()}>
              <Minus />
            </button>
          </div>
          <button className="icon panel" aria-label={t('locate')} onClick={locate}>
            <LocateFixed size={22} />
          </button>
        </div>
        <div className="actions">
          <button
            className="icon panel md:hidden"
            aria-label={t('legend')}
            onClick={() => show('legend')}
          >
            <CircleHelp />
          </button>
          <button className="primary" onClick={() => show('scan')}>
            <ScanQrCode size={24} />
            {t('scan')}
          </button>
          <button className="icon panel md:hidden" aria-label={t('list')} onClick={() => show('list')}>
            <List />
          </button>
        </div>
      </section>
      {panel && (
        <Sheet title={t(panel)} close={() => show(undefined)}>
          {panel === 'scan' ? (
            <Scanner
              choose={(key) => {
                show(undefined);
                router.push('/z/' + encodeURIComponent(key));
              }}
            />
          ) : panel === 'legend' ? (
            <Legend />
          ) : issues.length ? (
            issues.map((i) => (
              <button
                className="row"
                key={i.human_id}
                onClick={() => {
                  show(undefined);
                  select({ code: i.short_code, issue: i.human_id });
                  move(i.lng, i.lat);
                }}
              >
                <span className="dot" style={{ backgroundColor: fills[i.status] }} />
                <span className="flex-1">
                  {zones.find((z) => z.short_code === i.short_code)?.courtyard ?? i.short_code}
                  <span className="block text-caption text-ink-secondary">{t(i.status)}</span>
                </span>
                <code>№{i.human_id}</code>
                <ChevronRight size={18} />
              </button>
            ))
          ) : (
            <p>{t('empty')}</p>
          )}
        </Sheet>
      )}
      {selection?.code ? (
        <ZoneSheet
          key={selection.code}
          code={selection.code}
          draft={draft}
          preferred={selection.issue}
          initial={selection.code === initial?.short_code ? initial : undefined}
          refresh={retry}
          close={() => {
            select(undefined);
            resume(undefined);
            if (code) window.history.replaceState(null, '', '/');
          }}
        />
      ) : (
        selection && (
          <Sheet
            title={selectedZone?.courtyard ?? selection.code ?? t('issue')}
            close={() => select(undefined)}
          >
            <ZoneDetails zone={selectedZone} issues={selectedIssues} />
          </Sheet>
        )
      )}
    </main>
  );
}
