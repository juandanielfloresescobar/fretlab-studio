import React, { useEffect, useRef, useState } from 'react';
import type * as AlphaTabTypes from '@coderline/alphatab';
import {
  FileMusic,
  FilePlus2,
  Pause,
  Play,
  Repeat,
  Square,
  Timer,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ampEngine } from '../audio/ampEngine';
import { getTuningById } from '../audio/musicTheory';
import { loadAlphaTab } from '../tabs/alphaTabLoader';
import { asciiTabToAlphaTex } from '../tabs/asciiTabParser';
import { STARTER_TABS, type StoredTabEntry } from '../tabs/starterTabs';
import { deleteUserTab, listUserTabs, saveUserTab } from '../tabs/tabStorage';

interface TabsPlayerViewProps {
  noiseFloorDb: number;
  tuningId: string;
}

const ASCII_PLACEHOLDER = `e|-----------------|-----------------|
B|-----------------|-----------------|
G|-----------------|-----------------|
D|---------2-------|-----------------|
A|-----2-------2---|---0---2---3-----|
E|-0-3---5-------0-|-3---5-----------|`;

export const TabsPlayerView: React.FC<TabsPlayerViewProps> = ({ noiseFloorDb, tuningId }) => {
  const [userTabs, setUserTabs] = useState<StoredTabEntry[]>([]);
  const [activeTabId, setActiveTabId] = useState<string>(STARTER_TABS[0].id);

  const [engineState, setEngineState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [engineError, setEngineError] = useState<string | null>(null);
  const [soundFontProgress, setSoundFontProgress] = useState(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(1.0);
  const [loopEnabled, setLoopEnabled] = useState(true);
  const [metronomeOn, setMetronomeOn] = useState(false);
  const [countInOn, setCountInOn] = useState(true);
  const [tracks, setTracks] = useState<Array<{ index: number; name: string }>>([]);
  const [selectedTrackIdx, setSelectedTrackIdx] = useState(0);
  const [guitarMuted, setGuitarMuted] = useState(false);

  const [isDragging, setIsDragging] = useState(false);
  const [showAsciiModal, setShowAsciiModal] = useState(false);
  const [asciiTitle, setAsciiTitle] = useState('Mi Riff Inicial');
  const [asciiBpm, setAsciiBpm] = useState(86);
  const [asciiInput, setAsciiInput] = useState(ASCII_PLACEHOLDER);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [liveReadout, setLiveReadout] = useState({ note: '--', cents: 0 });

  const containerRef = useRef<HTMLDivElement | null>(null);
  const scrollWrapRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<AlphaTabTypes.AlphaTabApi | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const allTabs = [...userTabs, ...STARTER_TABS];
  const activeTab = allTabs.find((t) => t.id === activeTabId) ?? STARTER_TABS[0];
  const tuning = getTuningById(tuningId);

  useEffect(() => {
    void listUserTabs().then((items) => setUserTabs(items));
  }, []);

  useEffect(() => {
    let cancelled = false;
    let instance: AlphaTabTypes.AlphaTabApi | null = null;

    async function boot() {
      if (!containerRef.current) return;
      setEngineState('loading');
      setEngineError(null);

      try {
        const at = await loadAlphaTab();
        if (cancelled || !containerRef.current) return;

        const settings = new at.Settings();
        settings.core.scriptFile = '/alphatab/alphaTab.min.js';
        settings.core.fontDirectory = '/alphatab/font/';
        settings.core.useWorkers = true;
        settings.display.layoutMode = at.LayoutMode.Page;
        settings.display.scale = 1.0;
        settings.player.enablePlayer = true;
        settings.player.enableCursor = true;
        settings.player.enableUserInteraction = true;
        settings.player.soundFont = '/alphatab/soundfont/sonivox.sf2';
        if (scrollWrapRef.current) {
          settings.player.scrollElement = scrollWrapRef.current;
        }

        instance = new at.AlphaTabApi(containerRef.current, settings);
        apiRef.current = instance;

        instance.soundFontLoad.on((e) => {
          if (e.total > 0) setSoundFontProgress(Math.round((e.loaded / e.total) * 100));
        });

        instance.playerReady.on(() => {
          if (!cancelled) setSoundFontProgress(100);
        });

        instance.playerStateChanged.on((e) => {
          if (!cancelled) setIsPlaying(e.state === at.synth.PlayerState.Playing);
        });

        instance.scoreLoaded.on((score) => {
          if (cancelled) return;
          setTracks(score.tracks.map((tr, idx) => ({ index: idx, name: tr.name || `Pista ${idx + 1}` })));
          setSelectedTrackIdx(0);
          setGuitarMuted(false);
        });

        instance.error.on((err) => {
          if (!cancelled) setUploadError(err.message || 'No se pudo leer este archivo de tablatura.');
        });

        instance.isLooping = true;
        instance.countInVolume = 0.85;
        instance.metronomeVolume = 0;
        setEngineState('ready');
      } catch (err) {
        if (!cancelled) {
          setEngineState('error');
          setEngineError(err instanceof Error ? err.message : 'Error inicializando alphaTab');
        }
      }
    }

    void boot();

    return () => {
      cancelled = true;
      if (instance) {
        try {
          instance.stop();
          instance.destroy();
        } catch {
          // ignore
        }
      }
      apiRef.current = null;
    };
  }, []);

  useEffect(() => {
    const api = apiRef.current;
    if (!api || engineState !== 'ready' || !activeTab) return;

    try {
      api.stop();
      if (activeTab.format === 'alphatex' && activeTab.texContent) {
        api.tex(activeTab.texContent);
      } else if (activeTab.format === 'binary' && activeTab.binaryData) {
        api.load(new Uint8Array(activeTab.binaryData));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo cargar la tablatura.';
      queueMicrotask(() => setUploadError(msg));
    }
  }, [activeTab, engineState]);

  useEffect(() => {
    const handler = () => apiRef.current?.playPause();
    window.addEventListener('fretlab:toggle-play', handler);
    return () => window.removeEventListener('fretlab:toggle-play', handler);
  }, []);

  useEffect(() => {
    if (apiRef.current) apiRef.current.playbackSpeed = speed;
  }, [speed]);

  useEffect(() => {
    if (apiRef.current) apiRef.current.isLooping = loopEnabled;
  }, [loopEnabled]);

  useEffect(() => {
    if (apiRef.current) apiRef.current.metronomeVolume = metronomeOn ? 0.85 : 0;
  }, [metronomeOn]);

  useEffect(() => {
    if (apiRef.current) apiRef.current.countInVolume = countInOn ? 0.85 : 0;
  }, [countInOn]);

  useEffect(() => {
    let rafId = 0;
    let lastTs = 0;
    const tick = (ts: number) => {
      if (ts - lastTs > 95) {
        lastTs = ts;
        const r = ampEngine.readPitch(tuning, noiseFloorDb);
        if (r && r.hasSignal && r.frequency > 0 && r.clarity >= 0.7) {
          setLiveReadout({ note: `${r.noteNameEs} (${r.noteName}${r.octave})`, cents: Math.round(r.cents) });
        } else {
          setLiveReadout((prev) => (prev.note === '--' ? prev : { note: '--', cents: 0 }));
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [tuning, noiseFloorDb]);

  const handleSelectTrack = (trackIndex: number) => {
    const api = apiRef.current;
    if (!api?.score) return;
    const tr = api.score.tracks[trackIndex];
    if (!tr) return;
    setSelectedTrackIdx(trackIndex);
    api.renderTracks([tr]);
  };

  const handleToggleMuteSelectedTrack = () => {
    const api = apiRef.current;
    if (!api?.score) return;
    const tr = api.score.tracks[selectedTrackIdx];
    if (!tr) return;
    const nextMuted = !guitarMuted;
    setGuitarMuted(nextMuted);
    api.changeTrackMute([tr], nextMuted);
  };

  const handleFileUpload = async (file: File) => {
    setUploadError(null);
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    const title = file.name.replace(/\.[^.]+$/, '');

    try {
      let entry: StoredTabEntry;
      if (ext === 'txt' || ext === 'atex') {
        const text = await file.text();
        const tex = asciiTabToAlphaTex(text, { title, bpm: 85 });
        entry = {
          id: `user-${Date.now()}`,
          title,
          artist: 'Subida local',
          level: 'Personal',
          format: 'alphatex',
          fileName: file.name,
          texContent: tex,
          createdAt: Date.now(),
        };
      } else if (['gp', 'gp3', 'gp4', 'gp5', 'gpx', 'gp7', 'xml', 'musicxml', 'mxl'].includes(ext)) {
        const buffer = await file.arrayBuffer();
        entry = {
          id: `user-${Date.now()}`,
          title,
          artist: `.${ext.toUpperCase()}`,
          level: 'Personal',
          format: 'binary',
          fileName: file.name,
          binaryData: buffer,
          createdAt: Date.now(),
        };
      } else {
        setUploadError('Formato no soportado. Usa .gp, .gp3–.gp7, .gpx, .musicxml, .mxl, .atex o .txt.');
        return;
      }

      await saveUserTab(entry);
      const updated = await listUserTabs();
      setUserTabs(updated);
      setActiveTabId(entry.id);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Error al importar el archivo.');
    }
  };

  const handleImportAscii = async () => {
    setUploadError(null);
    try {
      const tex = asciiTabToAlphaTex(asciiInput, { title: asciiTitle, bpm: asciiBpm });
      const entry: StoredTabEntry = {
        id: `user-${Date.now()}`,
        title: asciiTitle.trim() || 'Tab Pegada',
        artist: 'ASCII',
        level: 'Personal',
        format: 'alphatex',
        texContent: tex,
        bpmHint: asciiBpm,
        createdAt: Date.now(),
      };
      await saveUserTab(entry);
      const updated = await listUserTabs();
      setUserTabs(updated);
      setActiveTabId(entry.id);
      setShowAsciiModal(false);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Error leyendo la tab ASCII.');
    }
  };

  const handleDeleteTab = async (id: string) => {
    await deleteUserTab(id);
    const updated = await listUserTabs();
    setUserTabs(updated);
    if (activeTabId === id) setActiveTabId(STARTER_TABS[0].id);
  };

  return (
    <div className="view-grid-split">
      {/* Left Songbook & Uploader */}
      <aside className="panel panel-flex" style={{ gap: 7 }} aria-label="Cancionero y cargador de tabs">
        <div className="panel-head" style={{ marginBottom: 0 }}>
          <h2 className="panel-title">
            <FileMusic size={14} /> Tablaturas ({allTabs.length})
          </h2>
          <button
            id="btn-open-ascii-paste"
            type="button"
            className="btn btn-xs btn-ghost"
            onClick={() => setShowAsciiModal((s) => !s)}
          >
            <FilePlus2 size={11} /> {showAsciiModal ? 'Cerrar' : 'Pegar ASCII'}
          </button>
        </div>

        <div
          id="tab-upload-dropzone"
          className={`dropzone ${isDragging ? 'dragging' : ''}`}
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const f = e.dataTransfer.files?.[0];
            if (f) void handleFileUpload(f);
          }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 12 }}>
            <Upload size={14} /> Subir .gp / .gpx / .musicxml / .txt
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".gp,.gp3,.gp4,.gp5,.gpx,.gp7,.xml,.musicxml,.mxl,.atex,.txt"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFileUpload(f);
              e.target.value = '';
            }}
          />
        </div>

        {showAsciiModal && (
          <div
            style={{
              padding: 8,
              background: 'var(--bg-inset)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-md)',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                className="field-input"
                placeholder="Título"
                value={asciiTitle}
                onChange={(e) => setAsciiTitle(e.target.value)}
              />
              <input
                type="number"
                className="field-input"
                style={{ width: 70 }}
                min={40}
                max={200}
                value={asciiBpm}
                onChange={(e) => setAsciiBpm(Number(e.target.value))}
              />
            </div>
            <textarea
              className="ascii-textarea"
              value={asciiInput}
              onChange={(e) => setAsciiInput(e.target.value)}
              aria-label="Tab ASCII de 6 cuerdas"
            />
            <button
              id="btn-import-ascii-confirm"
              type="button"
              className="btn btn-xs btn-inv"
              onClick={() => void handleImportAscii()}
            >
              Convertir y practicar
            </button>
          </div>
        )}

        {uploadError && <div className="mono-strong">{uploadError}</div>}

        <div className="scroll-list">
          {allTabs.map((item) => (
            <div key={item.id} style={{ position: 'relative' }}>
              <button
                type="button"
                className={`list-card ${item.id === activeTab.id ? 'active' : ''}`}
                onClick={() => {
                  setUploadError(null);
                  setActiveTabId(item.id);
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span className="mono">{item.level.toUpperCase()}</span>
                  <span className="mono">{item.artist}</span>
                </div>
                <div className="list-title">{item.title}</div>
              </button>
              {!item.builtIn && (
                <button
                  type="button"
                  onClick={() => void handleDeleteTab(item.id)}
                  aria-label={`Eliminar ${item.title}`}
                  style={{
                    position: 'absolute',
                    right: 6,
                    bottom: 7,
                    border: 'none',
                    background: 'transparent',
                    color: item.id === activeTab.id ? 'var(--inv-fg)' : 'var(--fg-muted)',
                    padding: 2,
                  }}
                >
                  <Trash2 size={12} />
                </button>
              )}
            </div>
          ))}
        </div>
      </aside>

      {/* Right Interactive Sheet/Tab Canvas (Zero Page Scroll) */}
      <section className="panel panel-flex" style={{ gap: 8 }} aria-label="Reproductor interactivo de tablatura">
        <div className="panel-head" style={{ marginBottom: 0 }}>
          <h2 className="panel-title">{activeTab.title}</h2>
          <div className="meter-box">
            <span className={`led ${liveReadout.note !== '--' ? 'on' : ''}`} />
            <span className="mono-strong">
              Guitarra: {liveReadout.note}
              {liveReadout.note !== '--' ? ` (${liveReadout.cents > 0 ? '+' : ''}${liveReadout.cents}¢)` : ''}
            </span>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            flexWrap: 'wrap',
            padding: '5px 8px',
            background: 'var(--bg-inset)',
            border: '1px solid var(--border-hair)',
            borderRadius: 'var(--r-md)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <button
              id="btn-tab-playpause"
              type="button"
              className="btn btn-xs btn-inv"
              disabled={engineState !== 'ready'}
              onClick={() => apiRef.current?.playPause()}
            >
              {isPlaying ? <Pause size={12} /> : <Play size={12} fill="currentColor" />}
              <span>{isPlaying ? 'Pausar' : 'Reproducir'}</span>
            </button>
            <button
              id="btn-tab-stop"
              type="button"
              className="btn btn-xs btn-ghost"
              disabled={engineState !== 'ready'}
              onClick={() => apiRef.current?.stop()}
            >
              <Square size={10} fill="currentColor" />
            </button>
            <div className="segmented">
              {[0.5, 0.75, 0.9, 1.0].map((spd) => (
                <button
                  key={spd}
                  type="button"
                  className={Math.abs(speed - spd) < 0.02 ? 'active' : ''}
                  onClick={() => setSpeed(spd)}
                >
                  {Math.round(spd * 100)}%
                </button>
              ))}
            </div>
            <input
              type="range"
              className="bw-slider"
              min={25}
              max={125}
              value={Math.round(speed * 100)}
              onChange={(e) => setSpeed(Number(e.target.value) / 100)}
              style={{ width: 66 }}
              aria-label="Velocidad fina"
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`btn btn-xs ${loopEnabled ? 'btn-inv' : 'btn-ghost'}`}
              onClick={() => setLoopEnabled((v) => !v)}
            >
              <Repeat size={11} /> Bucle
            </button>
            <button
              type="button"
              className={`btn btn-xs ${metronomeOn ? 'btn-inv' : 'btn-ghost'}`}
              onClick={() => setMetronomeOn((v) => !v)}
            >
              <Timer size={11} /> Click
            </button>
            <button
              type="button"
              className={`btn btn-xs ${countInOn ? 'btn-inv' : 'btn-ghost'}`}
              onClick={() => setCountInOn((v) => !v)}
            >
              1-2-3-4
            </button>
            {tracks.length > 1 && (
              <select
                className="io-select"
                style={{ maxWidth: 120 }}
                value={selectedTrackIdx}
                onChange={(e) => handleSelectTrack(Number(e.target.value))}
              >
                {tracks.map((tr) => (
                  <option key={tr.index} value={tr.index}>
                    {tr.name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              className={`btn btn-xs ${guitarMuted ? 'btn-dashed' : 'btn-ghost'}`}
              onClick={handleToggleMuteSelectedTrack}
            >
              {guitarMuted ? <VolumeX size={11} /> : <Volume2 size={11} />}
              <span>{guitarMuted ? 'Guitarra Mute' : 'Silenciar tab'}</span>
            </button>
          </div>
        </div>

        {engineState === 'loading' && <div className="mono">Cargando motor de tablaturas...</div>}
        {engineState === 'ready' && soundFontProgress > 0 && soundFontProgress < 100 && (
          <div className="mono">Cargando SoundFont ({soundFontProgress}%)...</div>
        )}
        {engineError && <div className="mono-strong">{engineError}</div>}

        <div ref={scrollWrapRef} className="tab-paper-shell">
          <div ref={containerRef} />
        </div>
      </section>
    </div>
  );
};
