'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { Check, Copy, Map, ScanQrCode } from 'lucide-react';
import { Language } from './language';
import { Sheet } from './details';
import { Scanner } from './scanner';

export function MissingCourt({ code, localDemo }: { code: string; localDemo: boolean }) {
  const t = useTranslations();
  const router = useRouter();
  const [scanner, scan] = useState(false);
  const [copy, setCopy] = useState<'copied' | 'manual'>();
  return (
    <main>
      <header>
        <Link href="/" className="flex min-h-11 items-center gap-sm text-h1 text-brand-primary">
          <Image src="/qala.svg" unoptimized alt="" width={38} height={38} />
          QalaCheck
        </Link>
        <Language />
      </header>
      <section className="m-auto w-full max-w-[480px] px-lg py-xl">
        <div className="overflow-hidden rounded-sheet border border-border-default bg-bg-surface">
          <svg viewBox="0 0 440 132" aria-hidden="true" className="w-full bg-status-ok-bg">
            <g fill="none" stroke="currentColor" className="text-bg-surface" strokeWidth="13">
              <path d="M-10 18L456 116M-10 119L130 25L191 -14M299 150L371 -14M75 53L123 151M265 -6L240 144" />
            </g>
            <g fill="currentColor" className="text-border-strong">
              <path transform="rotate(12 178 94)" d="M134 75h16v26h45v13h-61ZM161 75h32v12h-32Z" />
              <path transform="rotate(24 338 35)" d="M283 16h57v17h-40v28h-17ZM373 4h17v44h-17Z" />
            </g>
            <path
              d="M35 45L80 107L119 79L220 100"
              stroke="currentColor"
              className="text-status-ok-text"
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray="3 7"
              fill="none"
            />
            <circle
              cx="35"
              cy="45"
              r="7"
              className="fill-status-ok-text stroke-bg-surface"
              strokeWidth="3"
            />
            <path
              d="M220 101Q188 71 188 53a32 32 0 1 1 64 0Q252 71 220 101Z"
              className="fill-brand-primary stroke-bg-surface"
              strokeWidth="3"
            />
            <path
              d="M211 48a9 9 0 1 1 15 7q-6 3-6 7m0 7v1"
              className="stroke-bg-surface"
              strokeWidth="4"
              fill="none"
              strokeLinecap="round"
            />
          </svg>
          <div className="grid gap-md p-lg sm:p-xl">
            {/^[A-Z0-9-]{1,33}$/.test(code) && (
              <code className="w-fit rounded-badge bg-bg-subtle px-sm py-xs text-ink-secondary">
                {code}
              </code>
            )}
            <h1 className="text-h1">{t('missingCourt')}</h1>
            <p className="mb-sm text-ink-secondary">{t('missingExplanation')}</p>
            <Link className="primary" href="/">
              <Map size={20} />
              {t('openMap')}
            </Link>
            <button className="secondary" onClick={() => scan(true)}>
              <ScanQrCode size={18} />
              {t('otherCode')}
            </button>
            <button
              className="flex items-center justify-center gap-sm text-body-medium text-brand-primary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(t('courtRequest'));
                  setCopy('copied');
                } catch {
                  setCopy('manual');
                }
              }}
            >
              {copy === 'copied' ? <Check size={18} /> : <Copy size={18} />}
              <span role="status">{t(copy === 'copied' ? 'copied' : 'askCourt')}</span>
            </button>
            {copy === 'manual' && (
              <textarea
                aria-label={t('askCourt')}
                rows={5}
                readOnly
                className="rounded-button border border-border-strong p-sm"
                value={t('courtRequest')}
                onFocus={(e) => e.target.select()}
              />
            )}
          </div>
        </div>
      </section>
      {scanner && (
        <Sheet title={t('scan')} close={() => scan(false)}>
          <Scanner
            localDemo={localDemo}
            choose={(key) => {
              scan(false);
              if (key === code) router.refresh();
              else router.replace('/z/' + key);
            }}
          />
        </Sheet>
      )}
    </main>
  );
}
