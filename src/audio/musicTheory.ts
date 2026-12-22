export interface TuningString {
  stringNumber: number; // 6 = low E, 1 = high e
  name: string;
  labelEs: string;
  midi: number;
  frequency: number;
}

export interface GuitarTuning {
  id: string;
  name: string;
  strings: TuningString[]; // ordered from 6 (thickest) to 1 (thinnest)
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
    strings: [
      makeString(6, 40), // E2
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
    strings: [
      makeString(6, 38), // D2
      makeString(5, 45), // A2
      makeString(4, 50), // D3
      makeString(3, 55), // G3
      makeString(2, 59), // B3
      makeString(1, 64), // E4
    ],
  },
  {
    id: 'half-step-down',
    name: 'Medio tono abajo (Eb)',
    strings: [
      makeString(6, 39),
      makeString(5, 44),
      makeString(4, 49),
      makeString(3, 54),
      makeString(2, 58),
      makeString(1, 63),
    ],
  },
];

export const STANDARD_STRING_MIDIS: Record<number, number> = {
  6: 40,
  5: 45,
  4: 50,
  3: 55,
  2: 59,
  1: 64,
};

export function fretToMidi(stringNumber: number, fret: number, tuning = GUITAR_TUNINGS[0]): number {
  const str = tuning.strings.find((s) => s.stringNumber === stringNumber);
  const openMidi = str ? str.midi : STANDARD_STRING_MIDIS[stringNumber] ?? 40;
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
    tipEs: 'Usa dedos 2 (medio) y 3 (anular) en el traste 2; rasguea las 6 cuerdas.',
  },
  Am: {
    id: 'Am',
    symbol: 'Am',
    nameEs: 'La menor',
    frets: [null, 0, 2, 2, 1, 0],
    fingers: [null, null, 2, 3, 1, null],
    pitchClasses: [9, 0, 4],
    rootPitchClass: 9,
    tipEs: 'Evita la 6ª cuerda. Arquea el dedo 1 para que la 1ª cuerda suene libre.',
  },
  C: {
    id: 'C',
    symbol: 'C',
    nameEs: 'Do mayor',
    frets: [null, 3, 2, 0, 1, 0],
    fingers: [null, 3, 2, null, 1, null],
    pitchClasses: [0, 4, 7],
    rootPitchClass: 0,
    tipEs: 'Rasguea desde la 5ª cuerda. Mantén el pulgar detrás del mástil para estirar limpio.',
  },
  G: {
    id: 'G',
    symbol: 'G',
    nameEs: 'Sol mayor',
    frets: [3, 2, 0, 0, 0, 3],
    fingers: [2, 1, null, null, null, 3],
    pitchClasses: [7, 11, 2],
    rootPitchClass: 7,
    tipEs: 'Apoya bien las puntas de los dedos para no apagar las cuerdas 4, 3 y 2.',
  },
  D: {
    id: 'D',
    symbol: 'D',
    nameEs: 'Re mayor',
    frets: [null, null, 0, 2, 3, 2],
    fingers: [null, null, null, 1, 3, 2],
    pitchClasses: [2, 6, 9],
    rootPitchClass: 2,
    tipEs: 'Rasguea solo de la 4ª cuerda hacia abajo. Forma un pequeño triángulo.',
  },
  E: {
    id: 'E',
    symbol: 'E',
    nameEs: 'Mi mayor',
    frets: [0, 2, 2, 1, 0, 0],
    fingers: [null, 2, 3, 1, null, null],
    pitchClasses: [4, 8, 11],
    rootPitchClass: 4,
    tipEs: 'Igual que Mi menor, solo agrega el dedo 1 en el traste 1 de la 3ª cuerda.',
  },
  A: {
    id: 'A',
    symbol: 'A',
    nameEs: 'La mayor',
    frets: [null, 0, 2, 2, 2, 0],
    fingers: [null, null, 1, 2, 3, null],
    pitchClasses: [9, 1, 4],
    rootPitchClass: 9,
    tipEs: 'Junta dedos 1, 2 y 3 pegados al traste 2; rasguea desde la 5ª cuerda.',
  },
};
