'use client';

import { useCallback, useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Language } from './language';
import { useTranslations } from 'next-intl';
import {
  ChevronRight,
  Camera,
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
import { MapHover } from '@/components/map-hover';
import { DemoNavigation } from '@/components/demo-navigation';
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
const onboardingKey = 'qalacheck.onboarding.dismissed';
const exampleCodes = ['ESIL-042', 'SARY-076'] as const;

export default function ResidentMap({
  code,
  initial,
  historyIssue,
  localDemo = false,
}: {
  code?: string;
  initial?: ZoneCard;
  historyIssue?: number;
  localDemo?: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  const atHome = usePathname() === '/';
  const [draft, resume] = useState<Draft>();
  const [category, filter] = useState<Category | null>(null);
  const [panel, show] = useState<'scan' | 'legend' | 'list' | 'chooseReportZone'>();
  const [guide, showGuide] = useState(false);
  const help = useRef<HTMLButtonElement>(null);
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
  useEffect(() => {
    if (!atHome) return;
    try {
      showGuide(localStorage.getItem(onboardingKey) !== 'true');
    } catch {
      showGuide(true);
    }
  }, [atHome]);
  function dismissGuide(restoreFocus = true) {
    showGuide(false);
    try {
      localStorage.setItem(onboardingKey, 'true');
    } catch {
      // The guide still closes for this visit when storage is unavailable.
    }
    if (restoreFocus) help.current?.focus();
  }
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
  function reportIn(shortCode: string) {
    show(undefined);
    resume(undefined);
    filter(null);
    select({ code: shortCode, report: true });
  }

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
        <div className="flex items-center gap-xs lg:gap-md">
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
          {atHome && localDemo && <DemoNavigation to="hoa" />}
          {atHome && (
            <button
              ref={help}
              className="icon rounded-button"
              aria-label={t('onboardingTitle')}
              aria-expanded={guide}
              aria-controls={guide ? 'map-onboarding' : undefined}
              onClick={() => (guide ? dismissGuide() : showGuide(true))}
            >
              <CircleHelp size={21} aria-hidden />
            </button>
          )}
          <Language />
        </div>
      </header>
      <section className="map-area" aria-label={t('map')}>
        <div ref={container} className="absolute inset-0" />
        <MapHover map={map} zones={zones} />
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
        {atHome && guide && (
          <section
            id="map-onboarding"
            aria-labelledby="map-onboarding-title"
            className="onboarding panel"
            onKeyDown={(e) => {
              if (e.key === 'Escape') dismissGuide();
            }}
          >
            <div className="flex items-center justify-between gap-xs">
              <h2 id="map-onboarding-title" className="text-h2 text-brand-primary">
                {t('onboardingTitle')}
              </h2>
              <button
                className="icon rounded-button"
                aria-label={t('closeOnboarding')}
                onClick={() => dismissGuide()}
              >
                <X size={18} aria-hidden />
              </button>
            </div>
            <ol className="grid list-decimal gap-xs pl-lg text-ink-secondary">
              <li>{t('onboardingChoose')}</li>
              <li>{t('onboardingPhoto')}</li>
              <li>{t('onboardingClaim')}</li>
            </ol>
            <div className="mt-md flex flex-wrap gap-xs">
              {exampleCodes.map((key, index) => (
                <Link
                  key={key}
                  href={'/z/' + key}
                  className="secondary min-h-11"
                  onClick={() => dismissGuide(false)}
                >
                  {t(index === 0 ? 'onboardingArman' : 'onboardingNoAct')}
                </Link>
              ))}
            </div>
          </section>
        )}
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
          <button
            className="icon panel md:hidden"
            aria-label={t('legend')}
            onClick={() => show('legend')}
          >
            <CircleHelp />
          </button>
          <button className="icon panel md:hidden" aria-label={t('list')} onClick={() => show('list')}>
            <List />
          </button>
        </div>
        <div className="actions">
          <button
            className="primary"
            onClick={() => {
              if (guide) dismissGuide(false);
              show('chooseReportZone');
            }}
          >
            <Camera size={20} aria-hidden />
            {t('report')}
          </button>
          <button className="secondary" onClick={() => show('scan')}>
            <ScanQrCode size={20} aria-hidden />
            {t('scan')}
          </button>
        </div>
      </section>
      {panel && (
        <Sheet title={t(panel)} close={() => show(undefined)}>
          {panel === 'scan' ? (
            <Scanner
              localDemo={localDemo}
              choose={(key) => {
                show(undefined);
                router.push('/z/' + encodeURIComponent(key));
              }}
            />
          ) : panel === 'chooseReportZone' ? (
            <div className="grid gap-md">
              <p className="text-ink-secondary">{t('chooseReportHint')}</p>
              <PlaceSearch inline choose={(place) => reportIn(place.short_code)} />
              {!!zones.length && (
                <div className="grid gap-xs">
                  <h3 className="text-h2">{t('courtsInView')}</h3>
                  {zones.map((zone) => (
                    <button
                      key={zone.short_code}
                      className="row"
                      onClick={() => reportIn(zone.short_code)}
                    >
                      <MapPin size={18} aria-hidden />
                      <span className="min-w-0 flex-1">
                        <strong>{zone.courtyard}</strong>
                        <span className="block text-caption text-ink-secondary">{zone.address}</span>
                      </span>
                      <code>{zone.short_code}</code>
                    </button>
                  ))}
                </div>
              )}
            </div>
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
          key={selection.code + (selection.report ? ':report' : '')}
          code={selection.code}
          draft={draft}
          preferred={selection.issue}
          startReport={selection.report}
          historyIssue={selection.code === code ? historyIssue : undefined}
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
