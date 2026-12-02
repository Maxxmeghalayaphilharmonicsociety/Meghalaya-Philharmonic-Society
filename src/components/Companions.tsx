import { useState } from 'react';
import { useStore } from '../store';

const MUSESCORE_LINK = 'https://musescore.com/user/11548381/scores/10173982/s/7_gs7O';

function Embed({ src, allow, title, note, button }: { src: string; allow: string; title: string; note: string; button: string }) {
  const [on, setOn] = useState(false);
  if (on) return <iframe className="embed-frame" src={src} title={title} allow={allow} allowFullScreen loading="lazy" />;
  return (
    <div className="embed-facade">
      <button type="button" className="ghost-btn" onClick={() => setOn(true)}>{button}</button>
      <span>{note}</span>
    </div>
  );
}

export function Companions() {
  const current = useStore((s) => s.current);
  const words = current ? `${current.composer.replace(' · Glenn Gould', '')} ${current.bwv} ${current.title}`.trim() : 'Johann Sebastian Bach';
  const q = encodeURIComponent(`${words} piano`);

  return (
    <div className="companion-grid">
      <article className="companion-card">
        <div>
          <h3>Spotify Recordings</h3>
          <p className="companion-note">Recordings of the works in the archive.</p>
          <Embed
            src="https://open.spotify.com/embed/artist/5aIqB5nVVvmFsvSdExz408?utm_source=generator&theme=0"
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            title="Spotify player"
            note="Loads only when you ask."
            button="Load Spotify Player"
          />
        </div>
        <div className="action-row">
          <a className="pill-link" href={`https://open.spotify.com/search/${q}`} target="_blank" rel="noopener">Search on Spotify ↗</a>
        </div>
      </article>

      <article className="companion-card">
        <div>
          <h3>MuseScore Edition</h3>
          <p className="companion-note">
            <a href={MUSESCORE_LINK} target="_blank" rel="noopener" className="gold-link">J. S. Bach 15 2 Part Inventions BWV 772–786</a>
            {' '}by <a href="https://musescore.com/user/11548381" target="_blank" rel="noopener">Marc Nongmaithem</a>
          </p>
          <Embed
            src="https://musescore.com/user/11548381/scores/10173982/embed"
            allow="autoplay; fullscreen"
            title="MuseScore score"
            note="Loads only when you ask."
            button="Load MuseScore Sheet"
          />
        </div>
        <div className="action-row">
          <a className="pill-link" href={`https://musescore.com/sheetmusic?text=${encodeURIComponent(words)}`} target="_blank" rel="noopener">Find on MuseScore ↗</a>
        </div>
      </article>

      <article className="companion-card">
        <div>
          <h3>Performance &amp; Masterclass</h3>
          <p className="companion-note">Compare dynamics and pedalling with the MIDI.</p>
          <Embed
            src="https://www.youtube-nocookie.com/embed/1prweT95Mo0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            title="Reference performance"
            note="Loads only when you ask."
            button="Load Reference Video"
          />
        </div>
        <div className="action-row">
          <a className="pill-link" href={`https://www.youtube.com/results?search_query=${q}`} target="_blank" rel="noopener">More on YouTube ↗</a>
        </div>
      </article>
    </div>
  );
}
