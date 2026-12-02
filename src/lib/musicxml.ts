import type { Song } from './song';

/**
 * Transcribe a Song into a two-staff piano MusicXML score.
 *
 * MIDI has no notation, so this quantizes onsets to a 16th-note grid, splits the hands at
 * middle C, and writes one chord stream per staff. Sequenced files (most of the Bach set)
 * come out close to the printed score; expressive competition performances that were
 * recorded without a click give readable pitches but approximate rhythms.
 */

const SHARP_STEPS: [string, number][] = [
  ['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0], ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0],
];
const FLAT_STEPS: [string, number][] = [
  ['C', 0], ['D', -1], ['D', 0], ['E', -1], ['E', 0], ['F', 0], ['G', -1], ['G', 0], ['A', -1], ['A', 0], ['B', -1], ['B', 0],
];

/** Durations in 16ths that can be written as a single note value. */
const VALUES: { len: number; type: string; dot: boolean }[] = [
  { len: 16, type: 'whole', dot: false },
  { len: 12, type: 'half', dot: true },
  { len: 8, type: 'half', dot: false },
  { len: 6, type: 'quarter', dot: true },
  { len: 4, type: 'quarter', dot: false },
  { len: 3, type: 'eighth', dot: true },
  { len: 2, type: 'eighth', dot: false },
  { len: 1, type: '16th', dot: false },
];

interface Segment {
  start: number;
  len: number;
  pitches: number[] | null; // null = rest
}

/**
 * Turn onsets into a gap-free run of chords and rests. `absorb` (in 16ths) lets a chord
 * ring on through a shorter silence, which reads better for pedalled live performances.
 */
function staffSegments(onsets: Map<number, { end: number; pitches: Set<number> }>, totalLen: number, absorb = 0): Segment[] {
  const starts = [...onsets.keys()].sort((a, b) => a - b);
  const segs: Segment[] = [];
  let cursor = 0;
  starts.forEach((s, i) => {
    const ev = onsets.get(s)!;
    if (s > cursor) segs.push({ start: cursor, len: s - cursor, pitches: null });
    const next = i + 1 < starts.length ? starts[i + 1] : totalLen;
    const end = next - ev.end < absorb ? next : Math.min(ev.end, next);
    segs.push({ start: s, len: Math.max(1, end - s), pitches: [...ev.pitches].sort((a, b) => a - b) });
    cursor = s + Math.max(1, end - s);
  });
  if (cursor < totalLen) segs.push({ start: cursor, len: totalLen - cursor, pitches: null });
  return segs;
}

/** Split a span inside one measure into note values, keeping longer values on the beat. */
function splitSpan(pos: number, len: number): typeof VALUES {
  const out: typeof VALUES = [];
  let p = pos, remain = len;
  while (remain > 0) {
    const v = VALUES.find((v) => {
      if (v.len > remain) return false;
      if (v.len >= 4) return p % 4 === 0;
      if (v.len === 3) return p % 2 === 0;
      return p % v.len === 0;
    }) ?? VALUES[VALUES.length - 1];
    out.push(v);
    p += v.len;
    remain -= v.len;
  }
  return out;
}

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export interface Transcription {
  xml: string;
  /** True when the MIDI looked like a freely-timed live recording. */
  live: boolean;
  /** Seconds at a given 16th-note grid index. */
  secondsAt16th: (index: number) => number;
  measures: number;
}

export function songToMusicXml(song: Song, title: string): Transcription {
  const grid = song.ppq / 4;
  const [beats, beatType] = song.timeSignature;
  const measureLen = (beats * 16) / beatType;
  const spelling = song.keyFifths < 0 ? FLAT_STEPS : SHARP_STEPS;

  // Skip whole bars of silence before the first note (common in recorded MIDI).
  let firstOnset = Infinity;
  for (const n of song.notes) if (n.program >= 0) firstOnset = Math.min(firstOnset, Math.round(n.ticks / grid));
  const shift = isFinite(firstOnset) ? Math.floor(firstOnset / measureLen) * measureLen : 0;

  // Sequenced files sit on the grid; live recordings (e.g. Disklavier competitions) do not.
  // For those, quantize to 8ths and let chords absorb short rests so the page stays legible.
  const pitched = song.notes.filter((n) => n.program >= 0);
  const onGrid = pitched.filter((n) => n.ticks % grid === 0).length / Math.max(1, pitched.length);
  const live = onGrid < 0.7;
  const unit = live ? 2 : 1;
  const q = (ticks: number) => Math.round(ticks / grid / unit) * unit;

  const staves = [new Map<number, { end: number; pitches: Set<number> }>(), new Map<number, { end: number; pitches: Set<number> }>()];
  let lastEnd = 0;
  for (const n of song.notes) {
    if (n.program < 0) continue; // percussion has no pitch on a staff
    const qs = q(n.ticks) - shift;
    const qe = Math.max(qs + unit, q(n.ticks + n.durationTicks) - shift);
    const staff = staves[n.midi >= 60 ? 0 : 1];
    const ev = staff.get(qs);
    if (ev) {
      ev.pitches.add(n.midi);
      ev.end = Math.max(ev.end, qe);
    } else {
      staff.set(qs, { end: qe, pitches: new Set([n.midi]) });
    }
    lastEnd = Math.max(lastEnd, qe);
  }

  const measures = Math.max(1, Math.ceil(lastEnd / measureLen));
  const totalLen = measures * measureLen;
  const segsByStaff = staves.map((s) => staffSegments(s, totalLen, live ? 4 : 0));

  const noteXml = (
    pitch: number | null, v: (typeof VALUES)[number], staffNo: number, chord: boolean, tieStart: boolean, tieStop: boolean,
  ) => {
    let x = '<note>';
    if (chord) x += '<chord/>';
    if (pitch === null) {
      x += '<rest/>';
    } else {
      const [step, alter] = spelling[pitch % 12];
      const octave = Math.floor(pitch / 12) - 1;
      x += `<pitch><step>${step}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${octave}</octave></pitch>`;
    }
    x += `<duration>${v.len}</duration>`;
    if (tieStop) x += '<tie type="stop"/>';
    if (tieStart) x += '<tie type="start"/>';
    x += `<voice>${staffNo === 1 ? 1 : 5}</voice><type>${v.type}</type>${v.dot ? '<dot/>' : ''}<staff>${staffNo}</staff>`;
    if (tieStart || tieStop) {
      x += `<notations>${tieStop ? '<tied type="stop"/>' : ''}${tieStart ? '<tied type="start"/>' : ''}</notations>`;
    }
    return x + '</note>';
  };

  const measureContent = (segs: Segment[], mStart: number, staffNo: number) => {
    const mEnd = mStart + measureLen;
    let x = '';
    const inMeasure = segs.filter((s) => s.start < mEnd && s.start + s.len > mStart);
    if (inMeasure.length === 1 && inMeasure[0].pitches === null) {
      return `<note><rest measure="yes"/><duration>${measureLen}</duration><voice>${staffNo === 1 ? 1 : 5}</voice><staff>${staffNo}</staff></note>`;
    }
    for (const s of inMeasure) {
      const from = Math.max(s.start, mStart);
      const to = Math.min(s.start + s.len, mEnd);
      const pieces = splitSpan(from - mStart, to - from);
      pieces.forEach((v, i) => {
        const tieStop = s.pitches !== null && (i > 0 || from > s.start);
        const tieStart = s.pitches !== null && (i < pieces.length - 1 || to < s.start + s.len);
        if (s.pitches === null) {
          x += noteXml(null, v, staffNo, false, false, false);
        } else {
          s.pitches.forEach((p, k) => { x += noteXml(p, v, staffNo, k > 0, tieStart, tieStop); });
        }
      });
    }
    return x;
  };

  let body = '';
  for (let m = 0; m < measures; m++) {
    const mStart = m * measureLen;
    body += `<measure number="${m + 1}">`;
    if (m === 0) {
      body += '<attributes><divisions>4</divisions>'
        + `<key><fifths>${song.keyFifths}</fifths><mode>${song.keyMinor ? 'minor' : 'major'}</mode></key>`
        + `<time><beats>${beats}</beats><beat-type>${beatType}</beat-type></time>`
        + '<staves>2</staves>'
        + '<clef number="1"><sign>G</sign><line>2</line></clef>'
        + '<clef number="2"><sign>F</sign><line>4</line></clef></attributes>'
        + `<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${song.bpm}</per-minute></metronome></direction-type><sound tempo="${song.bpm}"/></direction>`;
    }
    body += measureContent(segsByStaff[0], mStart, 1);
    body += `<backup><duration>${measureLen}</duration></backup>`;
    body += measureContent(segsByStaff[1], mStart, 2);
    body += '</measure>';
  }

  const xml = '<?xml version="1.0" encoding="UTF-8"?>'
    + '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">'
    + '<score-partwise version="4.0">'
    + `<work><work-title>${escapeXml(title)}</work-title></work>`
    + '<part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>'
    + `<part id="P1">${body}</part></score-partwise>`;

  return {
    xml,
    live,
    secondsAt16th: (i) => song.ticksToSeconds((i + shift) * grid),
    measures,
  };
}
