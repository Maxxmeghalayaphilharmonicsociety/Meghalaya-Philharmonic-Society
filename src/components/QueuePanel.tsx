import { useEffect, useRef, useState } from 'react';
import type React from 'react';
import { addUploads, jumpTo, removeFromQueue, useStore } from '../store';
import { IconChevron, IconClose, IconUpload } from './Icons';

export function Equalizer({ active }: { active: boolean }) {
  return (
    <span className={`eq${active ? ' on' : ''}`} aria-hidden>
      <i /><i /><i />
    </span>
  );
}

export function UploadButton({ compact = false }: { compact?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={compact ? 'ghost-btn' : 'upload-btn'} onClick={() => input.current?.click()} title="Add .mid, .midi, .musicxml or .mxl files. They stay in this browser.">
        <IconUpload width={16} height={16} /> {compact ? 'Upload' : 'Add your own MIDI or MusicXML'}
      </button>
      <input
        ref={input}
        type="file"
        accept=".mid,.midi,.kar,.musicxml,.xml,.mxl,audio/midi,audio/x-midi"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files?.length) void addUploads(e.target.files);
          e.target.value = '';
        }}
      />
    </>
  );
}

/** The playlist as a dropdown: a single button that opens a short list of what is queued. */
export function PlaylistMenu() {
  const queue = useStore((s) => s.queue);
  const index = useStore((s) => s.index);
  const label = useStore((s) => s.queueLabel);
  const playState = useStore((s) => s.playState);
  const shuffle = useStore((s) => s.shuffle);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  // Close on outside click or Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  // Opening shows the current piece near the top, with what comes next below it.
  useEffect(() => {
    if (!open || !list.current) return;
    const el = list.current.querySelector<HTMLElement>('.queue-item.current');
    if (el) list.current.scrollTop = Math.max(0, el.offsetTop - 48);
    el?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  }, [open]);

  const next = queue[index + 1];

  return (
    <div ref={wrap} className={`playlist-menu${open ? ' open' : ''}`}>
      <button
        ref={button}
        type="button"
        className="playlist-toggle"
        aria-expanded={open}
        aria-controls="playlist-dropdown"
        onClick={() => setOpen(!open)}
      >
        <span className="pt-text">
          <span className="pt-label">{queue.length ? label || 'Playlist' : 'Playlist'}</span>
          <span className="pt-next">{next ? `Next: ${next.title}` : queue.length ? 'Last piece in the playlist' : 'Nothing queued yet'}</span>
        </span>
        <span className="pt-count">{queue.length ? `${index + 1}/${queue.length}` : ''}</span>
        <IconChevron dir={open ? 'up' : 'down'} width={16} height={16} />
      </button>

      {open && (
        <div id="playlist-dropdown" className="playlist-dropdown" role="region" aria-label="Playlist">
          <div className="pd-head">
            <span>{label || 'Playlist'}</span>
            <span className="pd-meta">{queue.length} pieces{shuffle ? ' · shuffled' : ''}</span>
          </div>
          <ol ref={list} className="queue-list">
            {queue.map((t, i) => (
              <li key={`${t.id}-${i}`} className={`queue-item${i === index ? ' current' : ''}${i < index ? ' played' : ''}`}>
                <button type="button" className="queue-main" onClick={() => { jumpTo(i); setOpen(false); }} title={t.title} aria-current={i === index ? 'true' : undefined}>
                  <span className="queue-no">{i === index ? <Equalizer active={playState === 'playing'} /> : i + 1}</span>
                  <span className="queue-text">
                    <span className="queue-title">{t.title}</span>
                    <span className="queue-sub">{t.composer || t.bwv || t.categoryLabel}</span>
                  </span>
                </button>
                {i !== index && (
                  <button type="button" className="queue-remove" onClick={() => removeFromQueue(i)} aria-label={`Remove ${t.title} from playlist`} title="Remove from playlist">
                    <IconClose width={14} height={14} />
                  </button>
                )}
              </li>
            ))}
            {!queue.length && <li className="queue-empty">Pick a collection in the archive below, or add your own files.</li>}
          </ol>
          <div className="pd-foot">
            <UploadButton compact />
            <span>or drop files anywhere on the player</span>
          </div>
        </div>
      )}
    </div>
  );
}

/** Lets visitors drop MIDI / MusicXML files anywhere on an element. */
export function useFileDrop() {
  const [dragging, setDragging] = useState(false);
  return {
    dragging,
    handlers: {
      onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true); } },
      onDragLeave: (e: React.DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); },
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        setDragging(false);
        if (e.dataTransfer.files.length) void addUploads(e.dataTransfer.files);
      },
    },
  };
}

export function DropOverlay() {
  return <div className="drop-overlay"><IconUpload width={32} height={32} />Drop to add to My Uploads</div>;
}
