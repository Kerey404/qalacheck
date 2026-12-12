import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { FileDown, FileUp } from 'lucide-react';
import type { Tools } from './client';
import { warranty } from '@/lib/resident';
import { activeAct } from '@/lib/hoa/types';

export function ProfileForm({ board, save, busy, close }: Tools & { close: () => void }) {
  const t = useTranslations();
  return (
    <form
      className="form"
      onSubmit={async (e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const read = (key: string) => String(data.get(key));
        if (
          await save({
            kind: 'profile',
            profile: {
              name: read('name'),
              bin: read('bin'),
              contact: read('contact'),
              signer: read('signer'),
            },
          })
        )
          close();
      }}
    >
      {(['name', 'bin', 'contact', 'signer'] as const).map((k) => (
        <label key={k}>
          {t('org_' + k)}
          <input
            required
            name={k}
            pattern={k === 'bin' ? '[0-9]{12}' : undefined}
            maxLength={k === 'bin' ? 12 : 140}
            defaultValue={board.profile?.[k] ?? (k === 'signer' ? board.court.manager : '')}
          />
        </label>
      ))}
      <button disabled={busy} className="primary">
        {t('save')}
      </button>
    </form>
  );
}

export function Registry({ board, save, download, busy }: Tools) {
  const t = useTranslations();
  const [code, choose] = useState(board.zones[0]?.short_code ?? '');
  const [date, setDate] = useState('');
  const [months, term] = useState(12);
  const [error, fail] = useState(false);
  const [fileName, showFileName] = useState('');
  const active = activeAct(board.acts, code);
  const preview =
    date && months > 0 && months <= 1200 && Number.isInteger(months)
      ? warranty({
          acceptance_date: date,
          warranty_months: months,
          contract_number: null,
          contractor_name: '',
        })
      : null;
  function select(next: string) {
    choose(next);
    setDate('');
    term(12);
    fail(false);
    showFileName('');
  }
  if (!code) return <div className="box empty">{t('needZone')}</div>;
  return (
    <div className="workspace">
      <section className="box table-wrap">
        <div className="p-5">
          <h2>{t('acts')}</h2>
        </div>
        <table>
          <thead>
            <tr>
              <th>{t('code')}</th>
              <th>{t('contractor')}</th>
              <th>{t('accepted')}</th>
              <th>{t('expires')}</th>
              <th>PDF</th>
            </tr>
          </thead>
          <tbody>
            {board.zones.flatMap((zone) => {
              const entries = board.acts.filter((a) => a.code === zone.short_code);
              return (entries.length ? entries : [null]).map((a) => {
                const info = warranty(a);
                return (
                  <tr
                    key={a?.id ?? zone.short_code}
                    aria-selected={code === zone.short_code}
                    onClick={() => select(zone.short_code)}
                  >
                    <td>
                      <button>
                        <code>{zone.short_code}</code>
                      </button>
                    </td>
                    <td>
                      {a?.contractor_name ?? t('missing')}
                      <br />
                      <code>{a?.contract_number}</code>
                      <p className="text-caption text-ink-secondary">{a?.clause}</p>
                    </td>
                    <td>
                      <code>{a?.acceptance_date ?? '—'}</code>
                    </td>
                    <td>
                      {info ? (
                        <div className="grid gap-xs">
                          <code>{info.end}</code>
                          <span
                            className={
                              'badge w-fit ' +
                              info.status +
                              (info.status === 'active' ? ' ring-1 ring-inset ring-status-ok-text' : '')
                            }
                          >
                            {t('warranty_' + info.status)}
                          </span>
                        </div>
                      ) : (
                        t('unknown')
                      )}
                    </td>
                    <td>
                      {a?.document ? (
                        <button
                          aria-label={t('downloadAct')}
                          className="icon"
                          disabled={busy}
                          onClick={(e) => {
                            e.stopPropagation();
                            download('act', a.id);
                          }}
                        >
                          <FileDown size={18} />
                        </button>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                );
              });
            })}
          </tbody>
        </table>
      </section>
      <form
        key={code + board.acts.length}
        className="box form"
        onSubmit={async (e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const file = data.get('document') as File;
          if (
            file.name &&
            (file.type !== 'application/pdf' || !file.size || file.size > 15 * 1024 * 1024)
          ) {
            fail(true);
            return;
          }
          const read = (k: string) => String(data.get(k));
          if (
            await save(
              {
                kind: 'act',
                code,
                acceptance_date: date,
                warranty_months: months,
                contractor_name: read('contractor_name'),
                contract_number: read('contract_number'),
                clause: read('clause'),
              },
              file.name ? file : undefined,
            )
          )
            select(code);
        }}
      >
        <h2>{t('newAct')}</h2>
        <label>
          {t('code')}
          <select value={code} onChange={(e) => select(e.target.value)}>
            {board.zones.map((z) => (
              <option key={z.short_code}>{z.short_code}</option>
            ))}
          </select>
        </label>
        {(['contractor_name', 'contract_number', 'clause'] as const).map((k) => (
          <label key={k}>
            {t(k)}
            <input name={k} required maxLength={140} defaultValue={active?.[k] ?? ''} />
          </label>
        ))}
        <div className="two">
          <label>
            {t('accepted')}
            <input
              type="date"
              required
              value={date}
              max={new Date(Date.now() + 18000000).toISOString().slice(0, 10)}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label>
            {t('months')}
            <input
              type="number"
              required
              min={1}
              max={1200}
              value={months || ''}
              onChange={(e) => term(Number(e.target.value))}
            />
          </label>
        </div>
        <div className="between">
          <span>{t('expires')}</span>
          <code>{preview?.end ?? '—'}</code>
        </div>
        <label className="upload">
          <FileUp size={18} aria-hidden="true" />
          {t('uploadAct')}
          <input
            className="sr-only"
            type="file"
            name="document"
            accept="application/pdf"
            disabled={busy}
            aria-invalid={error}
            aria-describedby={error ? 'act-file-error' : undefined}
            onChange={(e) => {
              showFileName(e.target.files?.[0]?.name ?? '');
              fail(false);
            }}
          />
        </label>
        {fileName && (
          <p role="status" className="text-caption text-ink-secondary">
            {fileName}
          </p>
        )}
        {error && (
          <p id="act-file-error" role="alert" className="text-status-err-text">
            {t('badPdf')}
          </p>
        )}
        <button className="primary" disabled={busy}>
          <FileUp size={18} />
          {t('saveAct')}
        </button>
      </form>
    </div>
  );
}
