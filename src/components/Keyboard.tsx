import { useMemo, useRef } from 'react';
import { player, useStore } from '../store';
import { useFrame } from '../hooks';
import { noteName } from '../lib/song';

const FIRST = 21; // A0
const LAST = 108; // C8
const BLACK = new Set([1, 3, 6, 8, 10]);

interface KeyDef { midi: number; black: boolean; left: number }

function layout(): { keys: KeyDef[]; whites: number } {
  const keys: KeyDef[] = [];
  let white = 0;
  for (let m = FIRST; m <= LAST; m++) {
    const black = BLACK.has(m % 12);
    keys.push({ midi: m, black, left: white });
    if (!black) white++;
  }
  return { keys, whites: white };
}

/** 88-key keyboard that lights the notes sounding at the playhead. */
export function Keyboard() {
  const { keys, whites } = useMemo(layout, []);
  const song = useStore((s) => s.song);
  const els = useRef(new Map<number, HTMLDivElement>());
  const lit = useRef(new Set<number>());
  const readout = useRef<HTMLSpanElement>(null);
  const lastSig = useRef('');

  useFrame((t) => {
    const next = new Set<number>();
    if (song && player.playState !== 'stopped') {
      const notes = song.notes;
      // Notes starting within [t - maxDur, t] can be sounding.
      let lo = 0, hi = notes.length;
      const from = t - song.maxNoteDuration;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (notes[mid].time < from) lo = mid + 1; else hi = mid; }
      for (let i = lo; i < notes.length && notes[i].time <= t; i++) {
        const n = notes[i];
        if (t <= n.time + Math.max(0.12, n.duration)) next.add(n.midi);
      }
    }
    for (const m of lit.current) if (!next.has(m)) els.current.get(m)?.classList.remove('lit');
    for (const m of next) if (!lit.current.has(m)) els.current.get(m)?.classList.add('lit');
    lit.current = next;
    const sig = next.size ? [...next].sort((a, b) => a - b).map(noteName).join('  ') : '—';
    if (sig !== lastSig.current && readout.current) {
      lastSig.current = sig;
      readout.current.textContent = sig;
    }
  });

  const press = (midi: number, el: HTMLDivElement) => {
    el.classList.add('pressed');
    void player.previewNote(midi);
  };
  const release = (el: HTMLDivElement) => el.classList.remove('pressed');

  return (
    <div className="keyboard-wrap">
      <div className="keyboard-head">
        <span className="kb-title">88-Key Piano · A0–C8</span>
        <span className="kb-notes">Sounding: <span ref={readout}>—</span></span>
      </div>
      <div className="keyboard-scroll">
        <div className="keyboard" role="group" aria-label="Piano keyboard">
          {keys.map((k) => (
            <div
              key={k.midi}
              ref={(el) => { if (el) els.current.set(k.midi, el); }}
              className={k.black ? 'key black' : 'key white'}
              style={k.black ? { left: `calc(${(k.left / whites) * 100}% - var(--black-w) / 2)` } : undefined}
              title={noteName(k.midi)}
              onPointerDown={(e) => { e.stopPropagation(); press(k.midi, e.currentTarget); }}
              onPointerUp={(e) => release(e.currentTarget)}
              onPointerLeave={(e) => release(e.currentTarget)}
            >
              {!k.black && k.midi % 12 === 0 && <span className="key-label">C{k.midi / 12 - 1}</span>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
