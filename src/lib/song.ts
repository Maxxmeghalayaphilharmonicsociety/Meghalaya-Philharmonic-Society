import { Midi } from '@tonejs/midi';

/** One playable note, in seconds (score time, before any tempo scaling). */
export interface SongNote {
  midi: number;
  time: number;
  duration: number;
  /** 0–1 */
  velocity: number;
  /** General MIDI program (0–127); -1 for percussion. */
  program: number;
  /** Position on the 16th-note grid used for the generated score. */
  ticks: number;
  durationTicks: number;
}

export interface PedalEvent {
  time: number;
  down: boolean;
}

export interface Song {
  notes: SongNote[];
  pedal: PedalEvent[];
  duration: number;
  bpm: number;
  ppq: number;
  timeSignature: [number, number];
  /** Circle-of-fifths position, -7..7 */
  keyFifths: number;
  keyMinor: boolean;
  /** Distinct GM programs used (percussion excluded). */
  programs: number[];
  /** General MIDI instrument name for each program. */
  programNames: Record<number, string>;
  ticksToSeconds: (ticks: number) => number;
  /** Longest note, used to bound "active note" searches. */
  maxNoteDuration: number;
}

const KEY_TO_FIFTHS: Record<string, number> = {
  Cb: -7, Gb: -6, Db: -5, Ab: -4, Eb: -3, Bb: -2, F: -1, C: 0,
  G: 1, D: 2, A: 3, E: 4, B: 5, 'F#': 6, 'C#': 7,
};

const MAJOR_BY_FIFTHS = ['C♭', 'G♭', 'D♭', 'A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯'];
const MINOR_BY_FIFTHS = ['A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯', 'G♯', 'D♯', 'A♯'];

export function keyLabel(fifths: number, minor: boolean): string {
  const f = Math.max(-7, Math.min(7, fifths));
  const name = (minor ? MINOR_BY_FIFTHS : MAJOR_BY_FIFTHS)[f + 7];
  const acc = f === 0 ? '' : f > 0 ? ` · ${f}♯` : ` · ${-f}♭`;
  return `${name} ${minor ? 'minor' : 'major'}${acc}`;
}

/** Parse a Standard MIDI File into a Song. */
export function songFromMidi(buffer: ArrayBuffer): Song {
  const midi = new Midi(buffer);
  const header = midi.header;
  const notes: SongNote[] = [];
  const pedal: PedalEvent[] = [];
  const programs = new Set<number>();
  const programNames: Record<number, string> = {};

  for (const track of midi.tracks) {
    const percussion = track.instrument.percussion;
    const program = percussion ? -1 : track.instrument.number;
    if (track.notes.length && !percussion) {
      programs.add(program);
      programNames[program] = track.instrument.name;
    }
    for (const n of track.notes) {
      notes.push({
        midi: n.midi,
        time: n.time,
        duration: Math.max(0.02, n.duration),
        velocity: n.velocity,
        program,
        ticks: n.ticks,
        durationTicks: n.durationTicks,
      });
    }
    for (const cc of track.controlChanges[64] ?? []) {
      pedal.push({ time: cc.time, down: cc.value >= 0.5 });
    }
  }

  notes.sort((a, b) => a.time - b.time || a.midi - b.midi);
  pedal.sort((a, b) => a.time - b.time);

  const ts = header.timeSignatures[0]?.timeSignature;
  let timeSignature: [number, number] = ts && ts[0] > 0 && ts[1] > 0 ? [ts[0], ts[1]] : [4, 4];
  // Our score grid is 16th notes; fall back to 4/4 for meters it cannot express.
  if (!Number.isInteger((timeSignature[0] * 16) / timeSignature[1])) timeSignature = [4, 4];

  const ks = header.keySignatures[0];
  const keyFifths = ks ? (KEY_TO_FIFTHS[ks.key] ?? 0) : 0;
  const keyMinor = ks?.scale === 'minor';

  const lastEnd = notes.reduce((m, n) => Math.max(m, n.time + n.duration), 0);

  return {
    notes,
    pedal,
    duration: Math.max(lastEnd, midi.duration),
    bpm: Math.round(header.tempos[0]?.bpm ?? 120),
    ppq: header.ppq || 480,
    timeSignature,
    keyFifths,
    keyMinor,
    programs: [...programs].sort((a, b) => a - b),
    programNames,
    ticksToSeconds: (t) => header.ticksToSeconds(t),
    maxNoteDuration: notes.reduce((m, n) => Math.max(m, n.duration), 0),
  };
}

/**
 * Note-off times as a pianist hears them: while the sustain pedal (CC64) is down,
 * releases wait for the pedal to lift. A repeated key cuts its previous sounding note.
 */
export function sustainedDurations(song: Song): Float32Array<ArrayBufferLike> {
  const out = new Float32Array(song.notes.length);
  const ups = song.pedal;
  const lastByPitch = new Map<number, number>();

  const pedalDownAt = (t: number) => {
    let lo = 0, hi = ups.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (ups[mid].time <= t) lo = mid + 1; else hi = mid; }
    return lo > 0 && ups[lo - 1].down ? lo : -1;
  };

  song.notes.forEach((n, i) => {
    let end = n.time + n.duration;
    const idx = pedalDownAt(end);
    if (idx >= 0) {
      let j = idx;
      while (j < ups.length && ups[j].down) j++;
      end = j < ups.length ? Math.max(end, ups[j].time) : Math.max(end, song.duration);
    }
    out[i] = end - n.time;
    const prev = lastByPitch.get(n.midi);
    if (prev !== undefined) {
      const p = song.notes[prev];
      if (p.time + out[prev] > n.time) out[prev] = Math.max(0.03, n.time - p.time);
    }
    lastByPitch.set(n.midi, i);
  });
  return out;
}

/** Velocity (0–127) to a dynamic marking. */
export function dynamicMark(v: number): string {
  if (v < 35) return 'pp';
  if (v < 55) return 'p';
  if (v < 75) return 'mp';
  if (v < 95) return 'mf';
  if (v < 115) return 'f';
  return 'ff';
}

const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export function noteName(midi: number): string {
  return `${NOTE_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
}

export function formatTime(sec: number): string {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}
