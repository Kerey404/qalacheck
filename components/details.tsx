import { useEffect, useRef, useId } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { X } from 'lucide-react';
import { fills } from '@/lib/layers';
import type { Issue, Zone } from '@/lib/model';

export function Sheet({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const t = useTranslations();
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="sheet">
        <div className="mb-md flex items-center justify-between gap-sm">
          <h2 id={titleId} className="text-h1">
            {title}
          </h2>
          <button className="icon rounded-full bg-bg-subtle" aria-label={t('close')} onClick={close}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function Legend() {
  const t = useTranslations();
  return (
    <ul className="legend grid gap-md text-body text-ink-secondary">
      {(['submitted', 'confirmed', 'resolved'] as const).map((status) => (
        <li key={status}>
          <span className="dot" style={{ backgroundColor: fills[status] }} />
          {t(status === 'confirmed' ? 'active' : status)}
        </li>
      ))}
      <li>
        <span className="grid size-4 place-items-center rounded-full border border-brand-primary text-caption font-bold text-brand-primary">
          ?
        </span>
        {t('missing')}
      </li>
      <li>
        <span className="size-4 rounded-sm border border-dashed border-brand-hover bg-status-ok-bg" />
        {t('zone')}
      </li>
    </ul>
  );
}

export function ZoneDetails({ zone, issues }: { zone?: Zone; issues: Issue[] }) {
  const t = useTranslations();
  const locale = useLocale();
  return (
    <div className="grid gap-md">
      {zone && (
        <>
          <div className="flex flex-wrap justify-between gap-sm text-ink-secondary">
            {zone.address}
            <code>{zone.short_code}</code>
          </div>
          <p className="text-h2">{locale === 'kk' ? zone.name_kk : zone.name_ru}</p>
        </>
      )}
      {issues.length === 0 && <p>{t('empty')}</p>}
      {issues.map((issue) => (
        <section className="grid gap-sm border-t border-border-default pt-lg" key={issue.human_id}>
          <h3 className="text-ink-secondary">
            {t('issue')} <code>№{issue.human_id}</code>
          </h3>
          <p className="flex flex-wrap items-center gap-sm">
            <span className="dot" style={{ backgroundColor: fills[issue.status] }} />
            {t('defect')} · {t(issue.status)}
          </p>
          <p className="rounded-badge bg-bg-canvas p-md">
            {issue.has_warranty_act ? t('act') : t('missing') + ' · ' + t('unknown')}
          </p>
        </section>
      ))}
    </div>
  );
}
