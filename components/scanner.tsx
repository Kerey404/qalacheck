import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Camera, Flashlight } from 'lucide-react';
import type QrScanner from 'qr-scanner';

export function Scanner({ choose, localDemo }: { choose: (code: string) => void; localDemo: boolean }) {
  const t = useTranslations();
  const hintId = useId();
  const select = useRef(choose);
  useEffect(() => {
    select.current = choose;
  }, [choose]);
  const video = useRef<HTMLVideoElement>(null);
  const reader = useRef<QrScanner>(null);
  const [flash, setFlash] = useState<boolean>();
  const [unavailable, disable] = useState(false);
  const [camera, enableCamera] = useState(!localDemo);
  const [code, setCode] = useState('');
  const [error, setError] = useState<'wrongCode' | 'failed'>();
  const last = useRef('');
  const lookup = useCallback((raw: string) => {
    // Treat scanned URLs only as short codes, never as navigation targets.
    const key = raw
      .trim()
      .match(/^(?:(?:https?:\/\/[^/]+)?\/z\/)?([a-z0-9]+-[a-z0-9]+)\/?(?:[?#].*)?$/i)?.[1]
      .toUpperCase();
    if (!key || key.length > 100) {
      setError('wrongCode');
      return;
    }
    select.current(key);
  }, []);

  useEffect(() => {
    if (!camera) return;
    let disposed = false;
    async function start() {
      const { default: Reader } = await import('qr-scanner');
      if (!video.current || disposed) return;
      const scanner = new Reader(
        video.current,
        ({ data }) => {
          if (last.current !== data) {
            last.current = data;
            void lookup(data);
          }
        },
        { preferredCamera: 'environment', returnDetailedScanResult: true },
      );
      reader.current = scanner;
      await scanner.start();
      if (disposed) {
        scanner.destroy();
        return;
      }
      if ((await scanner.hasFlash().catch(() => false)) && !disposed) setFlash(false);
    }
    start().catch(() => {
      if (!disposed) disable(true);
    });
    return () => {
      disposed = true;
      reader.current?.destroy();
    };
  }, [camera, lookup]);

  return (
    <form
      className="grid gap-md"
      onSubmit={(e) => {
        e.preventDefault();
        void lookup(code);
      }}
    >
      {unavailable ? (
        <p className="text-ink-secondary">{t('cameraError')}</p>
      ) : camera ? (
        <video
          className="w-full rounded-card bg-brand-primary object-cover aspect-video"
          muted
          playsInline
          ref={video}
        />
      ) : (
        <button type="button" className="secondary" onClick={() => enableCamera(true)}>
          <Camera size={18} aria-hidden />
          {t('enableCamera')}
        </button>
      )}
      {flash !== undefined && (
        <button
          type="button"
          className="chip"
          aria-pressed={flash}
          onClick={async () => {
            try {
              await reader.current?.toggleFlash();
              setFlash(reader.current?.isFlashOn());
            } catch {
              setFlash(undefined);
            }
          }}
        >
          <Flashlight size={18} />
          {t('torch')}
        </button>
      )}
      <label className="grid gap-sm">
        {t('code')}
        <input
          value={code}
          className="rounded-button border border-border-strong p-md font-mono uppercase"
          placeholder="ESIL-042"
          aria-describedby={hintId}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          maxLength={100}
          required
          onChange={(e) => {
            setCode(e.target.value);
            setError(undefined);
          }}
        />
      </label>
      <p id={hintId} className="text-caption text-ink-secondary">
        {t('qrCodeHint')}
      </p>
      {localDemo && (
        <div className="flex flex-wrap items-center gap-sm">
          <span className="text-caption text-ink-secondary">{t('demoCodes')}</span>
          {['ESIL-042', 'SARY-076'].map((example) => (
            <button key={example} type="button" className="chip px-md" onClick={() => lookup(example)}>
              <code>{example}</code>
            </button>
          ))}
        </div>
      )}
      {error && (
        <p role="alert" className="text-status-err-text">
          {t(error)}
        </p>
      )}
      <button className="primary">{t('show')}</button>
    </form>
  );
}
