import { useEffect, useRef, useState } from 'react';
import { Camera, Check, ChevronLeft, CloudOff, Copy, Paperclip, Plus, X } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { type Draft, deviceId, send, reports } from '@/lib/outbox';
import { type Evidence, blurThreshold, processPhoto } from '@/lib/photo';
import type { ZoneCard, Nearby } from '@/lib/resident';

function PhotoField({
  type,
  value,
  change,
  zone,
  input,
}: {
  type: 'defect' | 'overview';
  value?: Evidence;
  change: (v?: Evidence) => void;
  zone: ZoneCard;
  input: React.RefObject<HTMLInputElement | null>;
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
            ref={input}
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
  const [copied, markCopied] = useState(false);
  const [manualLink, showLink] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const linkInput = useRef<HTMLInputElement>(null);
  const defectInput = useRef<HTMLInputElement>(null);
  const overviewInput = useRef<HTMLInputElement>(null);
  const requestId = useRef(draft?.requestId);
  const blurry =
    defect && defect.blur_score < blurThreshold
      ? defectInput
      : overview && overview.blur_score < blurThreshold
        ? overviewInput
        : undefined;
  useEffect(() => {
    heading.current?.focus();
  }, [step, result]);
  useEffect(() => {
    if (manualLink) linkInput.current?.focus();
  }, [manualLink]);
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
  if (result) {
    const historyPath =
      typeof result === 'number'
        ? '/z/' + encodeURIComponent(zone.short_code) + '?issue=' + result
        : undefined;
    return (
      <div className="grid justify-items-center gap-lg py-lg text-center">
        <div className="round-mark">
          {typeof result === 'number' || result === 'draft' ? <Check /> : <CloudOff />}
        </div>
        <h3 ref={heading} tabIndex={-1} className="text-h1">
          {typeof result === 'number' ? t(target ? 'attached' : 'sent', { number: result }) : t(result)}
        </h3>
        {historyPath ? (
          <>
            <p className="text-ink-secondary">{t('reportNextStep')}</p>
            <Link className="primary w-full" href={historyPath}>
              {t('openIssueHistory')}
            </Link>
            <button
              className="secondary w-full"
              onClick={async () => {
                const url = new URL(historyPath, window.location.origin).href;
                try {
                  await navigator.clipboard.writeText(url);
                  markCopied(true);
                } catch {
                  showLink(url);
                }
              }}
            >
              {copied ? <Check size={18} aria-hidden /> : <Copy size={18} aria-hidden />}
              <span aria-live="polite">{t(copied ? 'issueLinkCopied' : 'copyIssueLink')}</span>
            </button>
            {manualLink && (
              <label className="grid w-full gap-xs text-left">
                {t('issueLink')}
                <input
                  ref={linkInput}
                  className="w-full rounded-button border border-border-strong p-sm"
                  readOnly
                  value={manualLink}
                  onFocus={(event) => event.currentTarget.select()}
                />
              </label>
            )}
            <button className="w-full text-body-medium text-brand-primary" onClick={finish}>
              {t('done')}
            </button>
          </>
        ) : (
          <>
            <p className="text-ink-secondary">{t('outboxHint')}</p>
            <button className="primary w-full" onClick={finish}>
              {t('done')}
            </button>
          </>
        )}
      </div>
    );
  }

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
          <p className="text-caption text-ink-secondary" aria-live="polite">
            {t('step', { step })} · <code>{zone.short_code}</code>
          </p>
          <h3 ref={heading} tabIndex={-1} className="text-h2">
            {t(step === 1 ? 'reportStepCheck' : step === 2 ? 'reportStepPhoto' : 'reportStepSend')}
          </h3>
        </div>
      </div>
      <div className="flex gap-xs" aria-hidden="true">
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
          <PhotoField type="defect" value={defect} change={setDefect} zone={zone} input={defectInput} />
          <PhotoField
            type="overview"
            value={overview}
            change={setOverview}
            zone={zone}
            input={overviewInput}
          />
          {blurry && (
            <div className="hint grid gap-xs">
              <p role="status">{t('blur')}</p>
              <button className="secondary justify-self-start" onClick={() => blurry.current?.click()}>
                {t('retakePhoto')}
              </button>
            </div>
          )}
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
          {blurry && (
            <div className="hint grid gap-xs">
              <p>{t('blur')}</p>
              <button
                className="secondary justify-self-start"
                disabled={busy}
                onClick={() => setStep(2)}
              >
                {t('retakePhoto')}
              </button>
            </div>
          )}
          {error && <p role="alert">{t('storageError')}</p>}
          <button
            disabled={busy || !description.trim()}
            className="primary"
            onClick={() => submit(false)}
          >
            {t(busy ? 'processing' : blurry ? 'sendAnyway' : target ? 'sendPhoto' : 'send')}
          </button>
          <button disabled={busy} className="secondary" onClick={() => submit(true)}>
            {t('saveDraft')}
          </button>
        </>
      )}
    </div>
  );
}
