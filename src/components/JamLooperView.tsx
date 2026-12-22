import React, { useEffect, useState } from 'react';
import { Disc3, Play, Sliders, Square } from 'lucide-react';
import { ampEngine } from '../audio/ampEngine';
import { JAM_TRACKS, jamEngine, type JamTickState, type JamTrackDefinition } from '../audio/jamEngine';
import { getTuningById } from '../audio/musicTheory';
import { FretboardSvg } from './FretboardSvg';

interface JamLooperViewProps {
  noiseFloorDb: number;
  tuningId: string;
  onApplyRecommendedRig: (presetId: string, tuningId: string) => void;
}

export const JamLooperView: React.FC<JamLooperViewProps> = ({
  noiseFloorDb,
  tuningId,
  onApplyRecommendedRig,
}) => {
  const [selectedId, setSelectedId] = useState(JAM_TRACKS[0].id);
  const track: JamTrackDefinition = JAM_TRACKS.find((t) => t.id === selectedId) ?? JAM_TRACKS[0];

  const [isPlaying, setIsPlaying] = useState(false);
  const [bpm, setBpm] = useState(track.defaultBpm);
  const [drumVol, setDrumVol] = useState(65);
  const [bassVol, setBassVol] = useState(60);
  const [tick, setTick] = useState<JamTickState>({
    barIndex: 0,
    beat: 0,
    chord: track.bars[0].chord,
  });
  const [liveMidi, setLiveMidi] = useState(0);

  const selectTrack = (next: JamTrackDefinition) => {
    jamEngine.stop();
    setIsPlaying(false);
    setSelectedId(next.id);
    setBpm(next.defaultBpm);
    setTick({ barIndex: 0, beat: 0, chord: next.bars[0].chord });
  };

  const togglePlay = async () => {
    if (isPlaying) {
      jamEngine.stop();
      setIsPlaying(false);
      return;
    }
    jamEngine.setTrack(track);
    jamEngine.setBpm(bpm);
    jamEngine.setVolumes(drumVol / 100, bassVol / 100);
    setIsPlaying(true);
    await jamEngine.start((nextTick) => setTick(nextTick));
  };

  useEffect(() => {
    jamEngine.setBpm(bpm);
  }, [bpm]);

  useEffect(() => {
    jamEngine.setVolumes(drumVol / 100, bassVol / 100);
  }, [drumVol, bassVol]);

  useEffect(() => {
    const handler = () => {
      if (jamEngine.isRunning) {
        jamEngine.stop();
        setIsPlaying(false);
      } else {
        jamEngine.setTrack(track);
        jamEngine.setBpm(bpm);
        jamEngine.setVolumes(drumVol / 100, bassVol / 100);
        setIsPlaying(true);
        void jamEngine.start((nextTick) => setTick(nextTick));
      }
    };
    window.addEventListener('fretlab:toggle-play', handler);
    return () => window.removeEventListener('fretlab:toggle-play', handler);
  }, [track, bpm, drumVol, bassVol]);

  useEffect(() => {
    return () => {
      jamEngine.stop();
    };
  }, []);

  // Show live played guitar note over the Jam scale map
  useEffect(() => {
    const tuning = getTuningById(tuningId);
    let rafId = 0;
    let lastTs = 0;
    const loop = (ts: number) => {
      if (ts - lastTs > 85) {
        lastTs = ts;
        const r = ampEngine.readPitch(tuning, noiseFloorDb);
        if (r && r.hasSignal && r.nearestMidi > 0 && r.clarity >= 0.65) {
          setLiveMidi(r.nearestMidi);
        } else {
          setLiveMidi(0);
        }
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [tuningId, noiseFloorDb]);

  const currentRootPc = ((track.bars[tick.barIndex % track.bars.length].rootMidi % 12) + 12) % 12;

  return (
    <div className="view-grid-split">
      {/* Left: Jam Track Selector */}
      <aside className="panel panel-flex" aria-label="Bases de Jam Blues y Nu Metal">
        <div className="panel-head">
          <h2 className="panel-title">
            <Disc3 size={14} /> Bases de Jam
          </h2>
          <span className="mono">{JAM_TRACKS.length} grooves</span>
        </div>

        <div className="scroll-list">
          {JAM_TRACKS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`list-card ${item.id === track.id ? 'active' : ''}`}
              onClick={() => selectTrack(item)}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span className="mono">{item.bank.toUpperCase()}</span>
                <span className="mono">{item.defaultBpm} BPM</span>
              </div>
              <div className="list-title">{item.title}</div>
              <div className="list-sub">
                {item.keyLabel} · {getTuningById(item.tuningId).shortName}
              </div>
            </button>
          ))}
        </div>

        <button
          id="btn-jam-apply-rig"
          type="button"
          className="btn"
          style={{ marginTop: 8, width: '100%' }}
          onClick={() => onApplyRecommendedRig(track.recommendedPresetId, track.tuningId)}
        >
          <Sliders size={12} /> Cargar tono y afinación del Jam
        </button>
      </aside>

      {/* Right: Live Progression Grid + Transport + Improvisation Scale Map */}
      <section className="panel panel-flex" style={{ gap: 10 }} aria-label="Reproductor de Jam y mapa de escala">
        <div className="panel-head" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="panel-title">{track.title}</h2>
            <div className="mono">{track.scaleName}</div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }} aria-label="Pulso">
              {[0, 1, 2, 3].map((b) => (
                <span key={b} className={`led ${isPlaying && tick.beat === b ? 'on' : ''}`} />
              ))}
            </div>
            <button
              id="btn-jam-play"
              type="button"
              className={`btn ${isPlaying ? 'btn-inv' : ''}`}
              onClick={() => void togglePlay()}
            >
              {isPlaying ? <Square size={11} fill="currentColor" /> : <Play size={12} fill="currentColor" />}
              <span>{isPlaying ? 'Detener Jam [Espacio]' : 'Iniciar Jam [Espacio]'}</span>
            </button>
          </div>
        </div>

        {/* Transport Sliders Row */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '7px 10px',
            background: 'var(--bg-inset)',
            border: '1px solid var(--border-hair)',
            borderRadius: 'var(--r-md)',
            flexWrap: 'wrap',
          }}
        >
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span className="mono-strong">BPM {bpm}</span>
            <input
              type="range"
              className="bw-slider"
              min={52}
              max={165}
              value={bpm}
              onChange={(e) => setBpm(Number(e.target.value))}
              style={{ width: 110 }}
            />
          </label>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span className="mono">Batería {drumVol}%</span>
            <input
              type="range"
              className="bw-slider"
              min={0}
              max={100}
              value={drumVol}
              onChange={(e) => setDrumVol(Number(e.target.value))}
              style={{ width: 88 }}
            />
          </label>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span className="mono">Bajo {bassVol}%</span>
            <input
              type="range"
              className="bw-slider"
              min={0}
              max={100}
              value={bassVol}
              onChange={(e) => setBassVol(Number(e.target.value))}
              style={{ width: 88 }}
            />
          </label>

          <span className="verdict-pill correct">
            COMPÁS {tick.barIndex + 1}/{track.bars.length} · {tick.chord}
          </span>
        </div>

        {/* Live Bar / Chord Progression Grid */}
        <div className="jam-bars-grid">
          {track.bars.map((bar, idx) => (
            <div key={idx} className={`jam-bar-cell ${isPlaying && tick.barIndex === idx ? 'active' : ''}`}>
              <span className="mono">#{idx + 1}</span>
              <span className="jam-chord-name">{bar.chord}</span>
            </div>
          ))}
        </div>

        {/* Live Improvisation Scale Fretboard */}
        <div style={{ marginTop: 'auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
            <span className="section-kicker">
              Mapa de improvisación · R = Raíz del compás actual · Círculo punteado = Tu guitarra en vivo
            </span>
            <span className="mono">Afinación: {getTuningById(tuningId).shortName}</span>
          </div>
          <FretboardSvg
            tuningId={tuningId}
            scalePitchClasses={track.scalePitchClasses}
            rootPitchClass={currentRootPc}
            detectedMidi={liveMidi}
            interactive
            onPluckFret={(_s, _f, midi) => void ampEngine.playDemoNote(midi, 0.72, 1.5)}
          />
        </div>
      </section>
    </div>
  );
};
