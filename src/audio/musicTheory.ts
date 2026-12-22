export interface TuningString {
  stringNumber: number; // 6 = thickest, 1 = thinnest
  name: string;
  labelEs: string;
  midi: number;
  frequency: number;
}

export interface GuitarTuning {
  id: string;
  name: string;
  shortName: string;
  strings: TuningString[]; // ordered from 6 to 1
}

export interface ChordDefinition {
  id: string;
  symbol: string;
  nameEs: string;
  frets: (number | null)[]; // [str6, str5, str4, str3, str2, str1]; null = muted, 0 = open
  fingers: (number | null)[]; // 1..4
  pitchClasses: number[]; // 0=C .. 11=B
  rootPitchClass: number;
  tipEs: string;
}

export const NOTE_NAMES_SHARP = [
  'C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B',
] as const;

export const NOTE_NAMES_ES = [
  'Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si',
] as const;

export function midiToFrequency(midi: number, a4 = 440): number {
  return a4 * Math.pow(2, (midi - 69) / 12);
}

export function frequencyToMidi(freq: number, a4 = 440): number {
  if (freq <= 0) return 0;
  return 69 + 12 * Math.log2(freq / a4);
}

export function midiToNoteInfo(midi: number): {
  midi: number;
  pitchClass: number;
  octave: number;
  name: string;
  nameEs: string;
  fullName: string;
  fullNameEs: string;
} {
  const rounded = Math.round(midi);
  const pitchClass = ((rounded % 12) + 12) % 12;
  const octave = Math.floor(rounded / 12) - 1;
  const name = NOTE_NAMES_SHARP[pitchClass];
  const nameEs = NOTE_NAMES_ES[pitchClass];
  return {
    midi: rounded,
    pitchClass,
    octave,
    name,
    nameEs,
    fullName: `${name}${octave}`,
    fullNameEs: `${nameEs} (${name}${octave})`,
  };
}

export function centsBetween(freqA: number, freqB: number): number {
  if (freqA <= 0 || freqB <= 0) return 0;
  return 1200 * Math.log2(freqA / freqB);
}

function makeString(stringNumber: number, midi: number): TuningString {
  const info = midiToNoteInfo(midi);
  return {
    stringNumber,
    name: `${info.name}${info.octave}`,
    labelEs: `${info.nameEs} (${info.name}${info.octave})`,
    midi,
    frequency: midiToFrequency(midi),
  };
}

export const GUITAR_TUNINGS: GuitarTuning[] = [
  {
    id: 'standard',
    name: 'Estándar (E A D G B E)',
    shortName: 'Estándar (E)',
    strings: [
      makeString(6, 40), // E2 (82.4 Hz)
      makeString(5, 45), // A2
      makeString(4, 50), // D3
      makeString(3, 55), // G3
      makeString(2, 59), // B3
      makeString(1, 64), // E4
    ],
  },
  {
    id: 'drop-d',
    name: 'Drop D (D A D G B E)',
    shortName: 'Drop D',
    strings: [
      makeString(6, 38), // D2 (73.4 Hz)
      makeString(5, 45),
      makeString(4, 50),
      makeString(3, 55),
      makeString(2, 59),
      makeString(1, 64),
    ],
  },
  {
    id: 'drop-c-sharp',
    name: 'Drop C# (C# G# C# F# A# D#)',
    shortName: 'Drop C#',
    strings: [
      makeString(6, 37), // C#2 (69.3 Hz)
      makeString(5, 44),
      makeString(4, 49),
      makeString(3, 54),
      makeString(2, 58),
      makeString(1, 63),
    ],
  },
  {
    id: 'drop-c',
    name: 'Drop C (C G C F A D)',
    shortName: 'Drop C',
    strings: [
      makeString(6, 36), // C2 (65.4 Hz)
      makeString(5, 43),
      makeString(4, 48),
      makeString(3, 53),
      makeString(2, 57),
      makeString(1, 62),
    ],
  },
  {
    id: 'half-step-down',
    name: 'Eb Blues (Eb Ab Db Gb Bb Eb)',
    shortName: 'Eb Blues',
    strings: [
      makeString(6, 39), // Eb2
      makeString(5, 44),
      makeString(4, 49),
      makeString(3, 54),
      makeString(2, 58),
      makeString(1, 63),
    ],
  },
];

export function getTuningById(id: string): GuitarTuning {
  return GUITAR_TUNINGS.find((t) => t.id === id) ?? GUITAR_TUNINGS[0];
}

export function fretToMidi(stringNumber: number, fret: number, tuning = GUITAR_TUNINGS[0]): number {
  const str = tuning.strings.find((s) => s.stringNumber === stringNumber);
  const openMidi = str ? str.midi : 40;
  return openMidi + fret;
}

export const BEGINNER_CHORDS: Record<string, ChordDefinition> = {
  Em: {
    id: 'Em',
    symbol: 'Em',
    nameEs: 'Mi menor',
    frets: [0, 2, 2, 0, 0, 0],
    fingers: [null, 2, 3, null, null, null],
    pitchClasses: [4, 7, 11],
    rootPitchClass: 4,
    tipEs: 'Dedos 2 y 3 en el traste 2; rasguea las 6 cuerdas.',
  },
  Am: {
    id: 'Am',
    symbol: 'Am',
    nameEs: 'La menor',
    frets: [null, 0, 2, 2, 1, 0],
    fingers: [null, null, 2, 3, 1, null],
    pitchClasses: [9, 0, 4],
    rootPitchClass: 9,
    tipEs: 'Rasguea desde la 5ª cuerda dejando la 1ª cuerda libre.',
  },
  C: {
    id: 'C',
    symbol: 'C',
    nameEs: 'Do mayor',
    frets: [null, 3, 2, 0, 1, 0],
    fingers: [null, 3, 2, null, 1, null],
    pitchClasses: [0, 4, 7],
    rootPitchClass: 0,
    tipEs: 'Rasguea desde la 5ª cuerda. Pulgar detrás del mástil.',
  },
  G: {
    id: 'G',
    symbol: 'G',
    nameEs: 'Sol mayor',
    frets: [3, 2, 0, 0, 0, 3],
    fingers: [2, 1, null, null, null, 3],
    pitchClasses: [7, 11, 2],
    rootPitchClass: 7,
    tipEs: 'Arquea las puntas para no apagar cuerdas 4, 3 y 2.',
  },
  D: {
    id: 'D',
    symbol: 'D',
    nameEs: 'Re mayor',
    frets: [null, null, 0, 2, 3, 2],
    fingers: [null, null, null, 1, 3, 2],
    pitchClasses: [2, 6, 9],
    rootPitchClass: 2,
    tipEs: 'Rasguea desde la 4ª cuerda hacia abajo.',
  },
  E7: {
    id: 'E7',
    symbol: 'E7',
    nameEs: 'Mi séptima (Blues)',
    frets: [0, 2, 0, 1, 0, 0],
    fingers: [null, 2, null, 1, null, null],
    pitchClasses: [4, 8, 11, 2],
    rootPitchClass: 4,
    tipEs: 'Acorde esencial de Blues: solo 2 dedos, rasguea las 6 cuerdas.',
  },
  A7: {
    id: 'A7',
    symbol: 'A7',
    nameEs: 'La séptima (Blues)',
    frets: [null, 0, 2, 0, 2, 0],
    fingers: [null, null, 2, null, 3, null],
    pitchClasses: [9, 1, 4, 7],
    rootPitchClass: 9,
    tipEs: 'Deja sonar al aire la 3ª cuerda (Sol) para el color Blues.',
  },
  B7: {
    id: 'B7',
    symbol: 'B7',
    nameEs: 'Si séptima (Blues)',
    frets: [null, 2, 1, 2, 0, 2],
    fingers: [null, 2, 1, 3, null, 4],
    pitchClasses: [11, 3, 6, 9],
    rootPitchClass: 11,
    tipEs: 'Cierre de los 12 compases en Mi. Evita la 6ª cuerda.',
  },
  D5Drop: {
    id: 'D5Drop',
    symbol: 'D5 (Drop D)',
    nameEs: 'Power Chord Re (Drop D)',
    frets: [0, 0, 0, null, null, null],
    fingers: [null, null, null, null, null, null],
    pitchClasses: [2, 9],
    rootPitchClass: 2,
    tipEs: 'En Drop D, las 3 cuerdas graves al aire ya forman un D5 pesado.',
  },
  F5Drop: {
    id: 'F5Drop',
    symbol: 'F5 (Drop D)',
    nameEs: 'Power Chord Fa (Drop D)',
    frets: [3, 3, 3, null, null, null],
    fingers: [1, 1, 1, null, null, null],
    pitchClasses: [5, 0],
    rootPitchClass: 5,
    tipEs: 'Cejilla con un solo dedo (índice) en el traste 3 sobre cuerdas 6, 5 y 4.',
  },
  G5Drop: {
    id: 'G5Drop',
    symbol: 'G5 (Drop D)',
    nameEs: 'Power Chord Sol (Drop D)',
    frets: [5, 5, 5, null, null, null],
    fingers: [1, 1, 1, null, null, null],
    pitchClasses: [7, 2],
    rootPitchClass: 7,
    tipEs: 'Desliza el mismo dedo plano al traste 5 (cuerdas 6, 5 y 4).',
  },
  Dm: {
    id: 'Dm',
    symbol: 'Dm',
    nameEs: 'Re menor',
    frets: [null, null, 0, 2, 3, 1],
    fingers: [null, null, null, 2, 3, 1],
    pitchClasses: [2, 5, 9],
    rootPitchClass: 2,
    tipEs: 'Rasguea desde la 4ª cuerda (Re al aire). Dedo 1 en 1ª cuerda T1.',
  },
  C5DropC: {
    id: 'C5DropC',
    symbol: 'C5 (Drop C)',
    nameEs: 'Power Chord Do (Drop C)',
    frets: [0, 0, 0, null, null, null],
    fingers: [null, null, null, null, null, null],
    pitchClasses: [0, 7],
    rootPitchClass: 0,
    tipEs: 'En Drop C, las 3 cuerdas graves al aire suenan como un C5 masivo.',
  },
  Eb5DropC: {
    id: 'Eb5DropC',
    symbol: 'Eb5 (Drop C)',
    nameEs: 'Power Chord Mib (Drop C)',
    frets: [3, 3, 3, null, null, null],
    fingers: [1, 1, 1, null, null, null],
    pitchClasses: [3, 10],
    rootPitchClass: 3,
    tipEs: 'Cejilla plana con dedo Índice (1) en el traste 3 sobre cuerdas 6, 5 y 4.',
  },
  F5DropC: {
    id: 'F5DropC',
    symbol: 'F5 (Drop C)',
    nameEs: 'Power Chord Fa (Drop C)',
    frets: [5, 5, 5, null, null, null],
    fingers: [1, 1, 1, null, null, null],
    pitchClasses: [5, 0],
    rootPitchClass: 5,
    tipEs: 'Desliza el dedo Índice (1) plano al traste 5 sobre cuerdas 6, 5 y 4.',
  },
};

export const FINGER_LABELS_ES: Record<number, { short: string; full: string }> = {
  0: { short: 'Al aire', full: 'Sin pisar (Al aire)' },
  1: { short: 'Índice', full: 'Dedo 1 · Índice' },
  2: { short: 'Medio', full: 'Dedo 2 · Medio' },
  3: { short: 'Anular', full: 'Dedo 3 · Anular' },
  4: { short: 'Meñique', full: 'Dedo 4 · Meñique' },
};

export interface ScaleDefinition {
  id: string;
  name: string;
  style: 'Blues' | 'Nu Metal';
  tuningId: string;
  rootPitchClass: number;
  pitchClasses: number[];
  sampleMidis: number[];
  tipEs: string;
}

export const GUITAR_SCALES: ScaleDefinition[] = [
  {
    id: 'em-pentatonic',
    name: 'Pentatónica Menor de Mi (Abierta)',
    style: 'Blues',
    tuningId: 'standard',
    rootPitchClass: 4,
    pitchClasses: [4, 7, 9, 11, 2],
    sampleMidis: [40, 43, 45, 47, 50, 52, 55, 57, 59, 62, 64],
    tipEs: 'La escala más fácil para empezar a improvisar Blues usando cuerdas al aire y trastes 2–3.',
  },
  {
    id: 'am-pentatonic',
    name: 'Pentatónica Menor de La (Caja 1 · T5–T8)',
    style: 'Blues',
    tuningId: 'standard',
    rootPitchClass: 9,
    pitchClasses: [9, 0, 2, 4, 7],
    sampleMidis: [45, 48, 50, 52, 55, 57, 60, 62, 64, 67, 69],
    tipEs: 'Dedo 1 en traste 5, dedo 3 en traste 7 y dedo 4 en traste 8. Muévela a cualquier tono.',
  },
  {
    id: 'a-blues',
    name: 'Escala de Blues en La (con Nota Blue)',
    style: 'Blues',
    tuningId: 'standard',
    rootPitchClass: 9,
    pitchClasses: [9, 0, 2, 3, 4, 7],
    sampleMidis: [45, 48, 50, 51, 52, 55, 57, 60, 62, 63, 64, 67, 69],
    tipEs: 'Agrega el Mib (traste 6 en 5ª cuerda y traste 8 en 3ª) para el color clásico del Blues.',
  },
  {
    id: 'd-phrygian-dropd',
    name: 'Frigio Oscuro en Re (Drop D)',
    style: 'Nu Metal',
    tuningId: 'drop-d',
    rootPitchClass: 2,
    pitchClasses: [2, 3, 5, 7, 9, 10, 0],
    sampleMidis: [38, 39, 41, 43, 45, 46, 48, 50],
    tipEs: 'El semitono T0 → T1 en 6ª cuerda (Drop D) crea la tensión oscura típica del Nu Metal.',
  },
  {
    id: 'c-minor-dropc',
    name: 'Menor Natural Pesada en Do (Drop C)',
    style: 'Nu Metal',
    tuningId: 'drop-c',
    rootPitchClass: 0,
    pitchClasses: [0, 2, 3, 5, 7, 8, 10],
    sampleMidis: [36, 38, 39, 41, 43, 44, 46, 48],
    tipEs: 'Usa 6ª cuerda al aire (C2) con Palm Mute alternando trastes 1, 3, 5 y 6.',
  },
];

export const TOTAL_GUITAR_FRETS = 22;

/**
 * Exact 12-TET physical guitar fret distance from nut (0 = nut, 1 = fret 22).
 * Matches real 25.5" electric guitar neck geometry (rule of 18 / 2^(-n/12)):
 * Fret 12 sits at ~69.5% of the 22-fret neck, identical to a real 22-fret neck!
 */
const FULL_22_SCALE_DENOM = 1 - Math.pow(2, -TOTAL_GUITAR_FRETS / 12);

export function physicalFretRatio(fret: number): number {
  const clamped = Math.max(0, Math.min(TOTAL_GUITAR_FRETS, fret));
  return (1 - Math.pow(2, -clamped / 12)) / FULL_22_SCALE_DENOM;
}

/**
 * Translates any fret number (0–22) into the exact physical dot landmark
 * on a real 22-fret guitar neck with no printed fret numbers.
 */
export function describeFretLandmark(fret: number): string {
  switch (fret) {
    case 0:
      return 'AL AIRE (sin pisar)';
    case 1:
      return 'Traste 1 (junto a la cejuela)';
    case 2:
      return 'Traste 2 (antes del 1er punto)';
    case 3:
      return 'Traste 3 (● 1er punto)';
    case 4:
      return 'Traste 4 (entre 1er y 2º punto)';
    case 5:
      return 'Traste 5 (● 2º punto)';
    case 6:
      return 'Traste 6 (entre 2º y 3er punto)';
    case 7:
      return 'Traste 7 (● 3er punto)';
    case 8:
      return 'Traste 8 (después del 3er punto)';
    case 9:
      return 'Traste 9 (● 4º punto)';
    case 10:
      return 'Traste 10 (después del 4º punto)';
    case 11:
      return 'Traste 11 (antes del doble punto)';
    case 12:
      return 'Traste 12 (●● Doble punto)';
    case 15:
      return 'Traste 15 (● punto 15)';
    case 17:
      return 'Traste 17 (● punto 17)';
    case 19:
      return 'Traste 19 (● punto 19)';
    case 21:
      return 'Traste 21 (● punto 21)';
    default:
      return `Traste ${fret}`;
  }
}

/**
 * Returns true when an exercise spans widely across the neck so the full 22-fret
 * guitar view should activate automatically to show all position jumps cleanly.
 */
export function shouldDefaultFullGuitar(
  focusMinFret?: number,
  focusMaxFret?: number,
  includesOpenString = true,
): boolean {
  if (focusMinFret === undefined || focusMaxFret === undefined) return true;
  const effectiveMin = includesOpenString ? 0 : focusMinFret;
  const span = focusMaxFret - effectiveMin;
  return span >= 7 || focusMaxFret >= 10;
}

/**
 * Computes a close-up camera window over the real 22-fret neck (keeping exact physical
 * fret proportions) centered on the active exercise frets.
 */
export function computeZoomWindow(
  focusMinFret?: number,
  focusMaxFret?: number,
  includesOpenString = true,
  maxFrets = TOTAL_GUITAR_FRETS,
): { startFret: number; endFret: number; showOpenLane: boolean } {
  if (focusMinFret === undefined || focusMaxFret === undefined) {
    return { startFret: 1, endFret: 8, showOpenLane: true };
  }

  if (includesOpenString || focusMinFret <= 4) {
    const end = Math.min(maxFrets, Math.max(7, focusMaxFret + 1));
    return { startFret: 1, endFret: end, showOpenLane: true };
  }

  const start = focusMinFret >= 7 ? 5 : 3;
  const end = Math.min(maxFrets, Math.max(start + 7, focusMaxFret + 2));
  return { startFret: start, endFret: end, showOpenLane: false };
}

