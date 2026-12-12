import { useEffect, useState } from 'react';
import { liveQuery } from 'dexie';
import { useTranslations } from 'next-intl';
import { CloudOff, Trash2 } from 'lucide-react';
import { type Draft, flush, reports, send } from '@/lib/outbox';
import { Sheet } from './details';

export function Outbox({ resume }: { resume: (draft: Draft) => void }) {
  const t = useTranslations();
  const [items, set] = useState<Draft[]>([]);
  const [opened, open] = useState(false);
  const [storageError, fail] = useState(false);
  const [busy, wait] = useState(false);
  useEffect(() => {
    const subscription = liveQuery(() => reports.toArray()).subscribe({
      next: set,
      error: () => fail(true),
    });
    const sync = () => {
      if (navigator.onLine && !document.hidden && !document.querySelector('dialog[open]'))
        void flush().catch(() => fail(true));
    };
    sync();
    window.addEventListener('online', sync);
    document.addEventListener('visibilitychange', sync);
    const timer = setInterval(sync, 60000);
    return () => {
      subscription.unsubscribe();
      window.removeEventListener('online', sync);
      document.removeEventListener('visibilitychange', sync);
      clearInterval(timer);
    };
  }, []);
  if (storageError)
    return (
      <p className="notice panel" role="alert">
        {t('storageError')}
      </p>
    );
  if (!items.length && !opened) return null;
  return (
    <>
      <button className="outbox panel" onClick={() => open(true)}>
        <CloudOff size={17} />
        {t('queue')} · {items.length}
      </button>
      {opened && (
        <Sheet title={t('queue')} close={() => open(false)}>
          <div className="grid gap-md">
            {!items.length && <p>{t('queueEmpty')}</p>}
            {items.map((item) => (
              <section key={item.requestId} className="subcard">
                <code>{item.code}</code>
                <p className="break-words">{item.description}</p>
                <p className="text-ink-secondary">{t(item.state)}</p>
                <div className="flex gap-sm">
                  {['pending', 'limit', 'verification'].includes(item.state) ? (
                    <button
                      className="secondary flex-1"
                      disabled={busy}
                      onClick={async () => {
                        wait(true);
                        try {
                          await send(item);
                        } catch {
                          fail(true);
                        } finally {
                          wait(false);
                        }
                      }}
                    >
                      {t('retry')}
                    </button>
                  ) : (
                    <button
                      className="secondary flex-1"
                      onClick={() => {
                        open(false);
                        resume(item);
                      }}
                    >
                      {t('continueDraft')}
                    </button>
                  )}
                  <button
                    className="icon"
                    aria-label={t('removeDraft')}
                    disabled={busy}
                    onClick={() => {
                      if (confirm(t('confirmDelete')))
                        void reports.delete(item.requestId).catch(() => fail(true));
                    }}
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
              </section>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}
