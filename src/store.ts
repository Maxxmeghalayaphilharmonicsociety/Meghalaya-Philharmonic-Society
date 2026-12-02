import { create } from 'zustand';
import { get as idbGet, set as idbSet, del as idbDel } from 'idb-keyval';
import { Player, type PlayState } from './lib/player';
import type { ScoreController } from './lib/score';
import { songFromMidi, type Song } from './lib/song';
import { songToMusicXml } from './lib/musicxml';
import {
  UPLOADS_CATEGORY, buildCatalogTracks, categoryLabel, kindFromFileName, trackUrl, type Track,
} from './lib/catalog';
import { GRAND_ID } from './lib/instruments';

export type Repeat = 'all' | 'one' | 'off';
export type LoadState = 'idle' | 'loading' | 'ready' | 'error';

interface UploadMeta {
  id: string;
  fileName: string;
  kind: Track['kind'];
  addedAt: number;
}

interface State {
  catalog: Track[];
  catalogState: LoadState;
  uploads: Track[];

  queue: Track[];
  baseQueue: Track[];
  index: number;
  queueLabel: string;
  shuffle: boolean;
  repeat: Repeat;

  current: Track | null;
  song: Song | null;
  loadState: LoadState;
  scoreState: LoadState;
  scoreXml: string | null;
  error: string | null;
  notice: string | null;

  playState: PlayState;
  instrumentId: string;
  instrumentLoading: string | null;
  tempo: number;
  volume: number;

  midiOutputs: { id: string; name: string }[];
  outputId: string;
  midiStatus: string;
  blockProgramChange: boolean;
  /** Bumped on every seek so paused views refresh. */
  seekTick: number;
}

const UPLOADS_KEY = 'mps-uploads-v1';
const PREFS_KEY = 'mps-prefs-v1';

export const useStore = create<State>(() => {
  let prefs: Partial<State> = {};
  try { prefs = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); } catch { /* ignore */ }
  return {
    catalog: [],
    catalogState: 'idle',
    uploads: [],
    queue: [],
    baseQueue: [],
    index: -1,
    queueLabel: '',
    shuffle: false,
    repeat: prefs.repeat ?? 'all',
    current: null,
    song: null,
    loadState: 'idle',
    scoreState: 'idle',
    scoreXml: null,
    error: null,
    notice: null,
    playState: 'stopped',
    instrumentId: prefs.instrumentId ?? GRAND_ID,
    instrumentLoading: null,
    tempo: 100,
    volume: prefs.volume ?? 0.85,
    midiOutputs: [],
    outputId: '',
    midiStatus: '',
    blockProgramChange: false,
    seekTick: 0,
  };
});

const set = useStore.setState;
const get = useStore.getState;

function savePrefs() {
  const { instrumentId, volume, repeat } = get();
  localStorage.setItem(PREFS_KEY, JSON.stringify({ instrumentId, volume, repeat }));
}

export const player = new Player({
  onState: (s) => set({ playState: s }),
  onEnded: () => { void next(true); },
  onInstrumentLoading: (loading, label) => set({ instrumentLoading: loading ? label : null }),
  onError: (message) => set({ error: message }),
});
player.selectInstrument(get().instrumentId);
player.setVolume(get().volume);

let score: ScoreController | null = null;
let scoreRegistered: () => void = () => {};
/** Resolves once the (lazily loaded) score viewer has mounted. */
const scoreReady = new Promise<void>((r) => { scoreRegistered = r; });
export function registerScore(s: ScoreController | null) {
  score = s;
  if (s) { scoreRegistered(); void drawPendingScore(); }
}

/*
 * The notation engine is the heaviest part of the site, so it loads only when the score
 * scrolls near the screen or someone starts playing. Until then the current piece's score
 * waits here and is drawn as soon as the engine arrives.
 */
let pendingScore: { token: number; content: string | Blob; toSeconds?: (w: number) => number } | null = null;
let engineWanted = false;
let engineListener: (() => void) | null = null;
export function onScoreEngineWanted(cb: (() => void) | null) {
  engineListener = cb;
  if (cb && engineWanted) cb();
}
function wantScoreEngine() {
  engineWanted = true;
  engineListener?.();
}
async function drawPendingScore() {
  const p = pendingScore;
  pendingScore = null;
  if (!p || !score || p.token !== loadToken) return;
  try {
    await nextFrame();
    if (p.token !== loadToken) return;
    await score.load(p.content, p.toSeconds);
    if (p.token === loadToken) set({ scoreState: 'ready' });
  } catch (e) {
    console.error('Score rendering failed', e);
    if (p.token === loadToken) set({ scoreState: 'error' });
  }
}
export function getScore() { return score; }

// A timer, not requestAnimationFrame: rAF never fires in a background tab, which would stall the playlist.
const nextFrame = () => new Promise((r) => setTimeout(r, 30));

function shuffled<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ---------- Catalog & uploads ---------- */

export async function initCatalog() {
  set({ catalogState: 'loading' });
  try {
    const res = await fetch('catalog.json');
    if (!res.ok) throw new Error(`catalog.json: ${res.status}`);
    const raw = await res.json();
    set({ catalog: buildCatalogTracks(raw), catalogState: 'ready' });
  } catch {
    set({ catalogState: 'error' });
  }
  const uploadsRestored = restoreUploads();
  const { catalog, current } = get();
  if (!current && catalog.length) {
    const first = [...catalog].sort((a, b) => a.bwvNum - b.bwvNum || a.order - b.order);
    const bach = first.filter((t) => t.category === first[0].category);
    playQueue(bach, 0, categoryLabel(first[0].category), false);
  }
  await uploadsRestored;
}

function uploadTrack(meta: UploadMeta, order: number): Track {
  const base = meta.fileName.replace(/\.(midi?|kar|musicxml|xml|mxl)$/i, '').replace(/[_]+/g, ' ').trim();
  return {
    id: meta.id,
    title: base || meta.fileName,
    composer: meta.kind === 'musicxml' ? 'Uploaded MusicXML' : 'Uploaded MIDI',
    category: UPLOADS_CATEGORY,
    categoryLabel: categoryLabel(UPLOADS_CATEGORY),
    bwv: '',
    bwvNum: Number.MAX_SAFE_INTEGER,
    order,
    kind: meta.kind,
    source: 'upload',
    fileName: meta.fileName,
    search: `${base} ${meta.fileName}`.toLowerCase(),
  };
}

async function restoreUploads() {
  try {
    const metas: UploadMeta[] = (await idbGet(UPLOADS_KEY)) ?? [];
    set({ uploads: metas.map(uploadTrack) });
  } catch { /* storage unavailable (private mode) */ }
}

async function saveUploadMetas(tracks: Track[]) {
  const metas: UploadMeta[] = tracks.map((t, i) => ({ id: t.id, fileName: t.fileName ?? t.title, kind: t.kind, addedAt: i }));
  try { await idbSet(UPLOADS_KEY, metas); } catch { /* storage unavailable */ }
}

const memoryBlobs = new Map<string, Blob>();

export async function addUploads(files: FileList | File[]) {
  const list = [...files];
  const accepted = list.filter((f) => kindFromFileName(f.name));
  const rejected = list.length - accepted.length;
  if (!accepted.length) {
    set({ notice: 'Only MIDI (.mid, .midi) and MusicXML (.musicxml, .xml, .mxl) files can be added.' });
    return;
  }
  const existing = get().uploads;
  const added: Track[] = [];
  for (const f of accepted) {
    const id = `upload:${crypto.randomUUID()}`;
    memoryBlobs.set(id, f);
    try { await idbSet(id, f); } catch { /* keep in memory only */ }
    added.push(uploadTrack({ id, fileName: f.name, kind: kindFromFileName(f.name)!, addedAt: Date.now() }, existing.length + added.length));
  }
  const uploads = [...existing, ...added];
  set({
    uploads,
    notice: `Added ${added.length} file${added.length > 1 ? 's' : ''} to My Uploads${rejected ? ` (${rejected} unsupported file${rejected > 1 ? 's' : ''} skipped)` : ''}.`,
  });
  await saveUploadMetas(uploads);
  playQueue(uploads, existing.length, 'My Uploads');
}

export async function removeUpload(id: string) {
  const uploads = get().uploads.filter((t) => t.id !== id);
  set({ uploads });
  memoryBlobs.delete(id);
  try { await idbDel(id); } catch { /* ignore */ }
  await saveUploadMetas(uploads);
  const { queue, index, current } = get();
  const qi = queue.findIndex((t) => t.id === id);
  if (qi >= 0 && current?.id !== id) {
    set({ queue: queue.filter((t) => t.id !== id), baseQueue: get().baseQueue.filter((t) => t.id !== id), index: qi < index ? index - 1 : index });
  }
}

async function trackBytes(track: Track): Promise<Blob> {
  if (track.source === 'catalog' && track.path) {
    const res = await fetch(trackUrl(track.path));
    if (!res.ok) throw new Error(`Could not download this file (${res.status}).`);
    return res.blob();
  }
  const blob = memoryBlobs.get(track.id) ?? (await idbGet(track.id));
  if (!blob) throw new Error('This upload is no longer stored in your browser. Please add it again.');
  return blob as Blob;
}

/* ---------- Loading & transport ---------- */

let loadToken = 0;
let skipTimer: number | undefined;

async function loadTrack(track: Track, autoplay: boolean) {
  const token = ++loadToken;
  clearTimeout(skipTimer);
  player.setSong(null);
  set({ current: track, song: null, loadState: 'loading', scoreState: 'loading', scoreXml: null, error: null });
  try {
    const blob = await trackBytes(track);
    if (token !== loadToken) return;

    let song: Song | null = null;
    let content: string | Blob;
    let toSeconds: ((w: number) => number) | undefined;

    if (track.kind === 'midi') {
      song = songFromMidi(await blob.arrayBuffer());
      const tr = songToMusicXml(song, track.title);
      content = tr.xml;
      toSeconds = (w) => tr.secondsAt16th(w * 16);
      set({ scoreXml: tr.xml });
      if (autoplay) {
        // Audio does not wait for the score when the listener is waiting to hear it.
        player.setSong(song);
        set({ song, loadState: 'ready' });
      }
    } else {
      const lower = (track.fileName ?? track.path ?? '').toLowerCase();
      content = lower.endsWith('.mxl') ? blob : await blob.text();
      if (typeof content === 'string') set({ scoreXml: content });
    }

    if (autoplay) wantScoreEngine();
    if (!score && song) {
      // Engine not loaded yet: the piece is playable now and its score is drawn when the engine arrives.
      pendingScore = { token, content, toSeconds };
      if (!autoplay) { player.setSong(song, false); set({ song, loadState: 'ready' }); }
      if (autoplay && token === loadToken) await player.play();
      return;
    }
    if (!score) {
      wantScoreEngine();
      await Promise.race([scoreReady, new Promise((r) => setTimeout(r, 8000))]);
    }
    if (token !== loadToken) return;
    if (score) {
      await nextFrame();
      if (token !== loadToken) return;
      try {
        await score.load(content, toSeconds);
        if (token !== loadToken) return;
        set({ scoreState: 'ready' });
        if (song && !autoplay) {
          // Not playing yet: samples are fetched on the first press of play.
          player.setSong(song, false);
          set({ song, loadState: 'ready' });
        } else if (!song) {
          song = score.extractSong();
          if (!song.notes.length) throw new Error('This MusicXML file has no playable notes.');
          player.setSong(song);
          set({ song, loadState: 'ready' });
        }
      } catch (e) {
        console.error('Score rendering failed', e);
        if (token !== loadToken) return;
        set({ scoreState: 'error' });
        if (!song) throw e;
        if (!autoplay) { player.setSong(song, false); set({ song, loadState: 'ready' }); }
      }
    } else if (!song) {
      throw new Error('The score viewer is not ready yet.');
    } else {
      set({ scoreState: 'idle' });
      if (!autoplay) { player.setSong(song); set({ song, loadState: 'ready' }); }
    }

    if (autoplay && token === loadToken) await player.play();
  } catch (e) {
    if (token !== loadToken) return;
    const msg = e instanceof Error ? e.message : String(e);
    set({ loadState: 'error', scoreState: 'error', error: `Could not open "${track.title}": ${msg}` });
    // Keep a playlist moving past a broken file.
    if (autoplay && get().queue.length > 1) skipTimer = window.setTimeout(() => void next(true), 2500);
  }
}

export function playQueue(list: Track[], start: number, label: string, autoplay = true) {
  if (!list.length) return;
  const startTrack = list[Math.max(0, Math.min(start, list.length - 1))];
  const { shuffle } = get();
  const queue = shuffle ? [startTrack, ...shuffled(list.filter((t) => t !== startTrack))] : [...list];
  set({ baseQueue: [...list], queue, index: shuffle ? 0 : list.indexOf(startTrack), queueLabel: label });
  void loadTrack(startTrack, autoplay);
}

export function playQueueShuffled(list: Track[], label: string) {
  if (!list.length) return;
  set({ shuffle: true });
  playQueue(list, Math.floor(Math.random() * list.length), label);
}

export function jumpTo(index: number) {
  const { queue } = get();
  if (!queue[index]) return;
  set({ index });
  void loadTrack(queue[index], true);
}

export async function next(auto = false) {
  const { queue, index, repeat } = get();
  if (auto && repeat === 'one' && get().current) {
    player.seek(0);
    await player.play();
    return;
  }
  if (!queue.length) return;
  let i = index + 1;
  if (i >= queue.length) {
    if (repeat === 'all' || !auto) i = 0;
    else { player.stop(); return; }
  }
  set({ index: i });
  await loadTrack(queue[i], true);
}

export async function prev() {
  if (player.position() > 3) { seekTo(0); return; }
  const { queue, index } = get();
  if (!queue.length) return;
  const i = index - 1 < 0 ? queue.length - 1 : index - 1;
  set({ index: i });
  await loadTrack(queue[i], true);
}

export async function togglePlay() {
  const { loadState, current, queue } = get();
  if (player.playState === 'playing') { player.pause(); return; }
  if (loadState === 'ready') { await player.play(); return; }
  if (current && loadState !== 'loading') { await loadTrack(current, true); return; }
  if (!current && queue.length) jumpTo(0);
}

export function stop() {
  player.stop();
  set({ seekTick: get().seekTick + 1 });
}

export function seekTo(t: number) {
  player.seek(t);
  set({ seekTick: get().seekTick + 1 });
}

export function toggleShuffle() {
  const { shuffle, baseQueue, current } = get();
  if (!shuffle) {
    const rest = baseQueue.filter((t) => t !== current);
    const queue = current ? [current, ...shuffled(rest)] : shuffled(baseQueue);
    set({ shuffle: true, queue, index: current ? 0 : -1 });
  } else {
    set({ shuffle: false, queue: [...baseQueue], index: current ? baseQueue.indexOf(current) : -1 });
  }
}

export function cycleRepeat() {
  const order: Repeat[] = ['all', 'one', 'off'];
  set({ repeat: order[(order.indexOf(get().repeat) + 1) % order.length] });
  savePrefs();
}

export function enqueue(track: Track) {
  const { queue, current } = get();
  if (!queue.length || !current) { playQueue([track], 0, 'Custom Queue'); return; }
  set({ queue: [...queue, track], baseQueue: [...get().baseQueue, track], queueLabel: 'Custom Queue', notice: `Added "${track.title}" to the queue.` });
}

export function removeFromQueue(i: number) {
  const { queue, index, baseQueue } = get();
  if (i === index) return;
  const t = queue[i];
  set({ queue: queue.filter((_, k) => k !== i), baseQueue: baseQueue.filter((x) => x !== t), index: i < index ? index - 1 : index });
}

export async function setInstrument(id: string) {
  set({ instrumentId: id });
  savePrefs();
  await player.setInstrument(id);
}

export function setTempo(pct: number) {
  set({ tempo: pct });
  player.setRate(pct / 100);
}

export function setVolume(v: number) {
  set({ volume: v });
  player.setVolume(v);
  savePrefs();
}

export function dismissMessages() {
  set({ error: null, notice: null });
}

/* ---------- Hardware MIDI output ---------- */

let midiAccess: MIDIAccess | null = null;

function refreshOutputs() {
  const outs = midiAccess ? [...midiAccess.outputs.values()] : [];
  const midiOutputs = outs.map((o) => ({ id: o.id, name: o.manufacturer ? `${o.name} (${o.manufacturer})` : o.name ?? 'MIDI output' }));
  const { outputId } = get();
  set({
    midiOutputs,
    midiStatus: midiOutputs.length ? `${midiOutputs.length} MIDI device${midiOutputs.length > 1 ? 's' : ''} found` : 'No MIDI devices found',
  });
  if (outputId && !midiOutputs.some((o) => o.id === outputId)) setOutput('');
}

export async function connectMidi() {
  if (!navigator.requestMIDIAccess) {
    set({ midiStatus: 'This browser does not support Web MIDI (try Chrome or Edge).' });
    return;
  }
  try {
    midiAccess = await navigator.requestMIDIAccess({ sysex: false });
    midiAccess.onstatechange = refreshOutputs;
    refreshOutputs();
  } catch {
    set({ midiStatus: 'MIDI access was blocked by the browser.' });
  }
}

export function setOutput(id: string) {
  const out = id && midiAccess ? midiAccess.outputs.get(id) ?? null : null;
  set({ outputId: out ? id : '' });
  player.setMidiOutput(out);
}

export function setBlockProgramChange(v: boolean) {
  set({ blockProgramChange: v });
  player.blockProgramChange = v;
}
