import { useEffect, useRef, useState } from 'react';
import { Camera, Check, ChevronLeft, CloudOff, Paperclip, Plus, X } from 'lucide-react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { type Draft, deviceId, send, reports } from '@/lib/outbox';
import { type Evidence, blurThreshold, processPhoto } from '@/lib/photo';
import type { ZoneCard, Nearby } from '@/lib/resident';

function PhotoField({
  type,
  value,
  change,
  zone,
}: {
  type: 'defect' | 'overview';
  value?: Evidence;
  change: (v?: Evidence) => void;
  zone: ZoneCard;
}) {
  const t = useTranslations();
  const [busy, wait] = useState(false);
  const [error, fail] = useState(false);
  const [src, preview] = useState('');
  useEffect(() => {
    if (!value) {
      preview('');
      return;
    }
    const url = URL.createObjectURL(value.thumb);
    preview(url);
    return () => URL.revokeObjectURL(url);
  }, [value]);
  return (
    <div className="grid gap-sm">
      <div className="flex items-center gap-sm">
        <label className="upload">
          {src ? (
            <Image
              unoptimized
              width={76}
              height={60}
              className="max-h-20 rounded-badge object-contain"
              src={src}
              alt=""
            />
          ) : (
            <Camera />
          )}
          <span>{t(busy ? 'processing' : type === 'defect' ? 'photo' : 'overview')}</span>
          <input
            className="sr-only"
            type="file"
            disabled={busy}
            accept="image/jpeg,image/webp"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              fail(false);
              wait(true);
              change(undefined);
              try {
                change(await processPhoto(file, zone));
              } catch {
                fail(true);
              } finally {
                wait(false);
              }
            }}
          />
        </label>
        {value && (
          <button className="icon" aria-label={t('removePhoto')} onClick={() => change(undefined)}>
            <X size={18} />
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-status-err-text">
          {t('photoError')}
        </p>
      )}
      {value && value.blur_score < blurThreshold && (
        <p role="status" className="hint">
          {t('blur')}
        </p>
      )}
    </div>
  );
}

export function ReportForm({
  zone,
  draft,
  back,
  finish,
}: {
  zone: ZoneCard;
  draft?: Draft;
  back: () => void;
  finish: () => void;
}) {
  const t = useTranslations();
  const [step, setStep] = useState(1);
  const [nearby, setNearby] = useState<Nearby[]>();
  const [offline, setOffline] = useState(false);
  const [target, attach] = useState(draft?.target ?? null);
  const [defect, setDefect] = useState(draft?.defect);
  const [overview, setOverview] = useState(draft?.overview);
  const [description, describe] = useState(draft?.description ?? '');
  const [busy, wait] = useState(false);
  const [result, done] = useState<number | Draft['state']>();
  const [error, fail] = useState(false);
  const requestId = useRef(draft?.requestId);
  useEffect(() => {
    if (step !== 1) return;
    const abort = new AbortController();
    setNearby(undefined);
    setOffline(false);
    fetch('/api/zones/' + zone.short_code + '?nearby', {
      signal: AbortSignal.any([abort.signal, AbortSignal.timeout(8000)]),
    })
      .then((r) => {
        if (!r.ok) throw new Error();
        return r.json();
      })
      .then((items) => {
        if (!abort.signal.aborted) setNearby(items);
      })
      .catch(() => {
        if (!abort.signal.aborted) {
          setOffline(true);
          setNearby([]);
        }
      });
    return () => abort.abort();
  }, [step, zone.short_code]);

  async function submit(saved: boolean) {
    if (!defect || busy) return;
    wait(true);
    fail(false);
    try {
      requestId.current ??= crypto.randomUUID();
      const record: Draft = {
        requestId: requestId.current,
        device: deviceId(),
        code: zone.short_code,
        target,
        description: description.trim(),
        seen: nearby?.map((i) => i.human_id) ?? [],
        defect,
        overview,
        state: saved ? 'draft' : 'pending',
      };
      await reports.put(record);
      done(saved ? 'draft' : await send(record));
    } catch {
      fail(true);
    } finally {
      wait(false);
    }
  }
  if (result)
    return (
      <div className="grid justify-items-center gap-lg py-lg text-center">
        <div className="round-mark">
          {typeof result === 'number' || result === 'draft' ? <Check /> : <CloudOff />}
        </div>
        <h3 className="text-h1">
          {typeof result === 'number' ? t(target ? 'attached' : 'sent', { number: result }) : t(result)}
        </h3>
        {typeof result !== 'number' && <p className="text-ink-secondary">{t('outboxHint')}</p>}
        <button className="primary w-full" onClick={finish}>
          {t('done')}
        </button>
      </div>
    );

  return (
    <div className="grid gap-lg">
      <div className="flex items-center gap-sm">
        <button
          className="icon rounded-button bg-bg-subtle"
          disabled={busy}
          onClick={() => (step === 1 ? back() : setStep(step - 1))}
          aria-label={t('back')}
        >
          <ChevronLeft />
        </button>
        <div className="flex-1">
          <p className="text-caption text-ink-secondary">
            {t('step', { step })} · <code>{zone.short_code}</code>
          </p>
          <h3 className="text-h2">
            {t(step === 1 ? 'duplicates' : step === 2 ? 'photos' : 'description')}
          </h3>
        </div>
      </div>
      <div className="flex gap-xs">
        {[1, 2, 3].map((n) => (
          <span
            key={n}
            className={'h-1 flex-1 rounded-full ' + (step >= n ? 'bg-brand-primary' : 'bg-bg-subtle')}
          />
        ))}
      </div>
      {step === 1 && (
        <>
          {draft?.state === 'review' && <p className="hint">{t('review')}</p>}
          <p className="text-ink-secondary" role="status">
            {t(
              !nearby
                ? 'checking'
                : offline
                  ? 'offlineCheck'
                  : nearby.length
                    ? 'nearHint'
                    : 'noDuplicates',
            )}
          </p>
          {nearby?.map((n) => (
            <div className="subcard" key={n.human_id}>
              <div className="flex flex-wrap items-center justify-between gap-sm">
                <code>
                  №{n.human_id} · {t('metres', { n: Math.round(n.distance_m) })}
                </code>
                <span>{t(n.status)}</span>
              </div>
              <p className="break-words">{n.description}</p>
              <button
                className="secondary"
                onClick={() => {
                  attach(n.human_id);
                  setStep(2);
                }}
              >
                <Paperclip size={17} />
                {t('attach')}
              </button>
            </div>
          ))}
          <button
            className="primary"
            disabled={!nearby}
            onClick={() => {
              attach(null);
              setStep(2);
            }}
          >
            <Plus size={20} />
            {t('newIssue')}
          </button>
        </>
      )}
      {step === 2 && (
        <>
          {target && (
            <p>
              {t('issue')} <code>№{target}</code>
            </p>
          )}
          <PhotoField type="defect" value={defect} change={setDefect} zone={zone} />
          <PhotoField type="overview" value={overview} change={setOverview} zone={zone} />
          <p className="text-caption text-ink-secondary">{t('privacy')}</p>
          <button className="primary" disabled={!defect} onClick={() => setStep(3)}>
            {t('next')}
          </button>
        </>
      )}
      {step === 3 && (
        <>
          <p>
            {zone.courtyard} · {target ? t('issue') + ' №' + target : t('newIssue')}
          </p>
          <label className="grid gap-sm">
            {t('details')}
            <textarea
              rows={4}
              className="rounded-button border border-border-strong p-md text-[16px]"
              value={description}
              maxLength={500}
              onChange={(e) => describe(e.target.value)}
              disabled={busy}
            />
            <code className="justify-self-end">{description.length} / 500</code>
          </label>
          {error && <p role="alert">{t('storageError')}</p>}
          <button
            disabled={busy || !description.trim()}
            className="primary"
            onClick={() => submit(false)}
          >
            {t(busy ? 'processing' : target ? 'sendPhoto' : 'send')}
          </button>
          <button disabled={busy} className="secondary" onClick={() => submit(true)}>
            {t('saveDraft')}
          </button>
        </>
      )}
    </div>
  );
}
