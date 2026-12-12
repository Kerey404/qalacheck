'use client';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
export function Language() {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  return (
    <div role="group" aria-label={t('language')} className="language">
      {['ru', 'kk'].map((lang) => (
        <button
          key={lang}
          lang={lang}
          aria-pressed={locale === lang}
          onClick={() => {
            document.cookie = 'NEXT_LOCALE=' + lang + '; Path=/; Max-Age=31536000; SameSite=Lax';
            router.refresh();
          }}
        >
          {lang === 'ru' ? 'РУС' : 'ҚАЗ'}
        </button>
      ))}
    </div>
  );
}
