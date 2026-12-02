import { CacheStorage, Soundfont, SplendidGrandPiano, getSoundfontNames, type Smplr } from 'smplr';
import { sustainedDurations, type Song } from './song';
import { GRAND_ID, ORIGINAL_ID, gmNameToSoundfont, instrumentById } from './instruments';

export type PlayState = 'stopped' | 'playing' | 'paused';

export interface PlayerEvents {
  onState?: (s: PlayState) => void;
  onEnded?: () => void;
  onInstrumentLoading?: (loading: boolean, label: string) => void;
  onError?: (message: string) => void;
}

const LOOKAHEAD = 0.6; // seconds of audio scheduled ahead of the clock
const TICK_MS = 40;
const END_TAIL = 0.6; // let the last chord ring before moving on

/** Samples are kept in the browser's Cache Storage, so repeat visits start instantly. */
const storage = typeof caches !== 'undefined' ? CacheStorage('mps-samples-v1') : undefined;
/** Grand piano roots every minor third (all velocity layers); in-between keys pitch-shift by one semitone at most. */
const PIANO_NOTES = Array.from({ length: 30 }, (_, i) => 21 + i * 3);

function makeImpulse(ctx: AudioContext, seconds: number, decay: number): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const data = buf.getChannelData(c);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}

/**
 * Plays a Song through sampled instruments (smplr) or a hardware MIDI output, keeping its own
 * clock so the score cursor, keyboard and playlist all read one position.
 */
export class Player {
  readonly ctx: AudioContext;
  private bus: GainNode;
  private master: GainNode;
  private cache = new Map<string, Smplr>();
  private voices = new Map<number, Smplr>(); // program -> instrument; -2 = "all notes"
  private instrumentId = GRAND_ID;
  private loadToken = 0;
  private ready: Promise<void> = Promise.resolve();
  /** True when the song or instrument changed and samples have not been requested yet. */
  private voicesStale = true;

  private song: Song | null = null;
  private sustained: Float32Array<ArrayBufferLike> = new Float32Array(0);
  private rate = 1;
  private state: PlayState = 'stopped';
  private anchorCtx = 0;
  private anchorSong = 0;
  private pausedAt = 0;
  private nextIdx = 0;
  private nextPedal = 0;
  private timer: number | null = null;

  private midiOut: MIDIOutput | null = null;
  blockProgramChange = false;

  constructor(private events: PlayerEvents = {}) {
    this.ctx = new AudioContext({ latencyHint: 'playback' });
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(this.ctx.destination);
    this.bus = this.ctx.createGain();
    this.bus.connect(this.master);
    const hall = this.ctx.createConvolver();
    hall.buffer = makeImpulse(this.ctx, 2.6, 3.2);
    const wet = this.ctx.createGain();
    wet.gain.value = 0.22;
    this.bus.connect(hall).connect(wet).connect(this.master);
  }

  get playState() { return this.state; }
  get currentSong() { return this.song; }
  get usingMidiOut() { return this.midiOut !== null; }

  /** Song position in seconds (score time). */
  position(): number {
    if (this.state !== 'playing') return this.pausedAt;
    return Math.max(0, this.anchorSong + (this.ctx.currentTime - this.anchorCtx) * this.rate);
  }

  setVolume(v: number) {
    this.master.gain.setTargetAtTime(Math.max(0, Math.min(1, v)), this.ctx.currentTime, 0.03);
  }

  private getInstrument(key: string, soundfont?: string): Smplr {
    let inst = this.cache.get(key);
    if (!inst) {
      inst = soundfont
        ? Soundfont(this.ctx, { instrument: soundfont, destination: this.bus, kit: 'MusyngKite', storage })
        : SplendidGrandPiano(this.ctx, {
          destination: this.bus,
          volume: 110,
          storage,
          notesToLoad: { notes: PIANO_NOTES, fallback: 'nearest' },
        });
      this.cache.set(key, inst);
    }
    return inst;
  }

  /** Build the program -> instrument map for the current song and selected instrument. */
  private prepareVoices() {
    this.voicesStale = false;
    const token = ++this.loadToken;
    const id = this.instrumentId;
    const def = instrumentById(id);
    this.voices.clear();
    const loads: Promise<void>[] = [];

    if (id === ORIGINAL_ID && this.song) {
      const known = new Set(getSoundfontNames());
      for (const p of this.song.programs) {
        if (p <= 7) {
          const inst = this.getInstrument(GRAND_ID);
          this.voices.set(p, inst);
          loads.push(inst.ready);
          continue;
        }
        const name = gmNameToSoundfont(this.song.programNames[p] ?? '');
        const sf = known.has(name) ? name : 'acoustic_grand_piano';
        const inst = this.getInstrument(`sf:${sf}`, sf);
        this.voices.set(p, inst);
        loads.push(inst.ready);
      }
    } else {
      const inst = id === GRAND_ID || id === ORIGINAL_ID
        ? this.getInstrument(GRAND_ID)
        : this.getInstrument(`sf:${def.soundfont}`, def.soundfont);
      this.voices.set(-2, inst);
      loads.push(inst.ready);
    }

    const label = id === ORIGINAL_ID ? 'original instrumentation' : def.label;
    this.events.onInstrumentLoading?.(true, label);
    this.ready = Promise.all(loads).then(
      () => { if (token === this.loadToken) this.events.onInstrumentLoading?.(false, label); },
      (e) => {
        if (token === this.loadToken) {
          this.events.onInstrumentLoading?.(false, label);
          this.events.onError?.(`Could not load ${label} samples. Check your connection and try again.`);
        }
        throw e;
      },
    );
    this.ready.catch(() => {});
  }

  /** Choose the instrument without loading samples yet (they load with the first song). */
  selectInstrument(id: string) {
    this.instrumentId = id;
  }

  async setInstrument(id: string) {
    this.instrumentId = id;
    const wasPlaying = this.state === 'playing';
    const pos = this.position();
    if (wasPlaying) this.haltAudio();
    if (this.song) this.prepareVoices();
    if (wasPlaying) {
      this.pausedAt = pos;
      this.state = 'paused';
      await this.play();
    }
    this.sendProgramChange();
  }

  /**
   * `preload: false` defers fetching and decoding samples until the first play,
   * so a page that has only just opened stays responsive.
   */
  setSong(song: Song | null, preload = true) {
    this.stop();
    this.song = song;
    this.sustained = song ? sustainedDurations(song) : new Float32Array(0);
    if (song && preload) this.prepareVoices();
    else this.voicesStale = true;
  }

  /** Start fetching and decoding the current song's samples ahead of the first play. */
  warmUp() {
    if (this.song && this.voicesStale && !this.midiOut) this.prepareVoices();
  }

  async play() {
    if (!this.song || this.state === 'playing') return;
    if (this.ctx.state !== 'running') await this.ctx.resume();
    if (!this.midiOut) {
      if (this.voicesStale) this.prepareVoices();
      try { await this.ready; } catch { return; }
    }
    if (!this.song) return;
    if (this.pausedAt >= this.song.duration) this.pausedAt = 0;
    this.anchorCtx = this.ctx.currentTime + 0.08;
    this.anchorSong = this.pausedAt;
    this.nextIdx = this.findNote(this.pausedAt);
    this.nextPedal = this.findPedal(this.pausedAt);
    this.state = 'playing';
    this.events.onState?.('playing');
    this.tick();
    this.timer = window.setInterval(() => this.tick(), TICK_MS);
  }

  pause() {
    if (this.state !== 'playing') return;
    this.pausedAt = this.position();
    this.haltAudio();
    this.state = 'paused';
    this.events.onState?.('paused');
  }

  stop() {
    this.haltAudio();
    this.pausedAt = 0;
    if (this.state !== 'stopped') {
      this.state = 'stopped';
      this.events.onState?.('stopped');
    }
  }

  seek(t: number) {
    if (!this.song) return;
    const target = Math.max(0, Math.min(t, this.song.duration));
    if (this.state === 'playing') {
      this.haltAudio();
      this.state = 'paused';
      this.pausedAt = target;
      void this.play();
    } else {
      this.pausedAt = target;
      if (this.state === 'stopped' && target > 0) {
        this.state = 'paused';
        this.events.onState?.('paused');
      }
    }
  }

  setRate(rate: number) {
    const pos = this.position();
    this.rate = Math.max(0.25, Math.min(2, rate));
    if (this.state === 'playing') {
      this.haltAudio();
      this.state = 'paused';
      this.pausedAt = pos;
      void this.play();
    }
  }

  setMidiOutput(out: MIDIOutput | null) {
    const wasPlaying = this.state === 'playing';
    const pos = this.position();
    if (wasPlaying) this.haltAudio();
    this.midiOut = out;
    this.sendProgramChange();
    if (wasPlaying) {
      this.state = 'paused';
      this.pausedAt = pos;
      void this.play();
    }
  }

  /** Sound one key (virtual keyboard clicks). */
  async previewNote(midi: number) {
    if (this.ctx.state !== 'running') await this.ctx.resume();
    if (this.midiOut) {
      try {
        this.midiOut.send([0x90, midi, 90]);
        this.midiOut.send([0x80, midi, 0], performance.now() + 400);
      } catch { /* port closed */ }
      return;
    }
    if (!this.voices.size || this.voicesStale) this.prepareVoices();
    const inst = this.voices.get(-2) ?? this.voices.values().next().value;
    inst?.start({ note: midi, velocity: 90, duration: 0.8 });
  }

  private sendProgramChange() {
    if (!this.midiOut || this.blockProgramChange) return;
    const program = instrumentById(this.instrumentId).program;
    if (program === undefined) return;
    try { this.midiOut.send([0xc0, program]); } catch { /* port closed */ }
  }

  private findNote(t: number) {
    const notes = this.song?.notes ?? [];
    let lo = 0, hi = notes.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (notes[mid].time < t) lo = mid + 1; else hi = mid; }
    return lo;
  }

  private findPedal(t: number) {
    const p = this.song?.pedal ?? [];
    let lo = 0, hi = p.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (p[mid].time < t) lo = mid + 1; else hi = mid; }
    return lo;
  }

  private haltAudio() {
    if (this.timer !== null) { clearInterval(this.timer); this.timer = null; }
    for (const inst of new Set(this.voices.values())) inst.stop();
    if (this.midiOut) {
      try { (this.midiOut as MIDIOutput & { clear?: () => void }).clear?.(); } catch { /* not supported */ }
      for (let ch = 0; ch < 16; ch++) {
        try {
          this.midiOut.send([0xb0 | ch, 64, 0]);
          this.midiOut.send([0xb0 | ch, 123, 0]);
        } catch { /* port closed */ }
      }
    }
  }

  private tick() {
    const song = this.song;
    if (!song || this.state !== 'playing') return;
    const now = this.ctx.currentTime;
    const horizon = now + LOOKAHEAD;
    const toCtx = (t: number) => this.anchorCtx + (t - this.anchorSong) / this.rate;
    const notes = song.notes;

    while (this.nextIdx < notes.length) {
      const i = this.nextIdx;
      const n = notes[i];
      const at = toCtx(n.time);
      if (at > horizon) break;
      this.nextIdx++;
      if (at < now - 0.05) continue; // too late to sound; skip rather than smear
      const when = Math.max(at, now);
      if (this.midiOut) {
        const ts = performance.now() + (when - now) * 1000;
        const vel = Math.max(1, Math.round(n.velocity * 127));
        try {
          this.midiOut.send([0x90, n.midi, vel], ts);
          this.midiOut.send([0x80, n.midi, 0], ts + (n.duration / this.rate) * 1000);
        } catch { /* port closed */ }
      } else {
        const inst = this.voices.get(-2) ?? this.voices.get(n.program);
        inst?.start({ note: n.midi, velocity: Math.max(1, Math.round(n.velocity * 127)), time: when, duration: this.sustained[i] / this.rate });
      }
    }

    if (this.midiOut) {
      const pedal = song.pedal;
      while (this.nextPedal < pedal.length) {
        const p = pedal[this.nextPedal];
        const at = toCtx(p.time);
        if (at > horizon) break;
        this.nextPedal++;
        const ts = performance.now() + Math.max(0, at - now) * 1000;
        try { this.midiOut.send([0xb0, 64, p.down ? 127 : 0], ts); } catch { /* port closed */ }
      }
    }

    if (this.position() >= song.duration + END_TAIL) {
      this.haltAudio();
      this.pausedAt = 0;
      this.state = 'stopped';
      this.events.onState?.('stopped');
      this.events.onEnded?.();
    }
  }
}
