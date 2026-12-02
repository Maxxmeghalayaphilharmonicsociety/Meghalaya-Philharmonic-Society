import { Fraction, OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import type { Song, SongNote } from './song';

interface Step {
  /** Performance time in whole notes from the start (repeats unrolled). */
  whole: number;
  seconds: number;
  measure: number; // 0-based source measure index
  /** Position inside the measure, in whole notes. */
  rel: number;
  /** 1 on the first time through a bar, 2 on the repeat, and so on. */
  pass: number;
}

/** Where one bar sits on the drawn page, in px relative to the score's SVG. */
interface BarGeo { x: number; w: number; top: number; bottom: number; entries: [number, number][]; system: number }

/** Starting guess for lines of music per page; adjusted to what fits. */
const SYSTEMS_PER_PAGE = 4;
/** Show the next section this many seconds before playback jumps off the page. */
const LOOK_AHEAD_SECONDS = 4;

function osmdOptions() {
  return {
    autoResize: false,
    backend: 'svg',
    drawTitle: false,
    drawSubtitle: false,
    drawComposer: false,
    drawLyricist: false,
    drawPartNames: false,
    drawCredits: false,
    autoBeam: true,
    followCursor: false,
    // Engraved in sepia "iron-gall" ink to sit on the aged-paper background.
    defaultColorMusic: '#33241a',
    defaultFontFamily: 'EB Garamond, Georgia, serif',
  } as const;
}

function sepiaRules(o: OpenSheetMusicDisplay) {
  o.EngravingRules.StaffLineColor = '#5a4330';
  o.EngravingRules.LedgerLineColorDefault = '#5a4330';
}

/** Bar positions for the bars OSMD has drawn, in px relative to its SVG. */
function measureGeometry(o: OpenSheetMusicDisplay, from: number, to: number): Map<number, BarGeo> {
  const geo = new Map<number, BarGeo>();
  const gs = o.GraphicSheet;
  if (!gs) return geo;
  const u = 10 * o.zoom;
  const systems = gs.MusicPages[0]?.MusicSystems ?? [];
  for (let m = from; m <= to; m++) {
    const staves = gs.MeasureList[m];
    if (!staves?.length || !staves[0]) continue;
    const first = staves[0], last = staves[staves.length - 1] ?? first;
    const ps = first.PositionAndShape;
    if (!ps) continue;
    const entries = new Map<number, number>();
    for (const st of staves) {
      for (const e of st?.staffEntries ?? []) {
        const rel = e.relInMeasureTimestamp.RealValue;
        const x = e.PositionAndShape.AbsolutePosition.x;
        entries.set(rel, Math.min(entries.get(rel) ?? Infinity, x));
      }
    }
    geo.set(m, {
      x: (ps.AbsolutePosition.x + ps.BorderLeft) * u,
      w: (ps.BorderRight - ps.BorderLeft) * u,
      top: (ps.AbsolutePosition.y - 1.6) * u,
      bottom: (last.PositionAndShape.AbsolutePosition.y + 5.6) * u,
      entries: [...entries.entries()].sort((a, b) => a[0] - b[0]).map(([r, x]) => [r, x * u]),
      system: Math.max(0, systems.indexOf(first.ParentMusicSystem)),
    });
  }
  return geo;
}

function ordinal(n: number) {
  return n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
}

/**
 * Wraps OpenSheetMusicDisplay: loads MusicXML, renders it in page-sized windows so long
 * transcriptions stay fast, and moves the cursor to match the player's position.
 */
export class ScoreController {
  readonly osmd: OpenSheetMusicDisplay;
  private steps: Step[] = [];
  private stepIdx = -1;
  private pageFrom = 1;
  private pageTo = 0;
  private pageSize = 16;
  private perSystem = 4;
  private systems = SYSTEMS_PER_PAGE;
  private naturalHeight = 0;
  private single = true;
  private geo = new Map<number, BarGeo>();
  private systemCount = 1;
  private marks: HTMLElement;
  private barMark: HTMLElement;
  private beatMark: HTMLElement;
  private passBadge: HTMLElement;
  /** Second, hidden engraver that draws the upcoming line for the look-ahead card. */
  private previewOsmd: OpenSheetMusicDisplay | null = null;
  private previewReady = false;
  private previewKey = '';
  private card: HTMLElement;
  private cardHost: HTMLElement;
  private cardLabel: HTMLElement;
  private cardFor = -1;
  private content: string | Blob | null = null;
  private loadToken = 0;
  private loaded = false;
  totalMeasures = 0;
  follow = true;
  onPage?: (from: number, to: number, total: number) => void;

  constructor(private container: HTMLElement, private scroller: HTMLElement) {
    this.osmd = new OpenSheetMusicDisplay(container, osmdOptions());
    sepiaRules(this.osmd);
    const el = (cls: string, parent?: HTMLElement) => {
      const d = document.createElement('div');
      d.className = cls;
      parent?.append(d);
      return d;
    };
    // Playback highlight: a box around the bar and a band on the beat being played.
    this.marks = el('score-marks');
    this.marks.setAttribute('aria-hidden', 'true');
    this.barMark = el('mark-bar', this.marks);
    this.beatMark = el('mark-beat', this.marks);
    this.passBadge = el('pass-badge', scroller);
    this.passBadge.setAttribute('aria-live', 'polite');
    // Look-ahead card: the next line of music, shown over the already-played top of the page.
    this.card = el('look-ahead', scroller);
    this.card.setAttribute('aria-hidden', 'true');
    this.cardLabel = el('la-label', this.card);
    this.cardHost = el('la-host', this.card);
  }

  get isLoaded() { return this.loaded; }

  /**
   * Load MusicXML (string, or Blob for compressed .mxl). `toSeconds` maps score time in
   * whole notes to playback seconds.
   */
  async load(content: string | Blob, toSeconds?: (whole: number) => number) {
    this.loaded = false;
    this.steps = [];
    this.stepIdx = -1;
    this.osmd.clear();
    // OSMD keeps the previous piece's drawn bar range and would limit the new piece to it.
    this.osmd.setOptions({ drawFromMeasureNumber: 1, drawUpToMeasureNumber: Number.MAX_SAFE_INTEGER });
    this.pageFrom = 1;
    this.pageTo = 0;
    this.hideCard(true);
    this.passBadge.classList.remove('show');
    this.previewReady = false;
    this.previewKey = '';
    this.content = content;
    const token = ++this.loadToken;
    await this.osmd.load(content);
    this.selectWholePiece();
    const bpm = this.bpm();
    const map = toSeconds ?? ((w: number) => (w * 4 * 60) / bpm);
    // The cursor only exists after the first render, so walk the sheet with its own iterator.
    const it = this.osmd.Sheet.MusicPartManager.getIterator();
    let guard = 0;
    const visits = new Map<number, number>();
    let lastMeasure = -1;
    while (!it.EndReached && guard++ < 200000) {
      const whole = it.CurrentEnrolledTimestamp.RealValue;
      const measure = it.CurrentMeasureIndex;
      const rel = it.CurrentSourceTimestamp.RealValue - this.osmd.Sheet.SourceMeasures[measure].AbsoluteTimestamp.RealValue;
      // A bar counts as visited again only when playback re-enters it (a repeat or jump).
      if (measure !== lastMeasure) visits.set(measure, (visits.get(measure) ?? 0) + 1);
      lastMeasure = measure;
      this.steps.push({ whole, seconds: map(whole), measure, rel, pass: visits.get(measure)! });
      it.moveToNext();
    }
    this.totalMeasures = this.osmd.Sheet.SourceMeasures.length;
    this.loaded = true;
    this.relayout();
    // The look-ahead engraver loads after the page is on screen.
    if (this.pageCount > 1) window.setTimeout(() => void this.loadPreview(token), 400);
  }

  private async loadPreview(token: number) {
    if (token !== this.loadToken || !this.content) return;
    try {
      if (!this.previewOsmd) {
        this.previewOsmd = new OpenSheetMusicDisplay(this.cardHost, osmdOptions());
        sepiaRules(this.previewOsmd);
      }
      this.previewOsmd.zoom = this.osmd.zoom;
      await this.previewOsmd.load(this.content);
      if (token === this.loadToken) this.previewReady = true;
    } catch (e) {
      console.warn('Look-ahead preview unavailable', e);
    }
  }

  /** Make OSMD's iterators cover every bar, not just the last page that was drawn. */
  private selectWholePiece() {
    const sheet = this.osmd.Sheet;
    const ms = sheet?.SourceMeasures;
    if (!ms?.length) return;
    const last = ms[ms.length - 1];
    sheet.SelectionStart = ms[0].AbsoluteTimestamp.clone();
    sheet.SelectionEnd = Fraction.plus(last.AbsoluteTimestamp, last.Duration);
  }

  bpm(): number {
    const s = this.osmd.Sheet;
    return s?.DefaultStartTempoInBpm || s?.userStartTempoInBPM || 100;
  }

  /** Read playable notes out of a loaded MusicXML score (used for MusicXML uploads). */
  extractSong(): Song {
    this.selectWholePiece();
    const bpm = this.bpm();
    const secPerWhole = (4 * 60) / bpm;
    const notes: SongNote[] = [];
    const it = this.osmd.Sheet.MusicPartManager.getIterator();
    let guard = 0;
    while (!it.EndReached && guard++ < 200000) {
      const at = it.CurrentEnrolledTimestamp.RealValue;
      for (const ve of it.CurrentVoiceEntries) {
        for (const note of ve.Notes) {
          if (note.isRest() || !note.Pitch) continue;
          const tie = note.NoteTie;
          if (tie && tie.StartNote !== note) continue;
          const len = (tie ? tie.Duration : note.Length).RealValue;
          notes.push({
            midi: note.halfTone + 12,
            time: at * secPerWhole,
            duration: Math.max(0.05, len * secPerWhole * 0.95),
            velocity: 0.7,
            program: 0,
            ticks: 0,
            durationTicks: 0,
          });
        }
      }
      it.moveToNext();
    }
    notes.sort((a, b) => a.time - b.time || a.midi - b.midi);
    const duration = notes.reduce((m, n) => Math.max(m, n.time + n.duration), 0);
    return {
      notes,
      pedal: [],
      duration,
      bpm: Math.round(bpm),
      ppq: 480,
      timeSignature: [4, 4],
      keyFifths: 0,
      keyMinor: false,
      programs: [0],
      programNames: { 0: 'acoustic grand piano' },
      ticksToSeconds: (t) => (t / 480) * (60 / bpm),
      maxNoteDuration: notes.reduce((m, n) => Math.max(m, n.duration), 0),
    };
  }

  /** Recompute the page size for the page's width and height, and redraw the page at the playhead. */
  relayout() {
    if (!this.loaded) return;
    this.previewKey = '';
    this.hideCard(true);
    const width = this.container.clientWidth || 800;
    this.perSystem = Math.max(1, Math.floor(width / 240));
    // Pick how many lines of music fit on a page, adjusting after seeing a real page.
    for (let tries = 0; tries < 4; tries++) {
      this.pageSize = this.perSystem * this.systems;
      this.single = this.totalMeasures <= this.pageSize * 1.2;
      const measure = this.steps[Math.max(0, this.stepIdx)]?.measure ?? 0;
      this.renderPageFor(measure);
      const ratio = this.naturalHeight / this.availableHeight();
      if (ratio > 1.12 && this.systems > 2) this.systems--;
      else if (ratio < 0.62 && this.pageTo < this.totalMeasures && this.systems < 8) this.systems++;
      else break;
    }
  }

  private availableHeight() {
    const cs = getComputedStyle(this.scroller);
    return Math.max(200, this.scroller.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom));
  }

  get pageCount() { return this.single ? 1 : Math.max(1, Math.ceil(this.totalMeasures / this.pageSize)); }
  get pageIndex() { return Math.floor((this.pageFrom - 1) / this.pageSize); }
  /** Page that holds the playhead. */
  private get playheadPage() {
    const m = this.steps[Math.max(0, this.stepIdx)]?.measure ?? 0;
    return Math.floor(m / this.pageSize);
  }

  /** Draw page `page`. */
  private renderPage(page: number) {
    const total = this.totalMeasures;
    let from = 1, to = total;
    if (!this.single) {
      from = page * this.pageSize + 1;
      to = Math.min(total, from + this.pageSize - 1);
    }
    const draw = () => {
      this.pageFrom = from;
      this.pageTo = to;
      this.osmd.setOptions({ drawFromMeasureNumber: from, drawUpToMeasureNumber: to });
      this.osmd.render();
      if (!this.marks.isConnected) this.container.append(this.marks);
      this.fit();
      this.geo = measureGeometry(this.osmd, from - 1, to - 1);
      this.systemCount = this.osmd.GraphicSheet.MusicPages[0]?.MusicSystems.length ?? 1;
      this.positionMarks();
      this.mark(Math.max(0, this.stepIdx));
      this.onPage?.(from, to, total);
    };
    draw();
  }

  private renderPageFor(measureIdx: number) {
    this.renderPage(Math.floor(measureIdx / this.pageSize));
  }

  /** Scale the drawn page down so it fits the page without scrolling. */
  private fit() {
    const host = this.container;
    host.style.transform = '';
    this.naturalHeight = host.scrollHeight;
    const s = Math.min(1, this.availableHeight() / Math.max(1, this.naturalHeight));
    host.style.transform = s < 1 ? `scale(${s.toFixed(3)})` : '';
    this.scale = s;
  }

  private scale = 1;

  /** Line the highlight layer up with the SVG OSMD drew. */
  private positionMarks() {
    const svg = this.container.querySelector('svg');
    if (!svg) return;
    const h = this.container.getBoundingClientRect();
    const r = svg.getBoundingClientRect();
    this.marks.style.left = `${(r.left - h.left) / this.scale}px`;
    this.marks.style.top = `${(r.top - h.top) / this.scale}px`;
  }

  /** Move the bar box and beat band to step `i`, if it is on the drawn page. */
  private mark(i: number) {
    const st = this.steps[i];
    const g = st && this.geo.get(st.measure);
    const onPage = !!g && (this.single || this.playheadPage === this.pageIndex);
    this.marks.classList.toggle('show', onPage && this.stepIdx >= 0);
    if (!g || !onPage) { this.passBadge.classList.remove('show'); return; }
    const b = this.barMark.style;
    b.left = `${g.x - 3}px`;
    b.top = `${g.top}px`;
    b.width = `${g.w + 6}px`;
    b.height = `${g.bottom - g.top}px`;
    let x = g.x + 6;
    for (const [rel, ex] of g.entries) { if (rel <= st.rel + 1e-6) x = ex; else break; }
    const u = 10 * this.osmd.zoom;
    const t = this.beatMark.style;
    t.left = `${x - 0.6 * u}px`;
    t.top = `${g.top + 0.6 * u}px`;
    t.width = `${2.4 * u}px`;
    t.height = `${g.bottom - g.top - 1.2 * u}px`;
    if (st.pass >= 2) {
      this.passBadge.textContent = `↺ ${ordinal(st.pass)} time`;
      this.passBadge.classList.add('show');
    } else {
      this.passBadge.classList.remove('show');
    }
  }

  /** Move the highlight to the score position sounding at `seconds`, turning the page when needed. */
  update(seconds: number) {
    if (!this.loaded || !this.steps.length) return;
    let lo = 0, hi = this.steps.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (this.steps[mid].seconds <= seconds + 0.01) lo = mid + 1; else hi = mid; }
    const target = Math.max(0, lo - 1);
    const page = Math.floor(this.steps[target].measure / this.pageSize);
    if (this.follow && page !== this.pageIndex && this.pageCount > 1) {
      this.stepIdx = target;
      // The look-ahead card already shows this line: let it fade into the new page.
      const settling = this.card.classList.contains('show') && this.cardFor === this.steps[target].measure;
      this.renderPage(page);
      this.hideCard(!settling, settling);
      return;
    }
    if (target === this.stepIdx) return;
    this.stepIdx = target;
    this.mark(target);
    this.lookAhead(target, seconds);
  }

  /**
   * Half-page turn: near the end of a page, or just before a repeat sends playback to
   * another page, show the line playback is about to reach over the top of this page
   * (those lines have already been played), so the eye can read ahead before the turn.
   */
  private lookAhead(target: number, seconds: number) {
    if (this.single || !this.follow || this.playheadPage !== this.pageIndex) { this.hideCard(); return; }
    const from = this.pageFrom - 1, to = this.pageTo - 1;
    let next = -1;
    for (let i = target + 1; i < this.steps.length; i++) {
      const m = this.steps[i].measure;
      if (m < from || m > to) { next = i; break; }
    }
    const here = this.geo.get(this.steps[target].measure);
    if (next < 0 || !here || !this.previewReady) { this.hideCard(); return; }
    const soon = this.steps[next].seconds - seconds <= LOOK_AHEAD_SECONDS;
    const lastLine = here.system >= this.systemCount - 1;
    if (!soon && !lastLine) { this.hideCard(); return; }
    // Over lines already played; on the page's first line, below it instead.
    this.showCard(this.steps[next].measure, this.steps[next].measure < this.steps[target].measure, here.system < 1);
  }

  private showCard(bar: number, backwards: boolean, below = false) {
    const o = this.previewOsmd;
    if (!o) return;
    // One line's worth of bars, as many as the first line of this page holds.
    let perLine = 0;
    for (const g of this.geo.values()) if (g.system === 0) perLine++;
    const to = Math.min(this.totalMeasures, bar + Math.max(1, perLine));
    const key = `${bar}-${to}-${this.osmd.zoom}-${this.container.clientWidth}`;
    if (key !== this.previewKey) {
      this.previewKey = key;
      o.zoom = this.osmd.zoom;
      o.setOptions({ drawFromMeasureNumber: bar + 1, drawUpToMeasureNumber: to });
      this.cardHost.style.width = `${this.container.clientWidth}px`;
      o.render();
      this.cardHost.style.transform = this.scale < 1 ? `scale(${this.scale.toFixed(3)})` : '';
      // Box the bar where playback will arrive, and show only the first line.
      const geo = measureGeometry(o, bar, to - 1);
      const g = geo.get(bar);
      this.cardHost.querySelector('.la-bar')?.remove();
      const svg = this.cardHost.querySelector('svg');
      let lineBottom = 0;
      for (const m of geo.values()) if (m.system === 0) lineBottom = Math.max(lineBottom, m.bottom);
      if (g && svg) {
        const box = document.createElement('div');
        box.className = 'la-bar';
        const hr = this.cardHost.getBoundingClientRect(), sr = svg.getBoundingClientRect();
        const dy = (sr.top - hr.top) / this.scale;
        box.style.left = `${(sr.left - hr.left) / this.scale + g.x - 3}px`;
        box.style.top = `${dy + g.top}px`;
        box.style.width = `${g.w + 6}px`;
        box.style.height = `${g.bottom - g.top}px`;
        this.cardHost.append(box);
        lineBottom += dy;
      }
      const h = (lineBottom ? lineBottom + 20 * o.zoom : this.cardHost.scrollHeight) * this.scale;
      this.card.style.height = `${Math.ceil(h) + 8}px`;
    }
    this.cardFor = bar;
    this.cardLabel.textContent = backwards ? `↺ Repeat from bar ${bar + 1}` : `Next · bar ${bar + 1}`;
    this.card.classList.toggle('repeat', backwards);
    const cs = getComputedStyle(this.scroller);
    this.card.style.top = below ? '' : cs.paddingTop;
    this.card.style.bottom = below ? cs.paddingBottom : '';
    this.card.classList.toggle('below', below);
    this.card.style.left = cs.paddingLeft;
    this.card.style.right = cs.paddingRight;
    if (!this.card.classList.contains('show')) {
      this.card.classList.remove('instant');
      void this.card.offsetWidth; // start the fade-in from the hidden state
    }
    this.card.classList.add('show');
    this.card.classList.remove('settle');
  }

  /** Hide the card; `settle` fades it into the new page as the page turns beneath it. */
  private hideCard(instant = false, settle = false) {
    if (!this.card.classList.contains('show')) return;
    if (settle) {
      this.card.classList.add('settle');
      window.setTimeout(() => { this.card.classList.remove('show', 'settle'); this.cardFor = -1; }, 1100);
      return;
    }
    this.card.classList.toggle('instant', instant);
    this.card.classList.remove('show');
    this.cardFor = -1;
  }

  /** Leaf through the score without moving playback. Returns false at either end. */
  browse(dir: 1 | -1): boolean {
    if (!this.loaded) return false;
    const next = this.pageIndex + dir;
    if (next < 0 || next >= this.pageCount || this.pageCount < 2) return false;
    this.hideCard();
    this.renderPage(next);
    return true;
  }

  /** Return to the page holding the playhead. */
  showPlayhead() {
    if (!this.loaded || this.playheadPage === this.pageIndex) return;
    this.renderPage(this.playheadPage);
  }

  setZoom(z: number) {
    this.osmd.zoom = z;
    this.previewKey = '';
    this.hideCard(true);
    this.relayout();
  }

  clear() {
    this.loaded = false;
    this.steps = [];
    this.stepIdx = -1;
    this.hideCard(true);
    this.passBadge.classList.remove('show');
    this.loadToken++;
    this.osmd.clear();
  }
}
