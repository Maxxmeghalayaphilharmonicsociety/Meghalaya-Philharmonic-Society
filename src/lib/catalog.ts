export type TrackKind = 'midi' | 'musicxml';

export interface Track {
  id: string;
  /** Cleaned display title. */
  title: string;
  composer: string;
  /** Raw folder/category key from catalog.json, or "uploads". */
  category: string;
  categoryLabel: string;
  /** "BWV 772" when known. */
  bwv: string;
  bwvNum: number;
  order: number;
  kind: TrackKind;
  source: 'catalog' | 'upload';
  /** Site-relative file path (catalog tracks). */
  path?: string;
  fileName?: string;
  search: string;
}

interface RawEntry {
  bwv?: string;
  title?: string;
  category?: string;
  path: string;
}

export const UPLOADS_CATEGORY = 'uploads';

export function categoryLabel(cat: string): string {
  if (cat === UPLOADS_CATEGORY) return 'My Uploads';
  if (cat.toLowerCase() === 'bach') return 'J. S. Bach Collection';
  if (cat === 'Glenn Gould') return 'Glenn Gould Plays Bach';
  return cat
    .replace(/\(MID\)/gi, '')
    .replace(/eCompet\w*on\b/gi, 'e-Competition')
    .replace(/\s+/g, ' ')
    .trim();
}

function findBwv(...sources: (string | undefined)[]): string {
  for (const s of sources) {
    const m = String(s ?? '').match(/\bBWV[\s-]*(\d+[a-zA-Z0-9]*)/i);
    if (m) return `BWV ${m[1].toUpperCase()}`;
  }
  return '';
}

const GOULD_WORKS: Record<string, string> = {
  GV: 'Goldberg Variations',
  WTC1: 'Well-Tempered Clavier I',
  WTC2: 'Well-Tempered Clavier II',
  Inv: 'Inventions',
  Sinf: 'Sinfonias',
  Partita: 'Partita',
};

function tidy(s: string): string {
  return s
    .replace(/''/g, '"')
    .replace(/\bOp-\s*/gi, 'Op. ')
    .replace(/\bNo-0*(\d)/gi, 'No. $1')
    .replace(/\bBWV-/gi, 'BWV ')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitComposer(rawTitle: string, category: string): { composer: string; title: string } {
  let t = rawTitle.trim().replace(/^\d{4}-/, '');

  if (category === 'Glenn Gould' || /^Gould Bach /i.test(t)) {
    const rest = t.replace(/^Gould Bach\s*/i, '');
    const [work, ...parts] = rest.split(' ');
    const workName = GOULD_WORKS[work] ?? work;
    return { composer: 'J. S. Bach · Glenn Gould', title: tidy(`${workName} — ${parts.join(' ')}`) };
  }

  const m = t.match(/^(.+?)\s+-\s+(.+)$/);
  if (m && !/\d/.test(m[1]) && m[1].length < 60) {
    let composer = m[1].trim();
    if (/^BACH,?\s*Johann Sebastian$/i.test(composer)) composer = 'J. S. Bach';
    else if (/^[A-Z ,]+[a-z]/.test(composer) && /^[A-Z]{3,}/.test(composer)) {
      // "CHOPIN Frederic Francois" -> "Frederic Francois Chopin"
      const [last, ...first] = composer.split(/\s+/);
      composer = `${first.join(' ')} ${last.charAt(0)}${last.slice(1).toLowerCase()}`.trim();
    }
    t = m[2];
    return { composer, title: tidy(t) };
  }
  return { composer: category.toLowerCase() === 'bach' ? 'J. S. Bach' : '', title: tidy(t) };
}

export function buildCatalogTracks(raw: RawEntry[]): Track[] {
  return raw.map((e, i) => {
    const category = e.category || 'Classical MIDI';
    const { composer, title } = splitComposer(e.title || e.path.split('/').pop() || '', category);
    const bwv = findBwv(e.bwv, e.title, e.path);
    const label = categoryLabel(category);
    return {
      id: e.path,
      title,
      composer,
      category,
      categoryLabel: label,
      bwv,
      bwvNum: bwv ? parseInt(bwv.slice(4), 10) : Number.MAX_SAFE_INTEGER,
      order: i,
      kind: 'midi',
      source: 'catalog',
      path: e.path,
      search: `${bwv} ${title} ${composer} ${label} ${e.title ?? ''}`.toLowerCase(),
    };
  });
}

export type SortMode = 'bwv' | 'order' | 'title';

export function compareTracks(a: Track, b: Track, mode: SortMode): number {
  if (mode === 'bwv') {
    if (a.bwvNum !== b.bwvNum) return a.bwvNum - b.bwvNum;
    return a.order - b.order;
  }
  if (mode === 'title') {
    return a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true }) || a.order - b.order;
  }
  return a.order - b.order;
}

/** URL for a catalog path, encoding each segment (file names contain spaces, quotes and #). */
export function trackUrl(path: string): string {
  return encodeURI(path).replace(/#/g, '%23').replace(/\?/g, '%3F');
}

export function kindFromFileName(name: string): TrackKind | null {
  const n = name.toLowerCase();
  if (n.endsWith('.mid') || n.endsWith('.midi') || n.endsWith('.kar')) return 'midi';
  if (n.endsWith('.musicxml') || n.endsWith('.xml') || n.endsWith('.mxl')) return 'musicxml';
  return null;
}
