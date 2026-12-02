import { useState } from 'react';
import {
  connectMidi, setBlockProgramChange, setInstrument, setOutput, setTempo, useStore,
} from '../store';
import { INSTRUMENTS } from '../lib/instruments';

const GROUPS = [...new Set(INSTRUMENTS.map((i) => i.group))];

export function SettingsBar() {
  const instrumentId = useStore((s) => s.instrumentId);
  const instrumentLoading = useStore((s) => s.instrumentLoading);
  const tempo = useStore((s) => s.tempo);
  const song = useStore((s) => s.song);
  const midiOutputs = useStore((s) => s.midiOutputs);
  const outputId = useStore((s) => s.outputId);
  const midiStatus = useStore((s) => s.midiStatus);
  const blockPC = useStore((s) => s.blockProgramChange);
  const [draftTempo, setDraftTempo] = useState<number | null>(null);
  const shownTempo = draftTempo ?? tempo;
  const bpm = song ? Math.round(song.bpm * (shownTempo / 100)) : null;

  return (
    <div className="settings-bar">
      <div className="field">
        <span className="field-label">Instrument</span>
        <span className="select-wrap">
          <select value={instrumentId} onChange={(e) => void setInstrument(e.target.value)} aria-label="Instrument">
            {GROUPS.map((g) => (
              <optgroup key={g} label={g}>
                {INSTRUMENTS.filter((i) => i.group === g).map((i) => (
                  <option key={i.id} value={i.id}>{i.label}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </span>
        {/* The hint line is always there, so loading text never pushes the page down. */}
        <span className="field-hint" aria-live="polite">
          {instrumentLoading ? <span className="loading-dots">Loading {instrumentLoading} samples</span> : 'Change it at any time, even mid-piece'}
        </span>
      </div>

      <div className="field field-tempo">
        <span className="field-label">Tempo</span>
        <span className="tempo-row">
          <input
            type="range"
            min={50}
            max={150}
            step={5}
            value={shownTempo}
            onChange={(e) => setDraftTempo(parseInt(e.target.value, 10))}
            onPointerUp={() => { if (draftTempo !== null) { setTempo(draftTempo); setDraftTempo(null); } }}
            onKeyUp={() => { if (draftTempo !== null) { setTempo(draftTempo); setDraftTempo(null); } }}
            aria-label="Tempo"
          />
          <span className="tempo-readout">{shownTempo}%</span>
        </span>
        <span className="field-hint">
          <span className="tabular">{bpm ? `${bpm} BPM` : 'Original speed is 100%'}</span>
          <button type="button" className="text-btn" onClick={() => setTempo(100)} style={{ visibility: tempo !== 100 ? 'visible' : 'hidden' }}>Reset</button>
        </span>
      </div>

      <div className="field">
        <span className="field-label">Output</span>
        <span className="output-row">
          <span className="select-wrap">
            <select value={outputId} onChange={(e) => setOutput(e.target.value)} aria-label="Audio output">
              <option value="">This device (sampled audio)</option>
              {midiOutputs.map((o) => (
                <option key={o.id} value={o.id}>MIDI out: {o.name}</option>
              ))}
            </select>
          </span>
        </span>
        <span className="field-hint">
          {outputId ? (
            <label className="inline-check">
              <input type="checkbox" checked={blockPC} onChange={(e) => setBlockProgramChange(e.target.checked)} />
              Block program change
            </label>
          ) : (
            <span className="hint-text" title={midiStatus || undefined}>{midiStatus || 'Disklavier or digital piano?'}</span>
          )}
          <button type="button" className="text-btn" onClick={() => void connectMidi()} title="Find Disklavier, digital pianos and other MIDI devices">
            {midiOutputs.length ? 'Rescan' : 'Connect'}
          </button>
        </span>
      </div>
    </div>
  );
}
