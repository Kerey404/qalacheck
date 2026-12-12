import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Flashlight } from 'lucide-react';
import type QrScanner from 'qr-scanner';

export function Scanner({ choose }: { choose: (code: string) => void }) {
  const t = useTranslations();
  const select = useRef(choose);
  useEffect(() => {
    select.current = choose;
  }, [choose]);
  const video = useRef<HTMLVideoElement>(null);
  const reader = useRef<QrScanner>(null);
  const [flash, setFlash] = useState<boolean>();
  const [unavailable, disable] = useState(false);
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
      if (await scanner.hasFlash().catch(() => false)) setFlash(false);
    }
    start().catch(() => {
      if (!disposed) disable(true);
    });
    return () => {
      disposed = true;
      reader.current?.destroy();
    };
  }, [lookup]);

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
      ) : (
        <video
          className="w-full rounded-card bg-brand-primary object-cover aspect-video"
          muted
          playsInline
          ref={video}
        />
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
          maxLength={100}
          required
          onChange={(e) => {
            setCode(e.target.value);
            setError(undefined);
          }}
        />
      </label>
      {error && (
        <p role="alert" className="text-status-err-text">
          {t(error)}
        </p>
      )}
      <button className="primary">{t('show')}</button>
    </form>
  );
}
