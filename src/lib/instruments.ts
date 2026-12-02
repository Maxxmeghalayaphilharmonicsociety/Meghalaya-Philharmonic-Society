export interface InstrumentDef {
  id: string;
  label: string;
  group: string;
  /** smplr Soundfont name; absent for the sampled grand and the per-track GM mode. */
  soundfont?: string;
  /** GM program sent to hardware MIDI outputs. */
  program?: number;
}

export const ORIGINAL_ID = 'original';
export const GRAND_ID = 'grand';

export const INSTRUMENTS: InstrumentDef[] = [
  { id: GRAND_ID, label: 'Concert Grand Piano', group: 'Keyboards', program: 0 },
  { id: 'harpsichord', label: 'Harpsichord', group: 'Keyboards', soundfont: 'harpsichord', program: 6 },
  { id: 'church_organ', label: 'Church Organ', group: 'Keyboards', soundfont: 'church_organ', program: 19 },
  { id: 'reed_organ', label: 'Reed Organ', group: 'Keyboards', soundfont: 'reed_organ', program: 20 },
  { id: 'electric_piano_1', label: 'Electric Piano', group: 'Keyboards', soundfont: 'electric_piano_1', program: 4 },
  { id: 'celesta', label: 'Celesta', group: 'Keyboards', soundfont: 'celesta', program: 8 },
  { id: 'string_ensemble_1', label: 'String Ensemble', group: 'Strings', soundfont: 'string_ensemble_1', program: 48 },
  { id: 'violin', label: 'Violin', group: 'Strings', soundfont: 'violin', program: 40 },
  { id: 'viola', label: 'Viola', group: 'Strings', soundfont: 'viola', program: 41 },
  { id: 'cello', label: 'Cello', group: 'Strings', soundfont: 'cello', program: 42 },
  { id: 'pizzicato_strings', label: 'Pizzicato Strings', group: 'Strings', soundfont: 'pizzicato_strings', program: 45 },
  { id: 'orchestral_harp', label: 'Concert Harp', group: 'Strings', soundfont: 'orchestral_harp', program: 46 },
  { id: 'acoustic_guitar_nylon', label: 'Classical Guitar', group: 'Strings', soundfont: 'acoustic_guitar_nylon', program: 24 },
  { id: 'flute', label: 'Flute', group: 'Winds & Brass', soundfont: 'flute', program: 73 },
  { id: 'oboe', label: 'Oboe', group: 'Winds & Brass', soundfont: 'oboe', program: 68 },
  { id: 'clarinet', label: 'Clarinet', group: 'Winds & Brass', soundfont: 'clarinet', program: 71 },
  { id: 'bassoon', label: 'Bassoon', group: 'Winds & Brass', soundfont: 'bassoon', program: 70 },
  { id: 'french_horn', label: 'French Horn', group: 'Winds & Brass', soundfont: 'french_horn', program: 60 },
  { id: 'trumpet', label: 'Trumpet', group: 'Winds & Brass', soundfont: 'trumpet', program: 56 },
  { id: 'choir_aahs', label: 'Choir', group: 'Voices & Percussion', soundfont: 'choir_aahs', program: 52 },
  { id: 'vibraphone', label: 'Vibraphone', group: 'Voices & Percussion', soundfont: 'vibraphone', program: 11 },
  { id: 'marimba', label: 'Marimba', group: 'Voices & Percussion', soundfont: 'marimba', program: 12 },
  { id: 'music_box', label: 'Music Box', group: 'Voices & Percussion', soundfont: 'music_box', program: 10 },
  { id: ORIGINAL_ID, label: 'Original Instrumentation (per track)', group: 'From the File' },
];

export function instrumentById(id: string): InstrumentDef {
  return INSTRUMENTS.find((i) => i.id === id) ?? INSTRUMENTS[0];
}

/** "lead 8 (bass + lead)" -> "lead_8_bass__lead" (smplr's Soundfont naming). */
export function gmNameToSoundfont(name: string): string {
  return name.toLowerCase().replace(/[()]/g, '').replace(/\s+\+\s+/g, '__').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}
