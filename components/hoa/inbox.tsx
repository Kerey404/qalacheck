import { useState } from 'react';
import Image from 'next/image';
import { useLocale, useTranslations } from 'next-intl';
import {
  Camera,
  Check,
  CheckCheck,
  ChevronRight,
  FileDown,
  GitMerge,
  MapPin,
  MessageCircle,
  Play,
  Search,
} from 'lucide-react';
import { activeAct, zoneTitle, transitions, type Case } from '@/lib/hoa/types';
import { warranty } from '@/lib/resident';
import { fills } from '@/lib/layers';
import { processPhoto } from '@/lib/photo';
import type { Tools } from './client';

function Review({ board, busy, save, download, item }: { item: Case } & Tools) {
  const lang = useLocale(),
    t = useTranslations();
  const [uploading, upload] = useState(false);
  const [invalid, rejectPhoto] = useState(false);
  const [index, choose] = useState(0);
  const [target, merge] = useState('');
  const photo = item.photos[index];
  const zone = board.zones.find((z) => z.short_code === item.code)!;
  const others = board.tickets.filter(
    (i) => i.human_id !== item.human_id && i.code === item.code && i.status !== 'resolved',
  );
  const act = activeAct(board.acts, item.code);
  const info = warranty(act);
  const actions = { confirm: Check, request: Camera, start: Play, resolve: CheckCheck };
  const claimNext =
    item.status === 'confirmed' && (info?.status === 'active' || info?.status === 'expiring_soon');
  const nextAction =
    item.status === 'submitted'
      ? 'confirm'
      : item.status === 'confirmed' && !claimNext
        ? 'start'
        : item.status === 'in_progress'
          ? 'resolve'
          : undefined;
  const date = new Intl.DateTimeFormat(lang, {
    timeZone: 'Asia/Almaty',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const last = item.events.at(-1);
  return (
    <aside className="box review">
      <div className="between">
        <h2>
          {t('issue')} <code>№{item.human_id}</code>
        </h2>
        <Status item={item} />
      </div>
      <div className="text-ink-secondary">{zoneTitle(zone, lang)}</div>
      {photo ? (
        <a className="shot" href={photo.url_full} target="_blank" rel="noreferrer">
          <Image src={photo.url_full} alt={t('photos')} unoptimized fill className="object-contain" />
        </a>
      ) : (
        <div className="empty-photo">
          <Camera size={24} />
          {t('noPhoto')}
        </div>
      )}
      {item.photos.length > 1 && (
        <div className="thumbs">
          {item.photos.map((p, i) => (
            <button key={i} aria-pressed={i === index} onClick={() => choose(i)}>
              <Image
                unoptimized
                width={64}
                height={48}
                className="h-12 object-cover"
                src={p.url_thumb}
                alt={t('photos') + ' ' + (i + 1)}
              />
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-xs text-ink-secondary">
        <MapPin size={15} />
        <code>
          GPS {item.lat.toFixed(5)}, {item.lng.toFixed(5)}
        </code>
        <span className="ml-auto text-caption">
          {date.format(new Date(photo?.captured_at ?? item.created_at))}
        </span>
      </div>
      <p>{item.description}</p>
      <label className="upload">
        <Camera size={18} />
        {t(uploading ? 'processing' : 'addRepairPhoto')}
        <input
          className="sr-only"
          type="file"
          accept="image/jpeg,image/webp"
          disabled={busy || uploading}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            upload(true);
            rejectPhoto(false);
            try {
              const evidence = await processPhoto(file, {
                short_code: item.code,
                lng: item.lng,
                lat: item.lat,
              });
              const ok = await save(
                {
                  kind: 'repair',
                  number: item.human_id,
                  captured_at: evidence.captured_at,
                  blur_score: evidence.blur_score,
                },
                new File([evidence.full], 'after.webp', { type: 'image/webp' }),
              );
              if (ok) choose(item.photos.length);
            } catch {
              rejectPhoto(true);
            } finally {
              upload(false);
            }
          }}
        />
      </label>
      <span className="text-caption text-ink-secondary">{t('privacy')}</span>
      {invalid && <p role="alert">{t('photoError')}</p>}
      {photo?.photo_type === 'after_repair' && <strong>{t('after')}</strong>}
      <div className="between">
        <span className="text-ink-secondary">{t('warranty')}</span>
        <span className={'badge ' + (info?.status ?? 'expired')}>
          {info ? t('warranty_' + info.status) : t('unknown')}
        </span>
      </div>
      {last && (
        <div className="note">
          <strong>{t.has(last.event_type) ? t(last.event_type) : last.event_type}</strong>
          <p>
            {last.actor_name ?? t(last.actor_role)} · {date.format(new Date(last.created_at))}
          </p>
          {last.note && <p>{last.note}</p>}
        </div>
      )}
      {item.status !== 'resolved' && (
        <>
          <div className="decision">
            {(Object.keys(actions) as (keyof typeof actions)[])
              .filter((a) => transitions[a].includes(item.status))
              .map((action) => {
                const Icon = actions[action];
                return (
                  <button
                    className={action === nextAction ? 'primary' : 'secondary'}
                    key={action}
                    disabled={
                      busy || (action === 'request' && last?.event_type === 'overview_requested')
                    }
                    onClick={() => save({ kind: 'review', number: item.human_id, action })}
                  >
                    <Icon size={17} />
                    {t('do_' + action)}
                  </button>
                );
              })}
          </div>
          <details>
            <summary>
              <GitMerge size={18} />
              {t('merge')}
            </summary>
            {others.length ? (
              <div className="form">
                <label>
                  {t('mergeInto')}
                  <select value={target} onChange={(e) => merge(e.target.value)}>
                    <option value="">{t('chooseIssue')}</option>
                    {others.map((i) => (
                      <option key={i.human_id} value={i.human_id}>
                        №{i.human_id} · {i.description}
                      </option>
                    ))}
                  </select>
                </label>
                {target && <p>{t('mergeHint', { from: item.human_id, to: Number(target) })}</p>}
                <button
                  disabled={!target || busy}
                  className="secondary"
                  onClick={() =>
                    save({
                      kind: 'review',
                      number: item.human_id,
                      action: 'merge',
                      target: Number(target),
                    })
                  }
                >
                  {t('confirmMerge')}
                </button>
              </div>
            ) : (
              <p className="text-ink-secondary">{t('noMatches')}</p>
            )}
          </details>
        </>
      )}
      <div className="claim">
        <h3>{t('claim')}</h3>
        {(board.demo || !board.profile || !act?.clause || !act.contract_number || !info) && (
          <p className="text-caption text-ink-secondary">{t('draftHint')}</p>
        )}
        <div className="flex flex-wrap gap-sm">
          <button
            className={(claimNext ? 'primary' : 'secondary') + ' flex-1'}
            disabled={busy}
            onClick={() => download('claim', String(item.human_id))}
          >
            <FileDown size={17} />
            {t('downloadClaimPdf')}
          </button>
          <button
            className="secondary"
            disabled={busy}
            onClick={() => download('claim', String(item.human_id), true)}
          >
            <MessageCircle size={17} />
            WhatsApp
          </button>
        </div>
      </div>
    </aside>
  );
}

function Status({ item }: { item: Case }) {
  const t = useTranslations();
  return (
    <span className="state">
      <span className="dot" style={{ backgroundColor: fills[item.status] }} />
      {t(item.status)}
    </span>
  );
}

export function InboxView(tools: Tools) {
  const { tickets, zones } = tools.board;
  const t = useTranslations(),
    locale = useLocale();
  const [status, setStatus] = useState('all');
  const [zone, setZone] = useState('');
  const [q, search] = useState('');
  const [id, pick] = useState<number>();
  const list = tickets.filter(
    (i) =>
      (!zone || i.code === zone) &&
      [i.code, i.description, '№' + i.human_id]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  const shown = list.filter((i) => status === 'all' || i.status === status);
  const current = shown.find((i) => i.human_id === id) ?? shown[0];
  return (
    <div className="workspace">
      <section className="box table-wrap">
        <div className="filterline">
          <label className="lookup">
            <Search size={17} />
            <input
              type="search"
              aria-label={t('findIssue')}
              placeholder={t('findIssue')}
              value={q}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <select aria-label={t('plots')} value={zone} onChange={(e) => setZone(e.target.value)}>
            <option value="">{t('allZones')}</option>
            {zones.map((z) => (
              <option key={z.short_code} value={z.short_code}>
                {z.short_code} · {zoneTitle(z, locale)}
              </option>
            ))}
          </select>
        </div>
        <div className="status-filters">
          {['all', 'submitted', 'confirmed', 'in_progress', 'resolved'].map((key) => (
            <button key={key} aria-pressed={status === key} onClick={() => setStatus(key)}>
              {t(key)}{' '}
              <code>{key === 'all' ? list.length : list.filter((i) => i.status === key).length}</code>
            </button>
          ))}
        </div>
        <table>
          <thead>
            <tr>
              <th>№</th>
              <th>{t('issue')}</th>
              <th>{t('status')}</th>
              <th>{t('date')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {shown.map((i) => (
              <tr key={i.human_id} aria-selected={current === i} onClick={() => pick(i.human_id)}>
                <td>
                  <code>{i.human_id}</code>
                </td>
                <td>
                  <button className="summary">
                    <code>{i.code}</code>
                    {i.description || t('issue')}
                  </button>
                </td>
                <td>
                  <Status item={i} />
                </td>
                <td>
                  <code>
                    {new Date(i.created_at).toLocaleDateString(locale, { timeZone: 'Asia/Almaty' })}
                  </code>
                </td>
                <td>
                  <ChevronRight size={16} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!current && <p className="empty">{t('noResults')}</p>}
      </section>
      {current && <Review key={current.human_id} item={current} {...tools} />}
    </div>
  );
}
