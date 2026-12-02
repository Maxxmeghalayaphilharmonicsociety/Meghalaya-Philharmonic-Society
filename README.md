# Meghalaya Philharmonic Society

Official website of the Meghalaya Philharmonic Society, Shillong: a Bach and competition-piano MIDI
archive with a live sheet-music view, sampled instruments and continuous playlists.

Built with **Vite + React + TypeScript**.

| Part | Library |
| --- | --- |
| Sheet music (MusicXML rendering, repeat handling) | [OpenSheetMusicDisplay](https://opensheetmusicdisplay.org/) |
| Sampled instruments (Splendid Grand Piano, General MIDI soundfonts) | [smplr](https://github.com/danigb/smplr) |
| MIDI file parsing | [@tonejs/midi](https://github.com/Tonejs/Midi) |
| App state | [zustand](https://github.com/pmndrs/zustand) |
| Saving visitors' uploads in their browser | [idb-keyval](https://github.com/jakearchibald/idb-keyval) |

## What the player does

- **Playlist**: playing a piece from a collection queues the rest of that collection. When a piece ends,
  the next one starts on its own. Shuffle, repeat (playlist, single piece, off), previous/next, and
  "Play all" / "Shuffle all" for the whole archive or a search result. Any piece can be added to the queue
  with **+**.
- **Instrument switching**: Concert Grand Piano plus harpsichord, organ, strings, winds, choir and more,
  or "Original instrumentation" to follow the instruments written into the MIDI file. The instrument
  can be changed while a piece is playing.
- **Live score**: every MIDI file is transcribed to MusicXML in the browser and engraved as a book, one
  page at a time. A box marks the bar being played and a band marks the beat. Pages turn by themselves. As a human page-turner would, the player shows the next line of music
  ahead of time, near the end of a page or a few seconds before a repeat sends playback elsewhere. It
  appears as a small card over lines already played and fades into the page when it turns. Repeats and
  jumps are followed, and a "↺ 2nd time" badge shows when a passage is played again. While paused,
  readers can leaf back and forth with the arrows, the ← → keys or a swipe. The transcription can be downloaded as MusicXML
  and opened in MuseScore, Sibelius, Finale or Dorico.
- **Uploads**: visitors can add their own `.mid`/`.midi` or MusicXML (`.musicxml`, `.xml`, `.mxl`) files
  with the Upload button or by dragging them onto the playlist. They play with the chosen instrument and
  score, and are stored only in that visitor's browser (nothing is uploaded to a server).
- 88-key keyboard that lights up with the music (and can be played by clicking), sustain-pedal (CC 64)
  playback, tempo control, velocity/pedal/key read-outs, media-key and lock-screen controls.
- **Hardware MIDI out** (Chrome/Edge): "Connect MIDI device" sends the performance, including pedalling,
  to a Disklavier or digital piano instead of the browser's speakers.

### About the transcribed scores

MIDI files contain notes, not notation, so the score is generated automatically. Sequenced files (most of
the Bach collection) come out close to the printed score. Live competition recordings were played freely
without a click track, so their scores show the right notes with approximate rhythms; the site uses a
coarser rhythm grid for those to keep them readable.

## Working on the site

Requires [Node.js](https://nodejs.org/) 20 or newer.

```powershell
npm install
npm run dev        # local site at http://localhost:5173
npm run build      # production build in dist/
npm run preview    # serve the production build at http://localhost:4173
```

### Project layout

```
public/              Served as-is at the site root
  midi/              The MIDI archive (one folder per collection)
  catalog.json       List of tracks the site shows (see below)
  emblem*.png        Society emblem cut out on a transparent background (logo, favicons, share image)
  image_d54689.png   The original emblem image the cut-outs were made from
src/
  App.tsx            Page layout: hero, Sanctum player, catalog, governing body, footer
  store.ts           Playlist, loading, uploads and settings
  lib/player.ts      Audio engine: scheduling, sustain pedal, tempo, MIDI output
  lib/musicxml.ts    MIDI → MusicXML transcription
  lib/score.ts       OpenSheetMusicDisplay wrapper (paging, cursor sync)
  lib/song.ts        MIDI parsing
  lib/catalog.ts     catalog.json → display titles, BWV numbers, sorting
  lib/instruments.ts Instrument list
  components/        UI pieces
  styles.css         Colours, typography and layout
legacy/index.html    The previous single-file version of the site, kept for reference
```

### Adding MIDI files

1. Put the files in a folder under `public/midi/` (a new folder becomes a new collection).
2. Run the catalog script from the project folder:

   ```powershell
   .\sync-catalog.ps1
   ```

   It keeps existing entries and any titles you edited by hand, adds new files and removes entries
   whose files are gone.
3. Commit and push.

## Hosting

The site is set up for Vercel (`vercel.json`): Vercel runs `npm run build` and serves `dist/`.
The existing project at https://meghalaya-philharmonic-society.vercel.app/ deploys it on the next push
once its settings match `vercel.json` (Framework: Vite, Build command: `npm run build`, Output directory:
`dist`). Any other static host works the same way: run `npm run build` and publish the `dist` folder.

Instrument samples are loaded from the smplr sample CDNs (`smpldsnds.github.io`, `gleitz.github.io`)
and cached in the visitor's browser after the first visit.
