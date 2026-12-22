import { BEGINNER_CHORDS, fretToMidi, midiToNoteInfo } from '../audio/musicTheory';
import type { DrumPatternId } from '../audio/rhythmEngine';

export interface ExerciseStep {
  kind: 'note' | 'chord';
  stringNumber?: number; // 6..1 for single note
  fret?: number; // 0..15 for single note
  finger?: number; // 0=open, 1..4
  midi: number;
  chordId?: string;
  label: string;
  hintEs?: string;
}

export interface PracticeExercise {
  id: string;
  title: string;
  level: 'Inicial' | 'Básico' | 'Intermedio Inicial';
  category: 'Púa y Cuerdas' | 'Digitación' | 'Escalas' | 'Riff' | 'Acordes';
  summaryEs: string;
  coachingTipEs: string;
  defaultBpm: number;
  defaultPattern: DrumPatternId;
  steps: ExerciseStep[];
}

function noteStep(stringNumber: number, fret: number, finger: number, hintEs?: string): ExerciseStep {
  const midi = fretToMidi(stringNumber, fret);
  const info = midiToNoteInfo(midi);
  return {
    kind: 'note',
    stringNumber,
    fret,
    finger,
    midi,
    label: `${info.nameEs}${info.octave} · C${stringNumber} T${fret}`,
    hintEs,
  };
}

function chordStep(chordId: keyof typeof BEGINNER_CHORDS): ExerciseStep {
  const ch = BEGINNER_CHORDS[chordId];
  const rootMidi = 40 + ((ch.rootPitchClass - 4 + 12) % 12);
  return {
    kind: 'chord',
    chordId: ch.id,
    midi: rootMidi,
    label: `${ch.symbol} (${ch.nameEs})`,
    hintEs: ch.tipEs,
  };
}

export const PRACTICE_EXERCISES: PracticeExercise[] = [
  {
    id: 'open-strings',
    title: 'Cuerdas al Aire — Precisión de Púa',
    level: 'Inicial',
    category: 'Púa y Cuerdas',
    summaryEs: 'Recorre las 6 cuerdas al aire bajando y subiendo para dominar la mano derecha sin mirar el mástil.',
    coachingTipEs: 'Apoya suavemente la palma cerca del puente y deja sonar limpia cada cuerda antes de pasar a la siguiente.',
    defaultBpm: 68,
    defaultPattern: 'metronome',
    steps: [
      noteStep(6, 0, 0, '6ª cuerda (más gruesa)'),
      noteStep(5, 0, 0, '5ª cuerda — La'),
      noteStep(4, 0, 0, '4ª cuerda — Re'),
      noteStep(3, 0, 0, '3ª cuerda — Sol'),
      noteStep(2, 0, 0, '2ª cuerda — Si'),
      noteStep(1, 0, 0, '1ª cuerda (más fina)'),
      noteStep(2, 0, 0, 'Vuelve a la 2ª cuerda'),
      noteStep(3, 0, 0, '3ª cuerda'),
      noteStep(4, 0, 0, '4ª cuerda'),
      noteStep(5, 0, 0, '5ª cuerda'),
      noteStep(6, 0, 0, 'Cierra en la 6ª cuerda'),
    ],
  },
  {
    id: 'spider-1234',
    title: 'Ejercicio "Araña" 1–2–3–4',
    level: 'Inicial',
    category: 'Digitación',
    summaryEs: 'El calentamiento esencial de guitarra: un dedo por traste (1 al 4) para ganar fuerza e independencia.',
    coachingTipEs: 'Coloca cada dedo justo detrás de la varilla metálica del traste. No presiones de más para no desafinar la nota.',
    defaultBpm: 64,
    defaultPattern: 'metronome',
    steps: [
      noteStep(6, 1, 1, 'Dedo 1 (Índice) — Traste 1'),
      noteStep(6, 2, 2, 'Dedo 2 (Medio) — Traste 2'),
      noteStep(6, 3, 3, 'Dedo 3 (Anular) — Traste 3'),
      noteStep(6, 4, 4, 'Dedo 4 (Meñique) — Traste 4'),
      noteStep(5, 1, 1, 'Baja a la 5ª cuerda — Dedo 1'),
      noteStep(5, 2, 2, '5ª cuerda — Dedo 2'),
      noteStep(5, 3, 3, '5ª cuerda — Dedo 3'),
      noteStep(5, 4, 4, '5ª cuerda — Dedo 4'),
      noteStep(4, 1, 1, 'Baja a la 4ª cuerda — Dedo 1'),
      noteStep(4, 2, 2, '4ª cuerda — Dedo 2'),
      noteStep(4, 3, 3, '4ª cuerda — Dedo 3'),
      noteStep(4, 4, 4, '4ª cuerda — Dedo 4'),
    ],
  },
  {
    id: 'rock-riff-e',
    title: 'Primer Riff de Rock en 6ª Cuerda',
    level: 'Inicial',
    category: 'Riff',
    summaryEs: 'Riff clásico de rock en una sola cuerda usando trastes 0, 3, 5 y 6. Ideal para probar el preset Rock Clásico.',
    coachingTipEs: 'Usa dedo 1 en el traste 3, dedo 3 en el traste 5 y dedo 4 en el traste 6. Escucha el groove de batería.',
    defaultBpm: 86,
    defaultPattern: 'rock',
    steps: [
      noteStep(6, 0, 0, 'Al aire — pulso fuerte'),
      noteStep(6, 3, 1, 'Traste 3 — Dedo 1'),
      noteStep(6, 5, 3, 'Traste 5 — Dedo 3'),
      noteStep(6, 0, 0, 'Al aire'),
      noteStep(6, 3, 1, 'Traste 3 — Dedo 1'),
      noteStep(6, 6, 4, 'Traste 6 — Dedo 4 (nota blues)'),
      noteStep(6, 5, 3, 'Resuelve rápido al Traste 5'),
      noteStep(6, 0, 0, 'Al aire'),
      noteStep(6, 3, 1, 'Traste 3 — Dedo 1'),
      noteStep(6, 5, 3, 'Traste 5 — Dedo 3'),
      noteStep(6, 3, 1, 'Regresa al Traste 3'),
      noteStep(6, 0, 0, 'Resuelve al aire'),
    ],
  },
  {
    id: 'pentatonic-am',
    title: 'Escala Pentatónica Menor de La (Pos. 1)',
    level: 'Básico',
    category: 'Escalas',
    summaryEs: 'La escala más usada en rock, blues y pop. Dos notas por cuerda entre los trastes 5 y 8.',
    coachingTipEs: 'Dedo 1 siempre en traste 5, dedo 3 en traste 7 y dedo 4 en traste 8. Alterna púa abajo/arriba.',
    defaultBpm: 72,
    defaultPattern: 'blues-shuffle',
    steps: [
      noteStep(6, 5, 1, 'Raíz La — C6 T5 (Dedo 1)'),
      noteStep(6, 8, 4, 'Do — C6 T8 (Dedo 4)'),
      noteStep(5, 5, 1, 'Re — C5 T5 (Dedo 1)'),
      noteStep(5, 7, 3, 'Mi — C5 T7 (Dedo 3)'),
      noteStep(4, 5, 1, 'Sol — C4 T5 (Dedo 1)'),
      noteStep(4, 7, 3, 'La (octava) — C4 T7 (Dedo 3)'),
      noteStep(3, 5, 1, 'Do — C3 T5 (Dedo 1)'),
      noteStep(3, 7, 3, 'Re — C3 T7 (Dedo 3)'),
      noteStep(2, 5, 1, 'Mi — C2 T5 (Dedo 1)'),
      noteStep(2, 8, 4, 'Sol — C2 T8 (Dedo 4)'),
      noteStep(1, 5, 1, 'La agudo — C1 T5 (Dedo 1)'),
      noteStep(1, 8, 4, 'Do agudo — C1 T8 (Dedo 4)'),
    ],
  },
  {
    id: 'basic-chords',
    title: 'Cambios de Acordes Abiertos (Em → G → D → C)',
    level: 'Básico',
    category: 'Acordes',
    summaryEs: 'Progresión real de canciones populares. Practica cambios limpios con validación espectral honesta (sin falsos errores).',
    coachingTipEs: 'Rasguea una vez por cambio en Modo Espera o sigue el beat Pop. Si alguna cuerda suena apagada, se marca "?" sin castigarte.',
    defaultBpm: 66,
    defaultPattern: 'pop-acoustic',
    steps: [
      chordStep('Em'),
      chordStep('Em'),
      chordStep('G'),
      chordStep('G'),
      chordStep('D'),
      chordStep('D'),
      chordStep('C'),
      chordStep('C'),
    ],
  },
];
