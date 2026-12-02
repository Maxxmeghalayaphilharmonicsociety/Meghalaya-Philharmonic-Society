import { useEffect, useRef } from 'react';
import {
  dismissMessages, initCatalog, next, player, prev, seekTo, togglePlay, useStore,
} from './store';
import { Transport } from './components/Transport';
import { SettingsBar } from './components/SettingsBar';
import { ScorePanel } from './components/ScorePanel';
import { DropOverlay, PlaylistMenu, useFileDrop } from './components/QueuePanel';
import { Keyboard } from './components/Keyboard';
import { Telemetry } from './components/Telemetry';
import { Companions } from './components/Companions';
import { Catalog } from './components/Catalog';
import { IconClose } from './components/Icons';

const BOARD = [
  { role: 'President', name: 'Lenar Phawa' },
  { role: 'Vice President', name: 'Dolrich G Momin' },
  { role: 'General Secretary', name: 'Dr. Marc Nongmaithem' },
  { role: 'Treasurer', name: 'A J Momin' },
  { role: 'Advisor', name: 'Prof. Aribam Uttam Sharma' },
];

function MovementHeader({ numeral, title }: { numeral: string; title: string }) {
  return (
    <div className="movement-header">
      <span className="movement-numeral">{numeral}</span>
      <h2>{title}</h2>
      <div className="gilded-divider" />
    </div>
  );
}

function NowPlaying() {
  const current = useStore((s) => s.current);
  const kicker = current ? [current.categoryLabel, current.bwv].filter(Boolean).join(' · ') : 'Now playing';
  const title = current ? current.title : 'Choose a piece or collection to begin';
  return (
    <div className="now-text" aria-live="polite">
      <div className="now-kicker" title={kicker}>{kicker}</div>
      {/* Keyed so a new title fades in instead of jumping. */}
      <h3 key={title} className="now-title" title={title}>{title}</h3>
      <div className="now-composer">{current?.composer || ' '}</div>
    </div>
  );
}

function Sanctum() {
  const drop = useFileDrop();
  return (
    <div className="sanctum" {...drop.handlers}>
      <div className="now-playing">
        <NowPlaying />
        <PlaylistMenu />
      </div>
      <Transport />
      <SettingsBar />
      <ScorePanel />
      <Keyboard />
      <Telemetry />
      {drop.dragging && <DropOverlay />}
    </div>
  );
}

function Toasts() {
  const error = useStore((s) => s.error);
  const notice = useStore((s) => s.notice);
  useEffect(() => {
    if (!notice || error) return;
    const t = setTimeout(dismissMessages, 4500);
    return () => clearTimeout(t);
  }, [notice, error]);
  const msg = error ?? notice;
  if (!msg) return null;
  return (
    <div className={`toast${error ? ' error' : ''}`} role={error ? 'alert' : 'status'}>
      <span>{msg}</span>
      <button type="button" onClick={dismissMessages} aria-label="Dismiss"><IconClose width={14} height={14} /></button>
    </div>
  );
}

/** OS media keys, lock-screen controls and the tab title. */
function useMediaSession() {
  const current = useStore((s) => s.current);
  const playState = useStore((s) => s.playState);
  useEffect(() => {
    const base = 'Meghalaya Philharmonic Society';
    document.title = current && playState === 'playing' ? `▶ ${current.title} · ${base}` : `${base} | Bach Sanctum & Musical Archive`;
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = current
      ? new MediaMetadata({ title: current.title, artist: current.composer || current.categoryLabel, album: 'Meghalaya Philharmonic Society', artwork: [{ src: '/emblem-512.png', sizes: '512x512', type: 'image/png' }] })
      : null;
    navigator.mediaSession.playbackState = playState === 'playing' ? 'playing' : 'paused';
  }, [current, playState]);
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    ms.setActionHandler('play', () => void togglePlay());
    ms.setActionHandler('pause', () => player.pause());
    ms.setActionHandler('nexttrack', () => void next());
    ms.setActionHandler('previoustrack', () => void prev());
    ms.setActionHandler('seekto', (d) => { if (d.seekTime != null) seekTo(d.seekTime); });
  }, []);
}

/**
 * Instrument samples are decoded as soon as the visitor moves, scrolls or taps, so the
 * first press of play is quick without weighing down the page's first seconds.
 */
function useAudioWarmUp() {
  useEffect(() => {
    const events = ['pointerdown', 'pointermove', 'keydown', 'touchstart', 'wheel', 'scroll'] as const;
    const warm = () => {
      player.warmUp();
      if (player.currentSong) events.forEach((e) => window.removeEventListener(e, warm));
    };
    events.forEach((e) => window.addEventListener(e, warm, { passive: true }));
    return () => events.forEach((e) => window.removeEventListener(e, warm));
  }, []);
}

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input, select, textarea, [contenteditable], [role="slider"]')) return;
      if (e.code === 'Space' && !el.closest('button, a')) { e.preventDefault(); void togglePlay(); }
      else if (e.key === 'N' && e.shiftKey) void next();
      else if (e.key === 'P' && e.shiftKey) void prev();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

export default function App() {
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void initCatalog();
  }, []);
  useMediaSession();
  useShortcuts();
  useAudioWarmUp();

  return (
    <>
      <nav className="royal-nav" aria-label="Main">
        <div className="nav-inner">
          <a href="#top" className="brand-crest">
            <img src="/emblem-32.png" srcSet="/emblem-32.png 1x, /emblem-180.png 3x" alt="" width={26} height={26} />
            <span>Meghalaya Philharmonic Society</span>
          </a>
          <div className="nav-links">
            <a href="#sanctum">Piano Sanctum</a>
            <a href="#catalog">MIDI Catalogs</a>
            <a href="#companion">Scores &amp; Recordings</a>
            <a href="#collegium">Governing Body</a>
          </div>
        </div>
      </nav>

      <header id="top" className="cathedral-hero">
        <div className="society-logo-wrap">
          <img src="/emblem.png" srcSet="/emblem.png 300w, /emblem-512.png 512w" sizes="150px" alt="Meghalaya Philharmonic Society emblem" className="society-logo" width={150} height={150} fetchPriority="high" />
        </div>
        <div className="music-is-life">Music is Life · Musica Est Vita · Shillong, Meghalaya</div>
        <h1 className="palace-title">Meghalaya Philharmonic Society</h1>
        <p className="hero-motto">
          A Baroque sanctuary uniting Johann Sebastian Bach's works with curated competition piano recordings, rich in
          expressive dynamics and sustain-pedal nuance, alongside live scores and orchestral training for young musicians in Meghalaya.
        </p>
        <div className="hero-actions">
          <a className="royal-btn hero-btn" href="#sanctum">Enter the Sanctum</a>
          <a className="ghost-btn hero-btn" href="#catalog">Browse the Archive</a>
        </div>
      </header>

      <main id="main">
        <section id="sanctum">
          <MovementHeader numeral="Movement I · The Sanctum" title="Expressive Piano & Living Score" />
          <Sanctum />
        </section>

        <section id="catalog">
          <MovementHeader numeral="Movement II · The Archive" title="Repertoire & Playlists" />
          <Catalog />
        </section>

        <section id="companion">
          <MovementHeader numeral="Interlude · Scores & Recordings" title="Editions & Performances" />
          <Companions />
        </section>

        <section id="collegium">
          <MovementHeader numeral="Movement III · Collegium Musicum" title="Governing Body & Society Mandate" />
          <div className="collegium">
            <p className="mandate">
              Founded in Shillong to foster the appreciation, training, and performance of classical, traditional, and
              orchestral music across Meghalaya, equipping music educators and young talents with open digital scores,
              expressive MIDI study tools, and ensemble mentorship.
            </p>
            <div className="board-grid">
              {BOARD.map((m) => (
                <div key={m.role} className="member-card">
                  <div className="member-role">{m.role}</div>
                  <h3 className="member-name">{m.name}</h3>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="palace-footer">
        <p><strong>Meghalaya Philharmonic Society</strong> · Head Office: B7F NEIGRIHMS, Shillong – 793018, East Khasi Hills District, Meghalaya</p>
        <p className="footer-sub">Dedicated to Classical Music Education, Digital Pedagogy &amp; the Works of Johann Sebastian Bach</p>
      </footer>

      <Toasts />
    </>
  );
}
