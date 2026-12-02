import { useMemo, useRef } from 'react';
import { useStore } from '../store';
import { useFrame } from '../hooks';
import { dynamicMark, keyLabel } from '../lib/song';

export function Telemetry() {
  const song = useStore((s) => s.song);
  const tempo = useStore((s) => s.tempo);
  const current = useStore((s) => s.current);
  const badge = useRef<HTMLElement>(null);
  const down = useRef<boolean | null>(null);

  const stats = useMemo(() => {
    if (!song || !song.notes.length) return null;
    let min = 127, max = 0;
    for (const n of song.notes) {
      const v = Math.round(n.velocity * 127);
      if (v > 0) { if (v < min) min = v; if (v > max) max = v; }
    }
    const presses = song.pedal.filter((p) => p.down).length;
    return { min, max, presses };
  }, [song]);

  useFrame((t) => {
    let isDown = false;
    if (song) {
      for (const p of song.pedal) { if (p.time <= t) isDown = p.down; else break; }
    }
    if (isDown !== down.current && badge.current) {
      down.current = isDown;
      badge.current.textContent = isDown ? 'Down' : 'Up';
      badge.current.classList.toggle('down', isDown);
    }
  });

  const showKey = song && current?.kind === 'midi';

  return (
    <p className="telemetry">
      <span title="Softest and loudest notes">Dynamics <b>{stats ? `${dynamicMark(stats.min)}–${dynamicMark(stats.max)}` : '—'}</b></span>
      <span title="Sustain pedal (MIDI CC 64)">Pedal <b ref={badge} className="pedal-pill">Up</b></span>
      <span>Tempo <b>{song ? `${Math.round(song.bpm * tempo / 100)} BPM` : '—'}</b></span>
      {showKey && <span>Key <b>{keyLabel(song.keyFifths, song.keyMinor)}</b></span>}
      <span>Notes <b>{song ? song.notes.length.toLocaleString() : '—'}</b></span>
    </p>
  );
}
