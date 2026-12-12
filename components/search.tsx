import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { MapPin, Search, X } from 'lucide-react';
import type { Place } from '@/lib/model';

export async function findPlaces(q: string, signal: AbortSignal): Promise<Place[]> {
  const response = await fetch('/api/map/search?q=' + encodeURIComponent(q), { signal });
  if (!response.ok) throw new Error();
  return response.json();
}

export function PlaceSearch({
  choose,
  inline = false,
}: {
  choose: (place: Place) => void;
  inline?: boolean;
}) {
  const t = useTranslations();
  const [q, input] = useState('');
  const [open, toggle] = useState(false);
  const [results, set] = useState<Place[]>([]);
  const [busy, wait] = useState(false);
  const [error, fail] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) return;
    const request = new AbortController();
    wait(true);
    fail(false);
    const timer = setTimeout(() => {
      findPlaces(q, request.signal)
        .then((places) => {
          if (!request.signal.aborted) set(places);
        })
        .catch(() => {
          if (!request.signal.aborted) fail(true);
        })
        .finally(() => {
          if (!request.signal.aborted) wait(false);
        });
    }, 150);
    return () => {
      clearTimeout(timer);
      request.abort();
    };
  }, [open, q]);

  function pick(place: Place) {
    toggle(false);
    input('');
    field.current?.blur();
    choose(place);
  }

  return (
    <div
      className={inline ? 'search search-inline' : 'search'}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) toggle(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          toggle(false);
          field.current?.blur();
        }
      }}
    >
      <Search size={20} className="ml-lg shrink-0 text-ink-secondary" aria-hidden />
      <input
        ref={field}
        type="text"
        autoComplete="off"
        maxLength={100}
        value={q}
        placeholder={t('search')}
        aria-label={t('search')}
        role="searchbox"
        onChange={(e) => {
          input(e.target.value);
          toggle(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !busy && !error && open && results[0]) pick(results[0]);
        }}
        onFocus={() => toggle(true)}
        onClick={() => toggle(true)}
      />
      {open && (
        <button
          className="icon"
          aria-label={t('clear')}
          onClick={() => {
            input('');
            toggle(false);
            field.current?.blur();
          }}
        >
          <X size={18} />
        </button>
      )}
      {open && (
        <div className="results panel">
          {busy || error || !results.length ? (
            <p className="p-lg" role="status">
              {t(busy ? 'loading' : error ? 'failed' : 'noResults')}
              {!busy && !error && (
                <span className="mt-xs block text-ink-secondary">{t('noCourtSearch')}</span>
              )}
            </p>
          ) : (
            results.map((p) => (
              <button
                key={p.short_code}
                className="row"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(p)}
              >
                <MapPin size={20} />
                <span className="flex-1">
                  <strong>{p.courtyard}</strong>
                  <span className="block text-caption text-ink-secondary">{p.address}</span>
                </span>
                <code>{p.short_code}</code>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
