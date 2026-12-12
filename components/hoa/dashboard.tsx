'use client';
import { useCallback, useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import Image from 'next/image';
import dynamic from 'next/dynamic';
import { Building2, Inbox, LogOut, Map as MapIcon, RefreshCw, Files, Settings2, X } from 'lucide-react';
import { Language } from '@/components/language';
import { DemoNavigation } from '@/components/demo-navigation';
import { Sheet } from '@/components/details';
import { call, downloadFile, type Tools } from '@/components/hoa/client';
import { InboxView } from '@/components/hoa/inbox';
import { Registry, ProfileForm } from '@/components/hoa/registry';
import { HoaError, type Board } from '@/lib/hoa/types';
const Editor = dynamic(() => import('@/components/hoa/editor'), { ssr: false });
const tabs = { inbox: Inbox, plots: MapIcon, registry: Files };
type Tab = keyof typeof tabs;

export default function Dashboard({
  loginOnly = false,
  localDemo = false,
}: {
  loginOnly?: boolean;
  localDemo?: boolean;
}) {
  const t = useTranslations();
  const lang = useLocale();
  const [tab, select] = useState<Tab>('inbox');
  const [board, set] = useState<Board>();
  const [busy, wait] = useState(!loginOnly);
  const [notice, notify] = useState('');
  const [problem, fail] = useState('');
  const [profile, edit] = useState(false);
  const [share, offer] = useState<File>();
  const [login, requireLogin] = useState(loginOnly);
  const error = useCallback((e: unknown) => {
    if (e instanceof HoaError && (e.status === 401 || e.status === 403)) {
      set(undefined);
      edit(false);
      offer(undefined);
      requireLogin(e.status === 401);
      if (e.status === 403) fail(e.key);
    } else fail(e instanceof HoaError ? (e.status === 429 ? 'slowDown' : e.key) : 'unavailable');
  }, []);
  const load = useCallback(
    async (id?: string) => {
      wait(true);
      fail('');
      notify('');
      try {
        set(await (await call(id)).json());
        requireLogin(false);
      } catch (e) {
        error(e);
      } finally {
        wait(false);
      }
    },
    [error],
  );
  useEffect(() => {
    if (!loginOnly) void load();
  }, [load, loginOnly]);
  async function logout() {
    wait(true);
    try {
      const result = await fetch('/api/session', {
        method: 'DELETE',
        headers: { 'x-qalacheck': 'hoa' },
      });
      if (!result.ok) throw new Error();
      window.location.replace('/login');
    } catch {
      fail('unavailable');
      return;
    } finally {
      wait(false);
    }
    set(undefined);
    edit(false);
    offer(undefined);
    requireLogin(true);
    fail('');
    notify('');
    select('inbox');
  }
  const save: Tools['save'] = async (command, file) => {
    wait(true);
    fail('');
    notify('');
    try {
      const data = new FormData();
      data.set('command', JSON.stringify(command));
      if (file) data.set(command.kind === 'repair' ? 'photo' : 'document', file);
      set(await (await call(board!.court.id, data)).json());
      notify(command.kind === 'review' && command.action === 'request' ? 'requestSent' : 'saved');
      return true;
    } catch (e) {
      error(e);
      return false;
    } finally {
      wait(false);
    }
  };
  const download: Tools['download'] = async (type, id, toShare) => {
    wait(true);
    fail('');
    notify('');
    try {
      const response = await call(board!.court.id, undefined, new URLSearchParams({ type, id, lang }));
      const blob = await response.blob();
      const file = new File(
        [blob],
        'QalaCheck-' + type + '-' + id + '.' + (type === 'svg' ? 'svg' : 'pdf'),
        { type: blob.type },
      );
      if (toShare) offer(file);
      else downloadFile(file);
    } catch (e) {
      error(e);
    } finally {
      wait(false);
    }
  };
  const tools = board ? { board, busy, save, download } : undefined;
  return (
    <>
      <header>
        <div className="flex items-center gap-md">
          <Image unoptimized src="/qala.svg" width={38} height={38} alt="" />
          <strong className="text-h1">QalaCheck</strong>
          <span className="divider" />
          <span className="text-ink-secondary">{t('cabinet')}</span>
          {board?.demo && <span className="demo">{t('demo')}</span>}
        </div>
        <div className="flex items-center gap-md">
          {localDemo && <DemoNavigation to="map" />}
          {board && (
            <>
              <label className="court">
                <Building2 size={18} />
                <select
                  aria-label={t('court')}
                  disabled={busy}
                  value={board.court.id}
                  onChange={(e) => load(e.target.value)}
                >
                  {board.courts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <button className="plain" onClick={() => edit(true)}>
                <Settings2 size={17} />
                {t('profile')}
              </button>
            </>
          )}
          <Language />
          {board && !board.demo && !login && (
            <button className="icon" aria-label={t('logout')} onClick={logout} disabled={busy}>
              <LogOut size={18} />
            </button>
          )}
        </div>
      </header>
      {board && (
        <nav>
          {(Object.keys(tabs) as Tab[]).map((key) => {
            const Icon = tabs[key];
            return (
              <button
                key={key}
                aria-current={key === tab ? 'page' : undefined}
                onClick={() => {
                  select(key);
                  fail('');
                  notify('');
                }}
              >
                <Icon size={18} />
                {t(key)}
              </button>
            );
          })}
        </nav>
      )}
      <div className="desk">
        {(problem || notice) && (
          <div className={'message ' + (problem ? 'bad' : '')} role="status">
            {t(problem || notice)}
            <button
              className="icon"
              aria-label={t('close')}
              onClick={() => {
                fail('');
                notify('');
              }}
            >
              <X size={17} />
            </button>
          </div>
        )}
        {login && (
          <form
            className="box form login"
            method="post"
            action="/api/session"
            onSubmit={async (e) => {
              e.preventDefault();
              wait(true);
              fail('');
              const form = new FormData(e.currentTarget);
              try {
                const result = await fetch('/api/session', {
                  method: 'POST',
                  headers: { 'content-type': 'application/json', 'x-qalacheck': 'hoa' },
                  body: JSON.stringify(Object.fromEntries(form)),
                });
                if (!result.ok)
                  fail(
                    result.status === 503
                      ? 'unavailable'
                      : result.status === 429
                        ? 'slowDown'
                        : 'loginFailed',
                  );
                else window.location.replace('/hoa');
              } catch {
                fail('unavailable');
              } finally {
                wait(false);
              }
            }}
          >
            <h1>{t('login')}</h1>
            <label>
              {t('email')}
              <input name="email" type="email" autoComplete="username" required />
            </label>
            <label>
              {t('password')}
              <input name="password" type="password" autoComplete="current-password" required />
            </label>
            <button className="primary" disabled={busy}>
              {t('enter')}
            </button>
          </form>
        )}
        {!board &&
          !login &&
          (busy ? (
            <p role="status">{t('processing')}</p>
          ) : (
            <button className="secondary" onClick={() => load()}>
              {t('retry')}
            </button>
          ))}
        {tools && board && (
          <div key={board.court.id}>
            <div className="page-title">
              <div>
                <h1>{t(tab)}</h1>
                <p>
                  {board.court.address} · {board.court.manager}
                </p>
              </div>
              <button className="plain" disabled={busy} onClick={() => load(board.court.id)}>
                <RefreshCw size={16} className={busy ? 'animate-spin' : ''} />
                {t('refresh')}
              </button>
            </div>
            {tab === 'inbox' ? (
              <InboxView {...tools} />
            ) : tab === 'plots' ? (
              <Editor {...tools} />
            ) : (
              <Registry {...tools} />
            )}
            {profile && (
              <Sheet title={t('profile')} close={() => edit(false)}>
                {problem && <p className="mb-md text-status-err-text">{t(problem)}</p>}
                <ProfileForm {...tools} close={() => edit(false)} />
              </Sheet>
            )}
            {share && (
              <Sheet title={t('shareClaim')} close={() => offer(undefined)}>
                <div className="grid gap-md">
                  <p>{t('shareHint')}</p>
                  {navigator.canShare?.({ files: [share] }) && (
                    <button
                      className="primary"
                      onClick={async () => {
                        try {
                          await navigator.share({ files: [share], title: share.name });
                          offer(undefined);
                        } catch (e) {
                          if ((e as Error).name !== 'AbortError') fail('unavailable');
                        }
                      }}
                    >
                      {t('shareFile')}
                    </button>
                  )}
                  <button className="secondary" onClick={() => downloadFile(share)}>
                    {t('downloadClaim')}
                  </button>
                  <a
                    className="secondary"
                    target="_blank"
                    rel="noreferrer"
                    href={'https://wa.me/?text=' + encodeURIComponent(t('shareText'))}
                  >
                    {t('openWhatsApp')}
                  </a>
                </div>
              </Sheet>
            )}
          </div>
        )}
      </div>
    </>
  );
}
