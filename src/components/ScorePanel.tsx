import { useEffect, useRef, useState } from 'react';
import type { ScoreController } from '../lib/score';
import { onScoreEngineWanted, registerScore, useStore } from '../store';
import { useFrame } from '../hooks';
import { IconChevron, IconDownload, IconZoom } from './Icons';

interface PageInfo { from: number; to: number; total: number; index: number; count: number }

/**
 * The score as a book: one page at a time that turns by itself as the music plays.
 * While paused, the reader can leaf back and forth (buttons, arrow keys or a swipe).
 */
export function ScorePanel() {
  const host = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const ctrl = useRef<ScoreController | null>(null);
  const scoreState = useStore((s) => s.scoreState);
  const current = useStore((s) => s.current);
  const scoreXml = useStore((s) => s.scoreXml);
  const playing = useStore((s) => s.playState === 'playing');
  const [page, setPage] = useState<PageInfo | null>(null);
  const [zoom, setZoom] = useState(() => (window.innerWidth < 700 ? 0.6 : 0.8));
  const swipe = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    let disposed = false;
    let started = false;
    let cleanup = () => {};
    // The notation engine is large: fetch it when the score nears the screen or playback starts.
    const start = () => {
      if (started) return;
      started = true;
      io.disconnect();
      void import('../lib/score').then(({ ScoreController }) => {
        if (disposed || !host.current || !scroller.current) return;
        const c = new ScoreController(host.current, scroller.current);
        c.osmd.zoom = zoom;
        c.onPage = (from, to, total) => setPage({ from, to, total, index: c.pageIndex, count: c.pageCount });
        ctrl.current = c;
        let w = host.current.clientWidth;
        const ro = new ResizeObserver(() => {
          const nw = host.current?.clientWidth ?? w;
          if (Math.abs(nw - w) > 40) { w = nw; c.relayout(); }
        });
        ro.observe(host.current);
        registerScore(c);
        cleanup = () => { ro.disconnect(); registerScore(null); c.clear(); ctrl.current = null; };
      });
    };
    const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) start(); }, { rootMargin: '400px 0px' });
    if (scroller.current) io.observe(scroller.current);
    onScoreEngineWanted(start);
    return () => { disposed = true; io.disconnect(); onScoreEngineWanted(null); cleanup(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { if (scoreState === 'loading') setPage(null); }, [scoreState]);

  useFrame((p) => { ctrl.current?.update(p); });

  const canTurn = !playing && !!page && page.count > 1;
  const turn = (dir: 1 | -1) => { if (canTurn) ctrl.current?.browse(dir); };

  // Arrow keys / Page Up-Down leaf through the score while paused.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input, select, textarea, [contenteditable], [role="slider"], [role="listbox"]')) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') { if (canTurn) { e.preventDefault(); ctrl.current?.browse(1); } }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { if (canTurn) { e.preventDefault(); ctrl.current?.browse(-1); } }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canTurn]);

  const changeZoom = (d: number) => {
    const z = Math.min(1.3, Math.max(0.4, Math.round((zoom + d) * 100) / 100));
    setZoom(z);
    ctrl.current?.setZoom(z);
  };

  const download = () => {
    if (!scoreXml || !current) return;
    const blob = new Blob([scoreXml], { type: 'application/vnd.recordare.musicxml+xml' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${current.title.replace(/[\/:*?"<>|]+/g, '').slice(0, 80) || 'score'}.musicxml`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  const transcribed = current?.kind === 'midi';
  const meta = page
    ? page.count > 1 ? `Page ${page.index + 1} of ${page.count} · bars ${page.from}–${page.to}` : `${page.total} bars`
    : scoreState === 'loading' ? 'Engraving…' : ' ';
  const foot = !current
    ? 'Choose a piece and its score appears here.'
    : transcribed
      ? 'Transcribed from MIDI · live performances show approximate rhythms'
      : 'Engraved from MusicXML';
  const turnHint = playing ? 'Pages turn by themselves while playing. Pause to leaf through.' : undefined;

  return (
    <section className="score-book" aria-label="Sheet music">
      <header className="book-head">
        <span className="book-meta" aria-live="polite">{meta}</span>
        <span className="book-tools">
          <button type="button" className="icon-btn small" onClick={() => changeZoom(-0.1)} title="Smaller notes" aria-label="Zoom out"><IconZoom out /></button>
          <button type="button" className="icon-btn small" onClick={() => changeZoom(0.1)} title="Larger notes" aria-label="Zoom in"><IconZoom /></button>
          <button type="button" className="icon-btn small" onClick={download} disabled={!scoreXml} title="Download MusicXML (opens in MuseScore, Finale, Sibelius, Dorico)" aria-label="Download MusicXML"><IconDownload /></button>
        </span>
      </header>

      <div className="book">
        <button
          type="button"
          className="page-turn prev"
          onClick={() => turn(-1)}
          disabled={!canTurn || page!.index <= 0}
          aria-label="Previous page"
          title={turnHint ?? 'Previous page (←)'}
        ><IconChevron dir="left" /></button>

        <div
          ref={scroller}
          className="book-page"
          onPointerDown={(e) => { swipe.current = { x: e.clientX, y: e.clientY }; }}
          onPointerUp={(e) => {
            const s0 = swipe.current;
            swipe.current = null;
            if (!s0) return;
            const dx = e.clientX - s0.x, dy = e.clientY - s0.y;
            if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) turn(dx < 0 ? 1 : -1);
          }}
        >
          <div ref={host} className="score-host" />
          <div className={`score-overlay${scoreState === 'loading' ? ' show' : ''}`} aria-hidden={scoreState !== 'loading'}>
            <span className="spinner" />Engraving score…
          </div>
          {scoreState === 'error' && (
            <div className="score-overlay show muted">The score could not be drawn for this file. Playback is unaffected.</div>
          )}
          {scoreState === 'idle' && !current && (
            <div className="score-overlay show muted score-empty">
              <span className="score-empty-clef" aria-hidden>𝄞</span>
              Choose a piece to see its score.
            </div>
          )}
        </div>

        <button
          type="button"
          className="page-turn next"
          onClick={() => turn(1)}
          disabled={!canTurn || page!.index >= page!.count - 1}
          aria-label="Next page"
          title={turnHint ?? 'Next page (→)'}
        ><IconChevron /></button>
      </div>
      <p className="book-foot">{foot}</p>
    </section>
  );
}
