import type { CabinetType, ReverbType } from './cabinetIR';

export type DriveType = 'clean' | 'tube' | 'crunch' | 'high-gain';
export type InputChannelMode = 'mix' | 'ch1' | 'ch2';

export interface AmpSettings {
  presetId: string;
  inputGain: number; // 0.2 .. 2.5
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
  category: string;
  description: string;
  settings: AmpSettings;
}

export const AMP_PRESETS: AmpPreset[] = [
  {
    id: 'clean-studio',
    name: 'Limpio Estudio',
    category: 'Limpio',
    description: 'Cristalino y balanceado. Ideal para acordes, ejercicios y afinación clara.',
    settings: {
      presetId: 'clean-studio',
      inputGain: 1.0,
      gateEnabled: true,
      gateThresholdDb: -58,
      compEnabled: true,
      compAmount: 35,
      driveEnabled: false,
      driveType: 'clean',
      drive: 12,
      bass: 1.5,
      mid: 0.5,
      treble: 2.0,
      cabinet: 'tweed-1x12',
      chorusEnabled: false,
      chorusMix: 25,
      delayEnabled: false,
      delayTimeMs: 320,
      delayFeedback: 28,
      delayMix: 22,
      reverbEnabled: true,
      reverbType: 'room',
      reverbMix: 22,
      master: 78,
      monitorMuted: false,
    },
  },
  {
    id: 'warm-blues',
    name: 'Blues Valvular',
    category: 'Crunch',
    description: 'Calidez de tubo suave que responde a la fuerza de tu púa.',
    settings: {
      presetId: 'warm-blues',
      inputGain: 1.15,
      gateEnabled: true,
      gateThresholdDb: -54,
      compEnabled: true,
      compAmount: 30,
      driveEnabled: true,
      driveType: 'tube',
      drive: 42,
      bass: 2.0,
      mid: 3.0,
      treble: 1.0,
      cabinet: 'tweed-1x12',
      chorusEnabled: false,
      chorusMix: 20,
      delayEnabled: false,
      delayTimeMs: 280,
      delayFeedback: 25,
      delayMix: 18,
      reverbEnabled: true,
      reverbType: 'spring',
      reverbMix: 30,
      master: 74,
      monitorMuted: false,
    },
  },
  {
    id: 'classic-rock',
    name: 'Rock Clásico',
    category: 'Rock',
    description: 'Saturación British con pegada en medios para riffs y power chords.',
    settings: {
      presetId: 'classic-rock',
      inputGain: 1.2,
      gateEnabled: true,
      gateThresholdDb: -50,
      compEnabled: false,
      compAmount: 20,
      driveEnabled: true,
      driveType: 'crunch',
      drive: 66,
      bass: 2.5,
      mid: 2.0,
      treble: 3.0,
      cabinet: 'british-2x12',
      chorusEnabled: false,
      chorusMix: 15,
      delayEnabled: true,
      delayTimeMs: 340,
      delayFeedback: 22,
      delayMix: 14,
      reverbEnabled: true,
      reverbType: 'room',
      reverbMix: 20,
      master: 72,
      monitorMuted: false,
    },
  },
  {
    id: 'modern-riff',
    name: 'Riff Moderno',
    category: 'High-Gain',
    description: 'Alta ganancia controlada con Noise Gate firme y caja 4x12.',
    settings: {
      presetId: 'modern-riff',
      inputGain: 1.25,
      gateEnabled: true,
      gateThresholdDb: -44,
      compEnabled: false,
      compAmount: 15,
      driveEnabled: true,
      driveType: 'high-gain',
      drive: 82,
      bass: 3.5,
      mid: -2.0,
      treble: 4.0,
      cabinet: 'modern-4x12',
      chorusEnabled: false,
      chorusMix: 10,
      delayEnabled: false,
      delayTimeMs: 300,
      delayFeedback: 20,
      delayMix: 15,
      reverbEnabled: true,
      reverbType: 'room',
      reverbMix: 14,
      master: 68,
      monitorMuted: false,
    },
  },
  {
    id: 'ambient-clean',
    name: 'Clean Ambiental',
    category: 'Modulación',
    description: 'Chorus estéreo, delay espaciado y reverb Hall para arpegios.',
    settings: {
      presetId: 'ambient-clean',
      inputGain: 1.0,
      gateEnabled: true,
      gateThresholdDb: -58,
      compEnabled: true,
      compAmount: 45,
      driveEnabled: false,
      driveType: 'clean',
      drive: 10,
      bass: 0.5,
      mid: -1.0,
      treble: 3.0,
      cabinet: 'tweed-1x12',
      chorusEnabled: true,
      chorusMix: 42,
      delayEnabled: true,
      delayTimeMs: 380,
      delayFeedback: 38,
      delayMix: 30,
      reverbEnabled: true,
      reverbType: 'hall',
      reverbMix: 42,
      master: 76,
      monitorMuted: false,
    },
  },
  {
    id: 'acoustic-direct',
    name: 'Acústico / Directo',
    category: 'Acústico',
    description: 'Respuesta transparente y natural para electroacústica o práctica seca.',
    settings: {
      presetId: 'acoustic-direct',
      inputGain: 1.0,
      gateEnabled: false,
      gateThresholdDb: -62,
      compEnabled: true,
      compAmount: 25,
      driveEnabled: false,
      driveType: 'clean',
      drive: 0,
      bass: 0,
      mid: 0,
      treble: 1.5,
      cabinet: 'acoustic-body',
      chorusEnabled: false,
      chorusMix: 15,
      delayEnabled: false,
      delayTimeMs: 300,
      delayFeedback: 20,
      delayMix: 15,
      reverbEnabled: true,
      reverbType: 'room',
      reverbMix: 18,
      master: 80,
      monitorMuted: false,
    },
  },
];

const CUSTOM_PRESETS_KEY = 'fretlab_custom_presets_v1';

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
      name: name.trim() || 'Mi Preset',
      category: 'Personal',
      description: 'Configuración guardada localmente en tu navegador.',
      settings: { ...settings, presetId: id },
    },
  ];
  try {
    localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(next));
  } catch {
    // ignore quota issues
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
