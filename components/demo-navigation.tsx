'use client';

import Link from 'next/link';
import { useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowLeft, ArrowRight } from 'lucide-react';

const desktop = '(min-width: 768px)';

function subscribe(update: () => void) {
  const media = window.matchMedia(desktop);
  media.addEventListener('change', update);
  return () => media.removeEventListener('change', update);
}

export function DemoNavigation({ to }: { to: 'hoa' | 'map' }) {
  const t = useTranslations();
  const visible = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(desktop).matches,
    () => false,
  );
  if (!visible) return null;

  return (
    <Link
      href={to === 'hoa' ? '/hoa' : '/'}
      className="hidden min-h-11 shrink-0 items-center gap-xs rounded-button px-sm text-body-medium text-brand-primary hover:bg-bg-subtle md:inline-flex"
    >
      {to === 'map' && <ArrowLeft size={16} aria-hidden />}
      {t(to === 'hoa' ? 'cabinet' : 'residentMapLink')}
      {to === 'hoa' && <ArrowRight size={16} aria-hidden />}
    </Link>
  );
}
