import { useDeferredValue, useMemo, useState } from 'react';
import {
  enqueue, playQueue, playQueueShuffled, removeUpload, useStore,
} from '../store';
import { UPLOADS_CATEGORY, compareTracks, trackUrl, type SortMode, type Track } from '../lib/catalog';
import { Equalizer, UploadButton } from './QueuePanel';
import { IconChevron, IconClose, IconDownload, IconPlay, IconPlus, IconShuffle } from './Icons';

const PAGE = 15;

interface Group { key: string; label: string; items: Track[] }

export function Catalog() {
  const catalog = useStore((s) => s.catalog);
  const uploads = useStore((s) => s.uploads);
  const catalogState = useStore((s) => s.catalogState);
  const current = useStore((s) => s.current);
  const playState = useStore((s) => s.playState);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('ALL');
  const [sort, setSort] = useState<SortMode>('bwv');
  const [limits, setLimits] = useState<Record<string, number>>({});
  /** Which collections are expanded (null: just the first). */
  const [openKeys, setOpenKeys] = useState<Set<string> | null>(null);
  const q = useDeferredValue(query.trim().toLowerCase());

  const all = useMemo(() => [...uploads, ...catalog], [uploads, catalog]);

  const categories = useMemo(() => {
    const seen = new Map<string, string>();
    for (const t of all) if (!seen.has(t.category)) seen.set(t.category, t.categoryLabel);
    return [...seen.entries()];
  }, [all]);

  const groups = useMemo<Group[]>(() => {
    const filtered = all
      .filter((t) => (category === 'ALL' || t.category === category) && (!q || t.search.includes(q)))
      .sort((a, b) => compareTracks(a, b, sort));
    const map = new Map<string, Group>();
    for (const t of filtered) {
      if (!map.has(t.category)) map.set(t.category, { key: t.category, label: t.categoryLabel, items: [] });
      map.get(t.category)!.items.push(t);
    }
    // Uploads first, then collections in catalog.json order.
    const rank = new Map(categories.map(([k], i) => [k, k === UPLOADS_CATEGORY ? -1 : i]));
    return [...map.values()].sort((a, b) => (rank.get(a.key) ?? 0) - (rank.get(b.key) ?? 0));
  }, [all, category, q, sort, categories]);

  const total = groups.reduce((n, g) => n + g.items.length, 0);
  const everything = () => groups.flatMap((g) => g.items);
  const scrollToPlayer = () => document.getElementById('sanctum')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <div className="catalog">
      <div className="catalog-controls">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search BWV, title, composer or collection…"
          aria-label="Search the archive"
        />
        <span className="select-wrap">
          <select value={category} onChange={(e) => { setCategory(e.target.value); setLimits({}); }} aria-label="Collection">
            <option value="ALL">All collections</option>
            {categories.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </span>
        <span className="select-wrap">
          <select value={sort} onChange={(e) => setSort(e.target.value as SortMode)} aria-label="Sort">
            <option value="bwv">By BWV number</option>
            <option value="order">Catalog order</option>
            <option value="title">Title A–Z</option>
          </select>
        </span>
        <span className="catalog-actions">
          <button type="button" className="royal-btn" disabled={!total} onClick={() => { playQueue(everything(), 0, q ? `Search: “${query.trim()}”` : 'Complete Archive'); scrollToPlayer(); }}>
            <IconPlay width={14} height={14} /> Play all
          </button>
          <button type="button" className="ghost-btn" disabled={!total} onClick={() => { playQueueShuffled(everything(), q ? `Search: “${query.trim()}”` : 'Complete Archive'); scrollToPlayer(); }}>
            <IconShuffle width={14} height={14} /> Shuffle
          </button>
          <UploadButton compact />
        </span>
      </div>

      <div className="catalog-count" aria-live="polite">
        {catalogState === 'loading' && 'Loading the archive…'}
        {catalogState === 'error' && 'The archive catalog could not be loaded. Please refresh the page.'}
        {catalogState === 'ready' && (total === all.length
          ? `${total.toLocaleString()} pieces in ${groups.length} ${groups.length === 1 ? 'collection' : 'collections'}`
          : `${total.toLocaleString()} of ${all.length.toLocaleString()} pieces match`)}
      </div>

      <div className="category-sections">
        {groups.map((g, gi) => {
          const limit = q ? g.items.length : (limits[g.key] ?? PAGE);
          const visible = g.items.slice(0, limit);
          const remaining = g.items.length - visible.length;
          const isUploads = g.key === UPLOADS_CATEGORY;
          return (
            <details
              key={g.key}
              className="category-block"
              open={!!q || (openKeys ? openKeys.has(g.key) : gi === 0)}
              onToggle={(e) => {
                if (q) return;
                const isOpen = (e.currentTarget as HTMLDetailsElement).open;
                setOpenKeys((prev) => {
                  const base = prev ?? new Set(groups[0] ? [groups[0].key] : []);
                  if (isOpen === base.has(g.key)) return prev;
                  const nextSet = new Set(base);
                  if (isOpen) nextSet.add(g.key); else nextSet.delete(g.key);
                  return nextSet;
                });
              }}
            >
              <summary className="category-header-bar">
                <span className="category-title-wrap">
                  <span className="category-heading">{g.label}</span>
                  <span className="category-count">{g.items.length} {g.items.length === 1 ? 'piece' : 'pieces'}</span>
                </span>
                <IconChevron dir="down" className="category-chevron" />
              </summary>
              <div className="category-body">
                <div className="playlist-link-group">
                  <button type="button" className="playlist-link-btn" onClick={() => { playQueue(g.items, 0, g.label); scrollToPlayer(); }}>
                    <IconPlay width={13} height={13} /> Play
                  </button>
                  <button type="button" className="playlist-link-btn" onClick={() => { playQueueShuffled(g.items, g.label); scrollToPlayer(); }}>
                    <IconShuffle width={13} height={13} /> Shuffle
                  </button>
                </div>
              <ul className="catalog-list">
                {visible.map((t, i) => {
                  const active = current?.id === t.id;
                  return (
                    <li key={t.id} className={`track-row${active ? ' active' : ''}`}>
                      <button type="button" className="track-main" onClick={() => playQueue(g.items, i, g.label)} title={`Play ${t.title}`}>
                        <span className="track-play">{active ? <Equalizer active={playState === 'playing'} /> : <IconPlay width={14} height={14} />}</span>
                        {t.bwv && !t.title.includes(t.bwv) && <span className="bwv-tag">{t.bwv}</span>}
                        <span className="track-text">
                          <span className="track-title">{t.title}</span>
                          {t.composer && <span className="track-composer">{t.composer}</span>}
                        </span>
                      </button>
                      <span className="track-actions">
                        <button type="button" className="mini-btn" onClick={() => enqueue(t)} title="Add to playlist" aria-label={`Add ${t.title} to playlist`}>
                          <IconPlus width={14} height={14} />
                        </button>
                        {t.path && (
                          <a className="mini-btn" href={trackUrl(t.path)} download title="Download the MIDI file" aria-label={`Download ${t.title} MIDI file`}><IconDownload width={14} height={14} /></a>
                        )}
                        {isUploads && (
                          <button type="button" className="mini-btn" onClick={() => void removeUpload(t.id)} title="Remove upload" aria-label={`Remove ${t.title}`}>
                            <IconClose width={14} height={14} />
                          </button>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {remaining > 0 && (
                <div className="load-more-row">
                  <button type="button" className="ghost-btn" onClick={() => setLimits({ ...limits, [g.key]: limit + PAGE })}>
                    Show {Math.min(PAGE, remaining)} more ({remaining} left)
                  </button>
                </div>
              )}
              </div>
            </details>
          );
        })}
        {catalogState === 'ready' && !groups.length && <p className="empty-note">No pieces match “{query}”.</p>}
      </div>
    </div>
  );
}
