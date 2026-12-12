import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  MapPin,
  ShieldCheck,
  ShieldQuestion,
} from 'lucide-react';
import { fills } from '@/lib/layers';
import type { Draft } from '@/lib/outbox';
import { warranty, type ZoneCard } from '@/lib/resident';
import { Sheet } from './details';
import { Timeline } from './timeline';
import { ReportForm } from './report';

function Guarantee({ zone }: { zone: ZoneCard }) {
  const t = useTranslations();
  const [copied, copy] = useState(false);
  const [manual, show] = useState(false);
  const info = warranty(zone.contract);
  const request = t('request', { address: zone.address, code: zone.short_code });
  return (
    <div className="subcard">
      <div className="flex items-center gap-sm">
        {info ? <ShieldCheck size={20} /> : <ShieldQuestion size={20} />}
        <strong>{info ? t('warranty') : t('unknown')}</strong>
      </div>
      {info ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-sm">
            <span className={'badge ' + info.status}>{t('warranty_' + info.status)}</span>
            {info.remaining > 0 && <code>{t('remaining', { days: info.remaining })}</code>}
          </div>
          {info.status !== 'expired' && (
            <p className="text-ink-secondary">
              {t(info.status === 'active' ? 'warrantyActiveHint' : 'warrantyEndingHint')}
            </p>
          )}
          <div
            role="progressbar"
            aria-label={t('warranty')}
            aria-valuenow={Math.round(info.percent)}
            className="h-2 overflow-hidden rounded-full bg-bg-subtle"
          >
            <div
              className={
                'h-full rounded-full ' +
                (info.remaining < 60 ? 'bg-status-warn-text' : 'bg-status-ok-text')
              }
              style={{ width: info.percent + '%' }}
            />
          </div>
          <div className="flex flex-wrap justify-between gap-xs text-ink-secondary">
            <code>{zone.contract?.acceptance_date}</code>
            <code>{info.end}</code>
          </div>
        </>
      ) : !zone.contract?.acceptance_date ? (
        <>
          <p className="text-ink-secondary">{t('warrantyUnknownHint')}</p>
          <p className="text-ink-secondary">{t('askAct')}</p>
          <button
            className="secondary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(request);
                copy(true);
              } catch {
                show(true);
              }
            }}
          >
            {copied ? <Check size={18} /> : <Copy size={18} />}
            {t(copied ? 'copied' : 'copyAct')}
          </button>
          {manual && (
            <textarea
              className="rounded-button border border-border-strong p-sm"
              readOnly
              rows={4}
              value={request}
              onFocus={(e) => e.target.select()}
            />
          )}
        </>
      ) : (
        <p className="text-ink-secondary">{t('warrantyMissingTermHint')}</p>
      )}
    </div>
  );
}

export function ZoneSheet({
  code,
  initial,
  preferred,
  startReport,
  historyIssue,
  draft,
  close,
  refresh,
}: {
  code: string;
  initial?: ZoneCard;
  preferred?: number;
  startReport?: boolean;
  historyIssue?: number;
  draft?: Draft;
  close: () => void;
  refresh: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [zone, setZone] = useState(initial);
  const [level, expand] = useState(1);
  const [screen, show] = useState<'card' | 'report' | 'timeline'>(
    draft || startReport ? 'report' : historyIssue ? 'timeline' : 'card',
  );
  const [ticketId, view] = useState(historyIssue);
  const [version, reload] = useState(0);
  const [failure, fail] = useState<'wrongCode' | 'failed'>();
  const start = useRef(0);
  useEffect(() => {
    const abort = new AbortController();
    fail(undefined);
    fetch('/api/zones/' + encodeURIComponent(code), { signal: abort.signal, cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) {
          fail(r.status === 404 ? 'wrongCode' : 'failed');
          return;
        }
        const card = await r.json();
        if (!abort.signal.aborted) setZone(card);
      })
      .catch(() => {
        if (!abort.signal.aborted && !initial) fail('failed');
      });
    return () => abort.abort();
  }, [code, initial, version]);

  if (!zone)
    return (
      <Sheet title={code} close={close}>
        <p role="status">{t(failure ?? 'loading')}</p>
        {failure === 'failed' && (
          <button className="secondary" onClick={() => reload((n) => n + 1)}>
            {t('retry')}
          </button>
        )}
      </Sheet>
    );
  const ordered = [...zone.issues].sort(
    (a, b) => Number(b.human_id === preferred) - Number(a.human_id === preferred),
  );
  const ticket = zone.issues.find((item) => item.human_id === ticketId);
  const back = () => show('card');
  return (
    <Sheet
      title={screen === 'report' ? t('report') : screen === 'timeline' ? t('history') : zone.courtyard}
      close={close}
    >
      {screen === 'timeline' ? (
        ticket ? (
          <Timeline ticket={ticket} demo={!!zone.demo} back={back} />
        ) : (
          <div className="grid gap-md">
            <p role="status" className="text-ink-secondary">
              {t('historyUnavailable')}
            </p>
            <button className="secondary" onClick={back}>
              {t('back')}
            </button>
          </div>
        )
      ) : screen === 'report' ? (
        <ReportForm
          zone={zone}
          draft={draft}
          back={back}
          finish={() => {
            refresh();
            close();
          }}
        />
      ) : (
        <div className="zone-card">
          <div className="flex items-center justify-between gap-sm">
            <div
              className="min-w-0 touch-none"
              onPointerDown={(e) => {
                start.current = e.clientY;
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerUp={(e) => {
                const delta = start.current - e.clientY;
                if (Math.abs(delta) > 24) expand(Math.max(0, Math.min(2, level + Math.sign(delta))));
              }}
            >
              <code className="rounded-badge bg-bg-subtle px-sm py-xs">{code}</code>
              <p className="mt-sm flex items-center gap-xs text-ink-secondary">
                <MapPin size={15} />
                {zone.address}
              </p>
            </div>
            <div className="flex md:hidden">
              <button
                className="icon"
                aria-label={t('collapse')}
                onClick={() => expand(level - 1)}
                disabled={level === 0}
              >
                <ChevronDown />
              </button>
              <button
                className="icon"
                aria-label={t('expand')}
                onClick={() => expand(level + 1)}
                disabled={level === 2}
              >
                <ChevronUp />
              </button>
            </div>
          </div>
          <h3 className="text-h2">{locale === 'kk' ? zone.name_kk : zone.name_ru}</h3>
          {level > 0 && (
            <>
              <Guarantee zone={zone} />
              {level === 2 && zone.contract && (
                <div className="grid gap-xs text-ink-secondary">
                  <p>
                    {t('contractor')} · {zone.contract.contractor_name}
                  </p>
                  <code>{zone.contract.contract_number}</code>
                </div>
              )}
              <h3 className="flex items-center gap-sm text-h2">
                {t('issues')} <code>{ordered.length}</code>
              </h3>
              {!ordered.length && <p>{t('empty')}</p>}
              {ordered.map((i) => (
                <button
                  key={i.human_id}
                  className="ticket"
                  onClick={() => {
                    view(i.human_id);
                    show('timeline');
                  }}
                >
                  <span className="flex flex-wrap items-center gap-sm">
                    <code>№{i.human_id}</code>
                    <span className="dot" style={{ backgroundColor: fills[i.status] }} />
                    {t('defect')} · {t(i.status)}
                  </span>
                  {level === 2 && (
                    <span className="break-words text-ink-secondary">{i.description}</span>
                  )}
                  <span className="flex items-center justify-between text-body-medium text-brand-primary">
                    {t('history')}
                    <ChevronRight size={17} />
                  </span>
                </button>
              ))}
            </>
          )}
          <div className="report-action">
            <button className="primary w-full" onClick={() => show('report')}>
              <Camera size={21} />
              {t('report')}
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
