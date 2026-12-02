import { useRef } from 'react';
import {
  cycleRepeat, next, player, prev, seekTo, setVolume, stop, togglePlay, toggleShuffle, useStore,
} from '../store';
import { useFrame } from '../hooks';
import { formatTime } from '../lib/song';
import {
  IconNext, IconPause, IconPlay, IconPrev, IconRepeat, IconShuffle, IconStop, IconVolume,
} from './Icons';

function SeekBar() {
  const song = useStore((s) => s.song);
  const fill = useRef<HTMLDivElement>(null);
  const cur = useRef<HTMLSpanElement>(null);
  const track = useRef<HTMLDivElement>(null);
  // A ref, not state: pointerup can arrive before React re-renders after pointerdown.
  const dragging = useRef(false);
  const duration = song?.duration ?? 0;

  useFrame((p) => {
    if (dragging.current) return;
    const pct = duration ? Math.min(100, (p / duration) * 100) : 0;
    if (fill.current) fill.current.style.width = `${pct}%`;
    if (cur.current) cur.current.textContent = formatTime(p);
    if (track.current) {
      track.current.setAttribute('aria-valuenow', String(Math.round(p)));
      track.current.setAttribute('aria-valuetext', `${formatTime(p)} of ${formatTime(duration)}`);
    }
  });

  const ratioAt = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (clientX - r.left) / r.width));
  };
  const show = (ratio: number) => {
    if (fill.current) fill.current.style.width = `${ratio * 100}%`;
    if (cur.current) cur.current.textContent = formatTime(ratio * duration);
  };

  return (
    <div className="seek">
      <span ref={cur} className="seek-time">0:00</span>
      <div
        ref={track}
        className={`seek-track${duration ? '' : ' disabled'}`}
        role="slider"
        aria-label="Playback position"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={0}
        aria-valuetext={`0:00 of ${formatTime(duration)}`}
        tabIndex={0}
        onKeyDown={(e) => {
          if (!duration) return;
          const step = e.shiftKey ? 15 : 5;
          if (e.key === 'ArrowRight') seekTo(Math.min(duration, player.position() + step));
          if (e.key === 'ArrowLeft') seekTo(Math.max(0, player.position() - step));
        }}
        onPointerDown={(e) => {
          if (!duration) return;
          try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
          dragging.current = true;
          show(ratioAt(e.clientX));
        }}
        onPointerMove={(e) => {
          if (dragging.current) show(ratioAt(e.clientX));
        }}
        onPointerUp={(e) => {
          if (!dragging.current) return;
          dragging.current = false;
          seekTo(ratioAt(e.clientX) * duration);
        }}
        onPointerCancel={() => { dragging.current = false; }}
      >
        <div className="seek-rail" />
        <div ref={fill} className="seek-fill"><span className="seek-thumb" /></div>
      </div>
      <span className="seek-time">{formatTime(duration)}</span>
    </div>
  );
}

export function Transport() {
  const playState = useStore((s) => s.playState);
  const loadState = useStore((s) => s.loadState);
  const shuffle = useStore((s) => s.shuffle);
  const repeat = useStore((s) => s.repeat);
  const volume = useStore((s) => s.volume);
  const instrumentLoading = useStore((s) => s.instrumentLoading);
  const playing = playState === 'playing';
  const busy = loadState === 'loading' || (!!instrumentLoading && !playing);

  const repeatLabel = repeat === 'all' ? 'Repeat playlist' : repeat === 'one' ? 'Repeat this piece' : 'Repeat off';

  return (
    <div className="transport">
      <div className="transport-buttons">
        <button type="button" className="icon-btn" onClick={() => void prev()} aria-label="Previous piece" title="Previous">
          <IconPrev />
        </button>
        <button
          type="button"
          className={`play-btn${playing ? ' is-playing' : ''}${busy ? ' is-busy' : ''}`}
          onClick={() => void togglePlay()}
          aria-label={playing ? 'Pause' : 'Play'}
          title={playing ? 'Pause (Space)' : 'Play (Space)'}
        >
          {playing ? <IconPause width={24} height={24} /> : <IconPlay width={24} height={24} />}
        </button>
        <button type="button" className="icon-btn" onClick={() => void next()} aria-label="Next piece" title="Next">
          <IconNext />
        </button>
        <button type="button" className="icon-btn" onClick={stop} aria-label="Stop" title="Stop">
          <IconStop />
        </button>
      </div>

      <SeekBar />

      <div className="transport-toggles">
        <button
          type="button"
          className={`icon-btn toggle${shuffle ? ' on' : ''}`}
          onClick={toggleShuffle}
          aria-pressed={shuffle}
          title={shuffle ? 'Shuffle on' : 'Shuffle off'}
          aria-label="Shuffle"
        >
          <IconShuffle />
        </button>
        <button
          type="button"
          className={`icon-btn toggle${repeat !== 'off' ? ' on' : ''}`}
          onClick={cycleRepeat}
          title={repeatLabel}
          aria-label={repeatLabel}
        >
          <IconRepeat />
          {repeat === 'one' && <span className="repeat-one">1</span>}
        </button>
        <label className="volume" title="Volume">
          <IconVolume />
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onChange={(e) => setVolume(parseFloat(e.target.value))}
            aria-label="Volume"
          />
        </label>
      </div>
    </div>
  );
}
