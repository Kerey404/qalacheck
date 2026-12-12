import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Sheet } from './details';

type Widget = {
  render: (el: HTMLElement, params: Record<string, unknown>) => string;
  remove: (id: string) => void;
};
type Resolve = (token: string | null) => void;
declare global {
  interface Window {
    turnstile?: Widget;
  }
}

let script: Promise<Widget> | undefined;
function load() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  return (script ??= new Promise<Widget>((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    tag.async = true;
    function fail() {
      clearTimeout(timer);
      tag.remove();
      script = undefined;
      reject(new Error('turnstile'));
    }
    const timer = setTimeout(fail, 15000);
    tag.onload = () => {
      clearTimeout(timer);
      if (window.turnstile) resolve(window.turnstile);
      else fail();
    };
    tag.onerror = fail;
    document.head.appendChild(tag);
  }));
}

function Challenge({ complete }: { complete: Resolve }) {
  const t = useTranslations();
  const locale = useLocale();
  const slot = useRef<HTMLDivElement>(null);
  const [failed, fail] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let disposed = false;
    let id: string | undefined;
    const error = () => {
      if (!disposed) fail(true);
      return true;
    };
    const timer = setTimeout(error, 120000);
    load()
      .then((api) => {
        if (disposed || !slot.current) return;
        id = api.render(slot.current, {
          sitekey: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim(),
          size: slot.current.clientWidth < 300 ? 'compact' : 'normal',
          language: locale === 'ru' ? 'ru' : 'auto',
          theme: 'light',
          action: 'resident_report',
          retry: 'never',
          callback: (token: string) => {
            if (!disposed) complete(token);
          },
          'error-callback': error,
          'expired-callback': error,
          'timeout-callback': error,
        });
      })
      .catch(error);
    return () => {
      disposed = true;
      clearTimeout(timer);
      if (id) window.turnstile?.remove(id);
    };
  }, [attempt, complete, locale]);
  return (
    <Sheet title={t('verificationTitle')} close={() => complete(null)}>
      <div className="grid gap-md">
        <p role="status">{t(failed ? 'verificationFailed' : 'verificationHint')}</p>
        <div ref={slot} className="flex min-h-16 justify-center" />
        {failed && (
          <button
            className="secondary"
            onClick={() => {
              fail(false);
              retry(attempt + 1);
            }}
          >
            {t('retry')}
          </button>
        )}
      </div>
    </Sheet>
  );
}

// Only one upload may prompt the user at a time. Never persist a response token.
export function Verification() {
  const [current, set] = useState<{ resolve: Resolve }>();
  useEffect(() => {
    let active: Resolve | undefined;
    function ask(e: Event) {
      const next = (e as CustomEvent<Resolve>).detail;
      if (active) {
        next(null);
        return;
      }
      e.preventDefault();
      active = next;
      set({
        resolve: (token) => {
          if (active !== next) return;
          active = undefined;
          set(undefined);
          next(token);
        },
      });
    }
    window.addEventListener('qalacheck:verify', ask);
    return () => {
      window.removeEventListener('qalacheck:verify', ask);
      active?.(null);
    };
  }, []);
  return current ? <Challenge complete={current.resolve} /> : null;
}
