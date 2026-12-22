import type { CabinetType, ReverbType } from './cabinetIR';

export type DriveType = 'clean' | 'tube' | 'crunch' | 'high-gain' | 'nu-metal';
export type InputChannelMode = 'mix' | 'ch1' | 'ch2';
export type PresetBank = 'Blues' | 'Nu Metal' | 'Personal';

export interface AmpSettings {
  presetId: string;
  inputGain: number; // 0.2 .. 2.5
  tightLowCut: boolean; // pre-drive HPF 140Hz — keeps Drop D / Drop C palm mutes tight!
  gateEnabled: boolean;
  gateThresholdDb: number; // -75 .. -20
  compEnabled: boolean;
  compAmount: number; // 0 .. 100
  driveEnabled: boolean;
  driveType: DriveType;
  drive: number; // 0 .. 100
  bass: number; // -12 .. 12 dB
  mid: number; // -12 .. 12 dB
  treble: number; // -12 .. 12 dB
  cabinet: CabinetType;
  chorusEnabled: boolean;
  chorusMix: number; // 0 .. 100
  delayEnabled: boolean;
  delayTimeMs: number; // 80 .. 750
  delayFeedback: number; // 0 .. 75
  delayMix: number; // 0 .. 70
  reverbEnabled: boolean;
  reverbType: ReverbType;
  reverbMix: number; // 0 .. 75
  master: number; // 0 .. 100
  monitorMuted: boolean;
}

export interface AmpPreset {
  id: string;
  name: string;
  bank: PresetBank;
  shortcut: string; // '1'..'9','0'
  recommendedTuning: string;
  description: string;
  settings: AmpSettings;
}

export const AMP_PRESETS: AmpPreset[] = [
  // ===== BANCO BLUES (Teclas 1–5) =====
  {
    id: 'blues-texas-clean',
    name: 'Texas Clean',
    bank: 'Blues',
    shortcut: '1',
    recommendedTuning: 'standard',
    description: 'Limpio con brillo de combo 2x10 y Spring Reverb. Ideal para acordes y púa limpia.',
    settings: {
      presetId: 'blues-texas-clean',
      inputGain: 1.05,
      tightLowCut: false,
      gateEnabled: true,
      gateThresholdDb: -58,
      compEnabled: true,
      compAmount: 35,
      driveEnabled: false,
      driveType: 'clean',
      drive: 16,
      bass: 1.5,
      mid: 1.0,
      treble: 2.5,
      cabinet: 'blues-2x10',
      chorusEnabled: false,
      chorusMix: 20,
      delayEnabled: false,
      delayTimeMs: 300,
      delayFeedback: 22,
      delayMix: 16,
      reverbEnabled: true,
      reverbType: 'spring',
      reverbMix: 28,
      master: 78,
      monitorMuted: false,
    },
  },
  {
    id: 'blues-delta-tweed',
    name: 'Delta Tweed',
    bank: 'Blues',
    shortcut: '2',
    recommendedTuning: 'standard',
    description: 'Borde de ruptura cálido: suave si tocas flojo, ruge cuando acentúas la púa.',
    settings: {
      presetId: 'blues-delta-tweed',
      inputGain: 1.15,
      tightLowCut: false,
      gateEnabled: true,
      gateThresholdDb: -55,
      compEnabled: true,
      compAmount: 28,
      driveEnabled: true,
      driveType: 'tube',
      drive: 34,
      bass: 2.0,
      mid: 2.5,
      treble: 1.0,
      cabinet: 'tweed-1x12',
      chorusEnabled: false,
      chorusMix: 15,
      delayEnabled: false,
      delayTimeMs: 260,
      delayFeedback: 20,
      delayMix: 14,
      reverbEnabled: true,
      reverbType: 'spring',
      reverbMix: 26,
      master: 75,
      monitorMuted: false,
    },
  },
  {
    id: 'blues-tube-crunch',
    name: 'Tube Blues',
    bank: 'Blues',
    shortcut: '3',
    recommendedTuning: 'half-step-down',
    description: 'Overdrive estilo Tube Screamer con medios cremosos (+4 dB) para fraseo Blues.',
    settings: {
      presetId: 'blues-tube-crunch',
      inputGain: 1.2,
      tightLowCut: true,
      gateEnabled: true,
      gateThresholdDb: -52,
      compEnabled: true,
      compAmount: 30,
      driveEnabled: true,
      driveType: 'tube',
      drive: 54,
      bass: 1.0,
      mid: 4.0,
      treble: 1.5,
      cabinet: 'tweed-1x12',
      chorusEnabled: false,
      chorusMix: 15,
      delayEnabled: false,
      delayTimeMs: 290,
      delayFeedback: 22,
      delayMix: 18,
      reverbEnabled: true,
      reverbType: 'spring',
      reverbMix: 30,
      master: 74,
      monitorMuted: false,
    },
  },
  {
    id: 'blues-chicago-lead',
    name: 'Chicago Lead',
    bank: 'Blues',
    shortcut: '4',
    recommendedTuning: 'standard',
    description: 'Crunch British + slapback delay corto para solos de pentatónica con cuerpo.',
    settings: {
      presetId: 'blues-chicago-lead',
      inputGain: 1.25,
      tightLowCut: false,
      gateEnabled: true,
      gateThresholdDb: -50,
      compEnabled: false,
      compAmount: 20,
      driveEnabled: true,
      driveType: 'crunch',
      drive: 62,
      bass: 2.0,
      mid: 3.5,
      treble: 2.0,
      cabinet: 'british-2x12',
      chorusEnabled: false,
      chorusMix: 15,
      delayEnabled: true,
      delayTimeMs: 140,
      delayFeedback: 18,
      delayMix: 20,
      reverbEnabled: true,
      reverbType: 'room',
      reverbMix: 24,
      master: 72,
      monitorMuted: false,
    },
  },
  {
    id: 'blues-slow-ballad',
    name: 'Slow Blues Hall',
    bank: 'Blues',
    shortcut: '5',
    recommendedTuning: 'standard',
    description: 'Sustain sedoso con reverb Hall amplio para blues lento en 6/8.',
    settings: {
      presetId: 'blues-slow-ballad',
      inputGain: 1.1,
      tightLowCut: false,
      gateEnabled: true,
      gateThresholdDb: -56,
      compEnabled: true,
      compAmount: 42,
      driveEnabled: true,
      driveType: 'tube',
      drive: 40,
      bass: 1.5,
      mid: 2.0,
      treble: 1.0,
      cabinet: 'blues-2x10',
      chorusEnabled: false,
      chorusMix: 20,
      delayEnabled: true,
      delayTimeMs: 360,
      delayFeedback: 30,
      delayMix: 22,
      reverbEnabled: true,
      reverbType: 'hall',
      reverbMix: 38,
      master: 74,
      monitorMuted: false,
    },
  },

  // ===== BANCO NU METAL (Teclas 6–0) =====
  {
    id: 'numetal-drop-d-chug',
    name: 'Drop D Chug',
    bank: 'Nu Metal',
    shortcut: '6',
    recommendedTuning: 'drop-d',
    description: 'Riff pesado con Tight Low-Cut, Noise Gate firme y caja Recto 4x12 para palm mutes.',
    settings: {
      presetId: 'numetal-drop-d-chug',
      inputGain: 1.25,
      tightLowCut: true,
      gateEnabled: true,
      gateThresholdDb: -44,
      compEnabled: false,
      compAmount: 15,
      driveEnabled: true,
      driveType: 'nu-metal',
      drive: 82,
      bass: 3.5,
      mid: -4.5,
      treble: 4.0,
      cabinet: 'recto-4x12',
      chorusEnabled: false,
      chorusMix: 10,
      delayEnabled: false,
      delayTimeMs: 280,
      delayFeedback: 18,
      delayMix: 12,
      reverbEnabled: true,
      reverbType: 'room',
      reverbMix: 10,
      master: 68,
      monitorMuted: false,
    },
  },
  {
    id: 'numetal-2000s-scooped',
    name: '2000s Scooped',
    bank: 'Nu Metal',
    shortcut: '7',
    recommendedTuning: 'drop-c-sharp',
    description: 'Clásico EQ en V de los 2000s: medios recortados (-6.5 dB), graves profundos y ataque filoso.',
    settings: {
      presetId: 'numetal-2000s-scooped',
      inputGain: 1.3,
      tightLowCut: true,
      gateEnabled: true,
      gateThresholdDb: -41,
      compEnabled: false,
      compAmount: 10,
      driveEnabled: true,
      driveType: 'nu-metal',
      drive: 90,
      bass: 4.5,
      mid: -6.5,
      treble: 5.0,
      cabinet: 'recto-4x12',
      chorusEnabled: false,
      chorusMix: 10,
      delayEnabled: false,
      delayTimeMs: 300,
      delayFeedback: 15,
      delayMix: 10,
      reverbEnabled: false,
      reverbType: 'room',
      reverbMix: 8,
      master: 66,
      monitorMuted: false,
    },
  },
  {
    id: 'numetal-drop-c-tight',
    name: 'Drop C Tight',
    bank: 'Nu Metal',
    shortcut: '8',
    recommendedTuning: 'drop-c',
    description: 'Máxima definición en afinaciones graves Drop C sin embarrar el palm mute.',
    settings: {
      presetId: 'numetal-drop-c-tight',
      inputGain: 1.25,
      tightLowCut: true,
      gateEnabled: true,
      gateThresholdDb: -40,
      compEnabled: false,
      compAmount: 15,
      driveEnabled: true,
      driveType: 'high-gain',
      drive: 78,
      bass: 1.5,
      mid: -2.0,
      treble: 4.5,
      cabinet: 'modern-4x12',
      chorusEnabled: false,
      chorusMix: 10,
      delayEnabled: false,
      delayTimeMs: 260,
      delayFeedback: 15,
      delayMix: 10,
      reverbEnabled: false,
      reverbType: 'room',
      reverbMix: 8,
      master: 68,
      monitorMuted: false,
    },
  },
  {
    id: 'numetal-clean-chorus',
    name: 'Intro Chorus',
    bank: 'Nu Metal',
    shortcut: '9',
    recommendedTuning: 'drop-d',
    description: 'El contraste limpio frío con Chorus + Delay + Hall típico de intros Nu Metal.',
    settings: {
      presetId: 'numetal-clean-chorus',
      inputGain: 1.0,
      tightLowCut: false,
      gateEnabled: true,
      gateThresholdDb: -58,
      compEnabled: true,
      compAmount: 48,
      driveEnabled: false,
      driveType: 'clean',
      drive: 8,
      bass: 0.0,
      mid: -2.0,
      treble: 3.5,
      cabinet: 'blues-2x10',
      chorusEnabled: true,
      chorusMix: 52,
      delayEnabled: true,
      delayTimeMs: 390,
      delayFeedback: 36,
      delayMix: 30,
      reverbEnabled: true,
      reverbType: 'hall',
      reverbMix: 42,
      master: 76,
      monitorMuted: false,
    },
  },
  {
    id: 'numetal-lead-octave',
    name: 'Octave Heavy',
    bank: 'Nu Metal',
    shortcut: '0',
    recommendedTuning: 'drop-d',
    description: 'Distorsión articulada con medios arriba para riffs de octavas y melodías pesadas.',
    settings: {
      presetId: 'numetal-lead-octave',
      inputGain: 1.25,
      tightLowCut: true,
      gateEnabled: true,
      gateThresholdDb: -45,
      compEnabled: false,
      compAmount: 15,
      driveEnabled: true,
      driveType: 'high-gain',
      drive: 84,
      bass: 2.0,
      mid: 2.5,
      treble: 3.5,
      cabinet: 'modern-4x12',
      chorusEnabled: false,
      chorusMix: 12,
      delayEnabled: true,
      delayTimeMs: 320,
      delayFeedback: 26,
      delayMix: 20,
      reverbEnabled: true,
      reverbType: 'room',
      reverbMix: 16,
      master: 68,
      monitorMuted: false,
    },
  },
];

const CUSTOM_PRESETS_KEY = 'fretlab_custom_presets_v2';

export function loadCustomPresets(): AmpPreset[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AmpPreset[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomPreset(name: string, settings: AmpSettings): AmpPreset[] {
  const existing = loadCustomPresets();
  const id = `custom-${Date.now()}`;
  const next: AmpPreset[] = [
    ...existing,
    {
      id,
      name: name.trim() || 'Mi Tono',
      bank: 'Personal',
      shortcut: '',
      recommendedTuning: 'standard',
      description: 'Configuración personal guardada localmente.',
      settings: { ...settings, presetId: id },
    },
  ];
  try {
    localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function deleteCustomPreset(id: string): AmpPreset[] {
  const next = loadCustomPresets().filter((p) => p.id !== id);
  try {
    localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}
