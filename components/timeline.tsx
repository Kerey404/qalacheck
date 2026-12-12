import { useState } from 'react';
import Image from 'next/image';
import { useLocale, useTranslations } from 'next-intl';
import { ChevronLeft, ChevronsLeftRight } from 'lucide-react';
import type { HistoryEntry, Ticket } from '@/lib/resident';

function Comparison({ before, after, demo }: { before: string; after: string; demo: boolean }) {
  const t = useTranslations();
  const [value, slide] = useState(50);
  return (
    <figure>
      <div className="compare">
        <Image unoptimized fill src={after} alt={t('after')} className="object-cover" />
        <Image
          unoptimized
          fill
          src={before}
          alt={t('before')}
          className="object-cover"
          style={{ clipPath: 'inset(0 ' + (100 - value) + '% 0 0)' }}
        />
        <span className="absolute left-sm top-sm">{t('before')}</span>
        <span className="absolute right-sm top-sm">{t('after')}</span>
        <div
          className="absolute inset-y-0 grid w-[2px] place-items-center bg-bg-surface"
          style={{ left: value + '%' }}
        >
          <ChevronsLeftRight size={34} className="-ml-8 rounded-full bg-bg-surface p-xs" />
        </div>
        <input
          type="range"
          aria-label={t('compare')}
          min={0}
          max={100}
          value={value}
          onChange={(e) => slide(Number(e.target.value))}
          className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
        />
      </div>
      <figcaption className="mt-sm text-caption text-ink-secondary">
        {t(demo ? 'illustration' : 'compare')}
      </figcaption>
    </figure>
  );
}

export function Timeline({ ticket, demo, back }: { ticket: Ticket; demo: boolean; back: () => void }) {
  const t = useTranslations();
  const locale = useLocale();
  const entries: HistoryEntry[] = [...ticket.events];
  if (!entries.some((e) => e.event_type === 'status_submitted'))
    entries.unshift({
      created_at: ticket.created_at,
      event_type: 'status_submitted',
      actor_role: 'resident',
    });
  const before = ticket.photos.find((p) => p.photo_type === 'defect');
  const after = ticket.photos.filter((p) => p.photo_type === 'after_repair').at(-1);
  const date = new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Almaty',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  return (
    <div className="grid gap-lg">
      <button className="secondary justify-self-start" onClick={back}>
        <ChevronLeft size={18} />
        {t('back')}
      </button>
      <h3 className="text-h2">
        {t('issue')} <code>№{ticket.human_id}</code> · {t(ticket.status)}
      </h3>
      <p className="break-words">{ticket.description}</p>
      {ticket.photos.length > 0 && (
        <div className="flex gap-sm overflow-x-auto">
          {ticket.photos.map((p, i) => (
            <a key={i} href={p.url_full} target="_blank" rel="noreferrer" className="shrink-0">
              <Image
                unoptimized
                width={106}
                height={82}
                className="h-20 rounded-button object-cover"
                src={p.url_thumb}
                alt={t(
                  p.photo_type === 'after_repair'
                    ? 'after'
                    : p.photo_type === 'overview'
                      ? 'overview'
                      : 'photo',
                )}
              />
            </a>
          ))}
        </div>
      )}
      <ol className="history">
        {entries.map((entry, i) => (
          <li key={i}>
            <strong>{t.has(entry.event_type) ? t(entry.event_type) : entry.event_type}</strong>
            <p className="text-ink-secondary">{entry.actor_name ?? t(entry.actor_role)}</p>
            <code className="text-ink-muted">{date.format(new Date(entry.created_at))}</code>
            {entry.note && <p className="mt-xs break-words">{entry.note}</p>}
          </li>
        ))}
      </ol>
      <h3 className="text-h2">{t('season')}</h3>
      {before && after ? (
        <Comparison before={before.url_full} after={after.url_full} demo={false} />
      ) : (
        <>
          <p className="text-ink-secondary">{t('awaitingAfter')}</p>
          {demo && ticket.human_id === 1 && (
            <Comparison before="/demo-before.svg" after="/demo-after.svg" demo />
          )}
        </>
      )}
    </div>
  );
}
