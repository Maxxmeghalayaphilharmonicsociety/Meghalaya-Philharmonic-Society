import { useEffect, useRef, useState } from 'react';
import { player, useStore } from './store';

/** Run `cb(position)` every animation frame while playing (and once whenever playback state changes). */
export function useFrame(cb: (position: number) => void) {
  const playState = useStore((s) => s.playState);
  const song = useStore((s) => s.song);
  const seekTick = useStore((s) => s.seekTick);
  const ref = useRef(cb);
  ref.current = cb;
  useEffect(() => {
    ref.current(player.position());
    if (playState !== 'playing') return;
    let raf = 0;
    const loop = () => {
      ref.current(player.position());
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playState, song, seekTick]);
}

/** Playback position as React state, throttled for text readouts. */
export function usePosition(intervalMs = 250): number {
  const [pos, setPos] = useState(0);
  const last = useRef(0);
  useFrame((p) => {
    const now = performance.now();
    if (now - last.current >= intervalMs || p === 0) {
      last.current = now;
      setPos(p);
    }
  });
  return pos;
}
