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
import { GUITAR_TUNINGS } from '../audio/musicTheory';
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
  const [asciiBpm, setAsciiBpm] = useState(84);
  const [asciiInput, setAsciiInput] = useState(ASCII_PLACEHOLDER);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [liveReadout, setLiveReadout] = useState<{ note: string; clarity: number; cents: number }>({
    note: '--',
    clarity: 0,
    cents: 0,
  });

  const containerRef = useRef<HTMLDivElement | null>(null);
  const scrollWrapRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<AlphaTabTypes.AlphaTabApi | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const allTabs = [...userTabs, ...STARTER_TABS];
  const activeTab = allTabs.find((t) => t.id === activeTabId) ?? STARTER_TABS[0];
  const tuning = GUITAR_TUNINGS.find((t) => t.id === tuningId) ?? GUITAR_TUNINGS[0];

  // Load saved IndexedDB tabs on mount
  useEffect(() => {
    void listUserTabs().then((items) => setUserTabs(items));
  }, []);

  // Initialize alphaTab lazily from Cloudflare immutable static assets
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
        settings.display.scale = 1.05;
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
          if (e.total > 0) {
            setSoundFontProgress(Math.round((e.loaded / e.total) * 100));
          }
        });

        instance.playerReady.on(() => {
          if (!cancelled) setSoundFontProgress(100);
        });

        instance.playerStateChanged.on((e) => {
          if (!cancelled) {
            setIsPlaying(e.state === at.synth.PlayerState.Playing);
          }
        });

        instance.scoreLoaded.on((score) => {
          if (cancelled) return;
          const nextTracks = score.tracks.map((tr, idx) => ({
            index: idx,
            name: tr.name || `Pista ${idx + 1}`,
          }));
          setTracks(nextTracks);
          setSelectedTrackIdx(0);
          setGuitarMuted(false);
        });

        instance.error.on((err) => {
          if (!cancelled) {
            setUploadError(err.message || 'No se pudo leer este archivo de tablatura.');
          }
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
          // ignore cleanup errors
        }
      }
      apiRef.current = null;
    };
  }, []);

  // Load selected tab into alphaTab whenever activeTab or engine readiness changes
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
      const message = err instanceof Error ? err.message : 'No se pudo cargar la tablatura seleccionada.';
      queueMicrotask(() => setUploadError(message));
    }
  }, [activeTab, engineState]);

  // Keep player speed, loop, metronome & count-in synced
  useEffect(() => {
    const api = apiRef.current;
    if (!api) return;
    api.playbackSpeed = speed;
  }, [speed]);

  useEffect(() => {
    const api = apiRef.current;
    if (!api) return;
    api.isLooping = loopEnabled;
  }, [loopEnabled]);

  useEffect(() => {
    const api = apiRef.current;
    if (!api) return;
    api.metronomeVolume = metronomeOn ? 0.85 : 0;
  }, [metronomeOn]);

  useEffect(() => {
    const api = apiRef.current;
    if (!api) return;
    api.countInVolume = countInOn ? 0.85 : 0;
  }, [countInOn]);

  // Live Pre-FX guitar companion pitch strip (lightweight throttled RAF)
  useEffect(() => {
    let rafId = 0;
    let lastTs = 0;
    const tick = (ts: number) => {
      if (ts - lastTs > 95) {
        lastTs = ts;
        const r = ampEngine.readPitch(tuning, noiseFloorDb);
        if (r && r.hasSignal && r.frequency > 0 && r.clarity >= 0.7) {
          setLiveReadout({
            note: `${r.noteNameEs} (${r.noteName}${r.octave})`,
            clarity: Math.round(r.clarity * 100),
            cents: Math.round(r.cents),
          });
        } else {
          setLiveReadout((prev) => (prev.note === '--' ? prev : { note: '--', clarity: 0, cents: 0 }));
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [tuning, noiseFloorDb]);

  const handleSelectTrack = (trackIndex: number) => {
    const api = apiRef.current;
    if (!api || !api.score) return;
    const track = api.score.tracks[trackIndex];
    if (!track) return;
    setSelectedTrackIdx(trackIndex);
    api.renderTracks([track]);
  };

  const handleToggleMuteSelectedTrack = () => {
    const api = apiRef.current;
    if (!api || !api.score) return;
    const track = api.score.tracks[selectedTrackIdx];
    if (!track) return;
    const nextMuted = !guitarMuted;
    setGuitarMuted(nextMuted);
    api.changeTrackMute([track], nextMuted);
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
          artist: 'Subida local (Texto)',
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
          artist: `Archivo .${ext.toUpperCase()}`,
          level: 'Personal',
          format: 'binary',
          fileName: file.name,
          binaryData: buffer,
          createdAt: Date.now(),
        };
      } else {
        setUploadError('Formato no soportado. Sube archivos .gp, .gp3–.gp7, .gpx, .musicxml, .xml, .mxl, .atex o .txt.');
        return;
      }

      await saveUserTab(entry);
      const updated = await listUserTabs();
      setUserTabs(updated);
      setActiveTabId(entry.id);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'No se pudo importar el archivo.');
    }
  };

  const handleImportAscii = async () => {
    setUploadError(null);
    try {
      const tex = asciiTabToAlphaTex(asciiInput, { title: asciiTitle, bpm: asciiBpm });
      const entry: StoredTabEntry = {
        id: `user-${Date.now()}`,
        title: asciiTitle.trim() || 'Tab Pegada',
        artist: 'ASCII / alphaTex',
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
      setUploadError(err instanceof Error ? err.message : 'Error interpretando la tablatura ASCII.');
    }
  };

  const handleDeleteTab = async (id: string) => {
    await deleteUserTab(id);
    const updated = await listUserTabs();
    setUserTabs(updated);
    if (activeTabId === id) {
      setActiveTabId(STARTER_TABS[0].id);
    }
  };

  return (
    <div className="tabs-layout">
      {/* Left Songbook & Upload Sidebar */}
      <aside className="chassis-panel" aria-label="Cancionero y cargador de tabs">
        <div className="panel-header" style={{ marginBottom: 10 }}>
          <div>
            <h2 className="panel-title">
              <FileMusic size={16} color="var(--amber)" /> Mis Tablaturas
            </h2>
            <p className="panel-subtitle">Guardadas localmente en tu navegador</p>
          </div>
        </div>

        {/* Drag & drop uploader */}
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
            const file = e.dataTransfer.files?.[0];
            if (file) void handleFileUpload(file);
          }}
        >
          <Upload size={18} color="var(--amber)" style={{ marginBottom: 6 }} />
          <div style={{ fontWeight: 600, fontSize: 13 }}>Subir Guitar Pro / MusicXML / TXT</div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 3 }}>
            .gp · .gp3–.gp7 · .gpx · .musicxml · .mxl · .txt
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

        <button
          id="btn-open-ascii-paste"
          type="button"
          className="btn btn-sm"
          style={{ width: '100%', marginTop: 8 }}
          onClick={() => setShowAsciiModal((s) => !s)}
        >
          <FilePlus2 size={14} />
          <span>{showAsciiModal ? 'Ocultar pegado de tab ASCII' : 'Pegar tab en texto (e| B| G| D| A| E|)'}</span>
        </button>

        {showAsciiModal && (
          <div
            style={{
              marginTop: 10,
              padding: 10,
              background: 'var(--bg-inset)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--radius-md)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <input
              className="field-input"
              placeholder="Título de la canción o riff"
              value={asciiTitle}
              onChange={(e) => setAsciiTitle(e.target.value)}
            />
            <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12 }}>
              <span>Tempo (BPM):</span>
              <input
                type="number"
                className="field-input"
                style={{ width: 84 }}
                min={40}
                max={200}
                value={asciiBpm}
                onChange={(e) => setAsciiBpm(Number(e.target.value))}
              />
            </label>
            <textarea
              className="ascii-textarea"
              value={asciiInput}
              onChange={(e) => setAsciiInput(e.target.value)}
              aria-label="Tablatura en texto plano de 6 cuerdas"
            />
            <button
              id="btn-import-ascii-confirm"
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => void handleImportAscii()}
            >
              Convertir y practicar tab
            </button>
          </div>
        )}

        {uploadError && (
          <p style={{ color: 'var(--crimson)', fontSize: 12, marginTop: 8 }}>{uploadError}</p>
        )}

        <div className="section-label" style={{ marginTop: 16 }}>
          Cancionero ({allTabs.length})
        </div>
        <div className="drill-list">
          {allTabs.map((item) => (
            <div key={item.id} style={{ position: 'relative' }}>
              <button
                type="button"
                className={`drill-item ${item.id === activeTab.id ? 'active' : ''}`}
                onClick={() => setActiveTabId(item.id)}
              >
                <div className="drill-meta">
                  <span>{item.level}</span>
                  <span>{item.artist}</span>
                </div>
                <div className="drill-name">{item.title}</div>
              </button>
              {!item.builtIn && (
                <button
                  type="button"
                  onClick={() => void handleDeleteTab(item.id)}
                  aria-label={`Eliminar tablatura ${item.title}`}
                  style={{
                    position: 'absolute',
                    right: 8,
                    bottom: 10,
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--text-muted)',
                    padding: 4,
                  }}
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          ))}
        </div>
      </aside>

      {/* Main Interactive Tab Player */}
      <section className="chassis-panel" aria-label="Reproductor interactivo de tablatura">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">{activeTab.title}</h2>
            <p className="panel-subtitle">
              Arrastra sobre compases en la tablatura para crear un bucle A–B · Tu guitarra suena en paralelo por el ampli
            </p>
          </div>

          <div className="meter-wrap" title="Lectura Pre-FX en tiempo real de tu guitarra conectada">
            <span className={`led-dot ${liveReadout.note !== '--' ? 'green' : ''}`} />
            <span className="mono-stat">
              Tu guitarra: <strong style={{ color: 'var(--text-primary)' }}>{liveReadout.note}</strong>
              {liveReadout.note !== '--' ? ` (${liveReadout.cents > 0 ? '+' : ''}${liveReadout.cents}¢)` : ''}
            </span>
          </div>
        </div>

        {/* Player Transport & Practice Controls */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
            padding: '10px 12px',
            background: 'var(--bg-inset)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-md)',
            marginBottom: 14,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              id="btn-tab-playpause"
              type="button"
              className="btn btn-sm btn-primary"
              disabled={engineState !== 'ready'}
              onClick={() => apiRef.current?.playPause()}
            >
              {isPlaying ? <Pause size={14} /> : <Play size={14} fill="currentColor" />}
              <span>{isPlaying ? 'Pausar' : 'Reproducir'}</span>
            </button>

            <button
              id="btn-tab-stop"
              type="button"
              className="btn btn-sm btn-ghost"
              disabled={engineState !== 'ready'}
              onClick={() => apiRef.current?.stop()}
            >
              <Square size={12} fill="currentColor" /> Detener
            </button>

            <div className="segmented" role="group" aria-label="Velocidad de práctica">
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

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <input
                type="range"
                className="studio-slider"
                min={25}
                max={125}
                value={Math.round(speed * 100)}
                onChange={(e) => setSpeed(Number(e.target.value) / 100)}
                style={{ width: 80 }}
                aria-label="Ajuste fino de velocidad"
              />
              <span className="mono-stat">{Math.round(speed * 100)}%</span>
            </label>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`btn btn-sm ${loopEnabled ? 'btn-connected' : 'btn-ghost'}`}
              onClick={() => setLoopEnabled((v) => !v)}
              title="Repetir en bucle el tramo seleccionado o toda la tab"
            >
              <Repeat size={13} /> Bucle
            </button>

            <button
              type="button"
              className={`btn btn-sm ${metronomeOn ? 'btn-connected' : 'btn-ghost'}`}
              onClick={() => setMetronomeOn((v) => !v)}
            >
              <Timer size={13} /> Metrónomo
            </button>

            <button
              type="button"
              className={`btn btn-sm ${countInOn ? 'btn-connected' : 'btn-ghost'}`}
              onClick={() => setCountInOn((v) => !v)}
              title="Cuenta 1-2-3-4 antes de arrancar"
            >
              Cuenta 4
            </button>

            {tracks.length > 1 && (
              <select
                className="io-select"
                value={selectedTrackIdx}
                onChange={(e) => handleSelectTrack(Number(e.target.value))}
                aria-label="Seleccionar pista de la canción"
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
              className={`btn btn-sm ${guitarMuted ? 'btn-danger' : 'btn-ghost'}`}
              onClick={handleToggleMuteSelectedTrack}
              title="Silencia la pista de guitarra de la tab para tocar tú sobre el acompañamiento"
            >
              {guitarMuted ? <VolumeX size={13} /> : <Volume2 size={13} />}
              <span>{guitarMuted ? 'Pista silenciada' : 'Silenciar guitarra tab'}</span>
            </button>
          </div>
        </div>

        {engineState === 'loading' && (
          <p className="mono-stat" style={{ marginBottom: 10 }}>
            Cargando motor de tablaturas y SoundFont desde Cloudflare Edge...
          </p>
        )}
        {engineState === 'ready' && soundFontProgress > 0 && soundFontProgress < 100 && (
          <p className="mono-stat" style={{ marginBottom: 10 }}>
            Descargando banco de sonido ({soundFontProgress}%)...
          </p>
        )}
        {engineError && (
          <p style={{ color: 'var(--crimson)', fontSize: 13, marginBottom: 10 }}>{engineError}</p>
        )}

        {/* Warm High-Contrast Sheet & Tab Paper Container */}
        <div ref={scrollWrapRef} className="tab-paper-shell">
          <div ref={containerRef} />
        </div>
      </section>
    </div>
  );
};
