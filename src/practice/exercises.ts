import { BEGINNER_CHORDS, fretToMidi, getTuningById, midiToNoteInfo } from '../audio/musicTheory';
import type { DrumPatternId } from '../audio/rhythmEngine';

export type ExerciseTrack = 'Púa' | 'Blues' | 'Nu Metal';

export interface ExerciseStep {
  kind: 'note' | 'chord' | 'pick-accent' | 'palm-mute';
  stringNumber?: number;
  fret?: number;
  finger?: number;
  pickDir?: 'down' | 'up';
  dynamicTarget?: 'soft' | 'accent';
  palmMute?: boolean;
  midi: number;
  chordId?: string;
  label: string;
  shortTag?: string;
  hintEs?: string;
}

export interface PracticeExercise {
  id: string;
  track: ExerciseTrack;
  title: string;
  level: 'Inicial' | 'Básico' | 'Intermedio';
  summaryEs: string;
  coachingTipEs: string;
  recommendedTuning: string;
  recommendedPresetId: string;
  defaultBpm: number;
  defaultPattern: DrumPatternId;
  steps: ExerciseStep[];
}

function makeNote(
  stringNumber: number,
  fret: number,
  finger: number,
  tuningId = 'standard',
  opts?: {
    pickDir?: 'down' | 'up';
    kind?: 'note' | 'pick-accent' | 'palm-mute';
    dynamicTarget?: 'soft' | 'accent';
    palmMute?: boolean;
    hintEs?: string;
  },
): ExerciseStep {
  const tuning = getTuningById(tuningId);
  const midi = fretToMidi(stringNumber, fret, tuning);
  const info = midiToNoteInfo(midi);
  const kind = opts?.kind ?? 'note';
  const shortTag =
    kind === 'palm-mute'
      ? opts?.palmMute
        ? 'PM'
        : 'ABIERTO'
      : kind === 'pick-accent'
        ? opts?.dynamicTarget === 'accent'
          ? 'ACENTO >'
          : 'SUAVE p'
        : opts?.pickDir === 'down'
          ? '↓'
          : opts?.pickDir === 'up'
            ? '↑'
            : undefined;
  return {
    kind,
    stringNumber,
    fret,
    finger,
    pickDir: opts?.pickDir,
    dynamicTarget: opts?.dynamicTarget,
    palmMute: opts?.palmMute,
    midi,
    label: `${info.nameEs}${info.octave} · C${stringNumber} T${fret}`,
    shortTag,
    hintEs: opts?.hintEs,
  };
}

function makeChord(chordId: keyof typeof BEGINNER_CHORDS, pickDir: 'down' | 'up' = 'down'): ExerciseStep {
  const ch = BEGINNER_CHORDS[chordId];
  const rootMidi = 40 + ((ch.rootPitchClass - 4 + 12) % 12);
  return {
    kind: 'chord',
    chordId: ch.id,
    pickDir,
    midi: rootMidi,
    label: `${ch.symbol} (${ch.nameEs})`,
    shortTag: pickDir === 'down' ? '↓' : '↑',
    hintEs: ch.tipEs,
  };
}

export const PRACTICE_EXERCISES: PracticeExercise[] = [
  // ==================== RUTA 1: PÚA (Mano Derecha · 5 ejercicios) ====================
  {
    id: 'pick-alt-single',
    track: 'Púa',
    title: 'Púa Alterna en 1 Cuerda (↓ ↑ ↓ ↑)',
    level: 'Inicial',
    summaryEs: 'Sincroniza golpes hacia abajo y arriba en la 6ª cuerda sin tensar la muñeca.',
    coachingTipEs: 'Sostén la púa firme pero relajada en ángulo leve (~20°). Alterna estrictamente ↓ y ↑.',
    recommendedTuning: 'standard',
    recommendedPresetId: 'blues-texas-clean',
    defaultBpm: 72,
    defaultPattern: 'metronome',
    steps: [
      makeNote(6, 0, 0, 'standard', { pickDir: 'down', hintEs: 'Púa ABAJO (↓)' }),
      makeNote(6, 0, 0, 'standard', { pickDir: 'up', hintEs: 'Púa ARRIBA (↑)' }),
      makeNote(6, 3, 1, 'standard', { pickDir: 'down', hintEs: 'Traste 3 · ↓' }),
      makeNote(6, 3, 1, 'standard', { pickDir: 'up', hintEs: 'Traste 3 · ↑' }),
      makeNote(6, 5, 3, 'standard', { pickDir: 'down', hintEs: 'Traste 5 · ↓' }),
      makeNote(6, 5, 3, 'standard', { pickDir: 'up', hintEs: 'Traste 5 · ↑' }),
      makeNote(6, 3, 1, 'standard', { pickDir: 'down', hintEs: 'Regresa T3 · ↓' }),
      makeNote(6, 0, 0, 'standard', { pickDir: 'up', hintEs: 'Cierra al aire · ↑' }),
    ],
  },
  {
    id: 'pick-cross-strings',
    track: 'Púa',
    title: 'Cruce de 6 Cuerdas al Aire (↓ ↑)',
    level: 'Inicial',
    summaryEs: 'Recorre las 6 cuerdas bajando y subiendo con púa alterna para memorizar distancias.',
    coachingTipEs: 'Apoya el canto de la mano suavemente sobre el puente para ganar referencia sin mirar.',
    recommendedTuning: 'standard',
    recommendedPresetId: 'blues-texas-clean',
    defaultBpm: 68,
    defaultPattern: 'metronome',
    steps: [
      makeNote(6, 0, 0, 'standard', { pickDir: 'down', hintEs: '6ª · ↓' }),
      makeNote(5, 0, 0, 'standard', { pickDir: 'up', hintEs: '5ª · ↑' }),
      makeNote(4, 0, 0, 'standard', { pickDir: 'down', hintEs: '4ª · ↓' }),
      makeNote(3, 0, 0, 'standard', { pickDir: 'up', hintEs: '3ª · ↑' }),
      makeNote(2, 0, 0, 'standard', { pickDir: 'down', hintEs: '2ª · ↓' }),
      makeNote(1, 0, 0, 'standard', { pickDir: 'up', hintEs: '1ª · ↑' }),
      makeNote(2, 0, 0, 'standard', { pickDir: 'down', hintEs: '2ª · ↓' }),
      makeNote(3, 0, 0, 'standard', { pickDir: 'up', hintEs: '3ª · ↑' }),
      makeNote(4, 0, 0, 'standard', { pickDir: 'down', hintEs: '4ª · ↓' }),
      makeNote(5, 0, 0, 'standard', { pickDir: 'up', hintEs: '5ª · ↑' }),
      makeNote(6, 0, 0, 'standard', { pickDir: 'down', hintEs: '6ª · ↓' }),
    ],
  },
  {
    id: 'pick-string-skip',
    track: 'Púa',
    title: 'Salto de Cuerdas (String Skipping)',
    level: 'Básico',
    summaryEs: 'Salta una cuerda en cada cambio (6ª→4ª, 5ª→3ª, 4ª→2ª) para precisión quirúrgica.',
    coachingTipEs: 'Movimiento corto desde la muñeca, nunca desde todo el brazo.',
    recommendedTuning: 'standard',
    recommendedPresetId: 'blues-delta-tweed',
    defaultBpm: 64,
    defaultPattern: 'metronome',
    steps: [
      makeNote(6, 0, 0, 'standard', { pickDir: 'down', hintEs: '6ª · ↓' }),
      makeNote(4, 0, 0, 'standard', { pickDir: 'up', hintEs: 'Salta a 4ª · ↑' }),
      makeNote(5, 0, 0, 'standard', { pickDir: 'down', hintEs: '5ª · ↓' }),
      makeNote(3, 0, 0, 'standard', { pickDir: 'up', hintEs: 'Salta a 3ª · ↑' }),
      makeNote(4, 0, 0, 'standard', { pickDir: 'down', hintEs: '4ª · ↓' }),
      makeNote(2, 0, 0, 'standard', { pickDir: 'up', hintEs: 'Salta a 2ª · ↑' }),
      makeNote(3, 0, 0, 'standard', { pickDir: 'down', hintEs: '3ª · ↓' }),
      makeNote(1, 0, 0, 'standard', { pickDir: 'up', hintEs: 'Salta a 1ª · ↑' }),
    ],
  },
  {
    id: 'pick-dynamics',
    track: 'Púa',
    title: 'Dinámica de Púa: Suave (p) vs Acento (>)',
    level: 'Básico',
    summaryEs: 'El motor mide tus dB reales: controla golpes suaves y acentos fuertes para Blues y Rock.',
    coachingTipEs: 'Ideal con el preset Delta Tweed: nota cómo el ampli responde limpio al toque suave y cruje en el acento.',
    recommendedTuning: 'standard',
    recommendedPresetId: 'blues-delta-tweed',
    defaultBpm: 72,
    defaultPattern: 'rock',
    steps: [
      makeNote(5, 0, 0, 'standard', { kind: 'pick-accent', dynamicTarget: 'accent', pickDir: 'down', hintEs: 'Golpe FUERTE (>)' }),
      makeNote(5, 0, 0, 'standard', { kind: 'pick-accent', dynamicTarget: 'soft', pickDir: 'up', hintEs: 'Golpe SUAVE (p)' }),
      makeNote(5, 0, 0, 'standard', { kind: 'pick-accent', dynamicTarget: 'soft', pickDir: 'down', hintEs: 'Golpe SUAVE (p)' }),
      makeNote(5, 3, 1, 'standard', { kind: 'pick-accent', dynamicTarget: 'accent', pickDir: 'up', hintEs: 'ACENTO en T3 (>)' }),
      makeNote(5, 3, 1, 'standard', { kind: 'pick-accent', dynamicTarget: 'soft', pickDir: 'down', hintEs: 'Suave en T3 (p)' }),
      makeNote(5, 5, 3, 'standard', { kind: 'pick-accent', dynamicTarget: 'accent', pickDir: 'up', hintEs: 'ACENTO en T5 (>)' }),
      makeNote(5, 5, 3, 'standard', { kind: 'pick-accent', dynamicTarget: 'soft', pickDir: 'down', hintEs: 'Suave en T5 (p)' }),
      makeNote(5, 0, 0, 'standard', { kind: 'pick-accent', dynamicTarget: 'accent', pickDir: 'down', hintEs: 'Cierre FUERTE (>)' }),
    ],
  },
  {
    id: 'pick-palm-mute',
    track: 'Púa',
    title: 'Control de Palm Mute (PM) vs Abierto',
    level: 'Básico',
    summaryEs: 'Alterna golpes apagados con la palma y notas abiertas — la base exacta del Nu Metal.',
    coachingTipEs: 'Apoya el borde lateral de tu palma justo donde la cuerda toca la selleta del puente; levántala en ABIERTO.',
    recommendedTuning: 'standard',
    recommendedPresetId: 'numetal-drop-d-chug',
    defaultBpm: 80,
    defaultPattern: 'rock',
    steps: [
      makeNote(6, 0, 0, 'standard', { kind: 'palm-mute', palmMute: true, pickDir: 'down', hintEs: 'Palm Mute (PM)' }),
      makeNote(6, 0, 0, 'standard', { kind: 'palm-mute', palmMute: true, pickDir: 'down', hintEs: 'Palm Mute (PM)' }),
      makeNote(6, 0, 0, 'standard', { kind: 'palm-mute', palmMute: true, pickDir: 'down', hintEs: 'Palm Mute (PM)' }),
      makeNote(6, 3, 1, 'standard', { kind: 'palm-mute', palmMute: false, pickDir: 'down', hintEs: 'Levanta palma — ABIERTO' }),
      makeNote(6, 0, 0, 'standard', { kind: 'palm-mute', palmMute: true, pickDir: 'down', hintEs: 'Palm Mute (PM)' }),
      makeNote(6, 0, 0, 'standard', { kind: 'palm-mute', palmMute: true, pickDir: 'down', hintEs: 'Palm Mute (PM)' }),
      makeNote(6, 5, 3, 'standard', { kind: 'palm-mute', palmMute: false, pickDir: 'down', hintEs: 'Levanta palma — ABIERTO' }),
      makeNote(6, 3, 1, 'standard', { kind: 'palm-mute', palmMute: false, pickDir: 'down', hintEs: 'Resuelve ABIERTO' }),
    ],
  },

  // ==================== RUTA 2: BLUES (5 ejercicios) ====================
  {
    id: 'blues-spider-1234',
    track: 'Blues',
    title: 'Araña Cromática 1–2–3–4',
    level: 'Inicial',
    summaryEs: 'Calentamiento clásico de 4 dedos en trastes 1–4 para soltar la mano izquierda.',
    coachingTipEs: 'Mantén los dedos pegados a la varilla del traste; combina con púa alterna ↓ ↑.',
    recommendedTuning: 'standard',
    recommendedPresetId: 'blues-texas-clean',
    defaultBpm: 64,
    defaultPattern: 'metronome',
    steps: [
      makeNote(6, 1, 1, 'standard', { pickDir: 'down', hintEs: 'Dedo 1 · T1' }),
      makeNote(6, 2, 2, 'standard', { pickDir: 'up', hintEs: 'Dedo 2 · T2' }),
      makeNote(6, 3, 3, 'standard', { pickDir: 'down', hintEs: 'Dedo 3 · T3' }),
      makeNote(6, 4, 4, 'standard', { pickDir: 'up', hintEs: 'Dedo 4 · T4' }),
      makeNote(5, 1, 1, 'standard', { pickDir: 'down', hintEs: '5ª · Dedo 1' }),
      makeNote(5, 2, 2, 'standard', { pickDir: 'up', hintEs: '5ª · Dedo 2' }),
      makeNote(5, 3, 3, 'standard', { pickDir: 'down', hintEs: '5ª · Dedo 3' }),
      makeNote(5, 4, 4, 'standard', { pickDir: 'up', hintEs: '5ª · Dedo 4' }),
      makeNote(4, 1, 1, 'standard', { pickDir: 'down', hintEs: '4ª · Dedo 1' }),
      makeNote(4, 2, 2, 'standard', { pickDir: 'up', hintEs: '4ª · Dedo 2' }),
      makeNote(4, 3, 3, 'standard', { pickDir: 'down', hintEs: '4ª · Dedo 3' }),
      makeNote(4, 4, 4, 'standard', { pickDir: 'up', hintEs: '4ª · Dedo 4' }),
    ],
  },
  {
    id: 'blues-shuffle-e',
    track: 'Blues',
    title: 'Riff Shuffle Blues en Mi (12 compases)',
    level: 'Inicial',
    summaryEs: 'Línea base del Blues clásico alternando 5ª y 6ª justa sobre las cuerdas graves.',
    coachingTipEs: 'Usa dedo 1 en traste 2 y dedo 3 o 4 en traste 4. Siente el balanceo del Blues Shuffle.',
    recommendedTuning: 'standard',
    recommendedPresetId: 'blues-tube-crunch',
    defaultBpm: 82,
    defaultPattern: 'blues-shuffle',
    steps: [
      makeNote(6, 0, 0, 'standard', { pickDir: 'down', hintEs: 'Mi al aire' }),
      makeNote(5, 2, 1, 'standard', { pickDir: 'down', hintEs: 'Si · Dedo 1' }),
      makeNote(5, 4, 3, 'standard', { pickDir: 'down', hintEs: 'Do# · Dedo 3' }),
      makeNote(5, 2, 1, 'standard', { pickDir: 'down', hintEs: 'Vuelve a T2' }),
      makeNote(5, 0, 0, 'standard', { pickDir: 'down', hintEs: 'Cambia a La (5ª)' }),
      makeNote(4, 2, 1, 'standard', { pickDir: 'down', hintEs: 'Mi · 4ª T2' }),
      makeNote(4, 4, 3, 'standard', { pickDir: 'down', hintEs: 'Fa# · 4ª T4' }),
      makeNote(4, 2, 1, 'standard', { pickDir: 'down', hintEs: 'Vuelve a 4ª T2' }),
      makeNote(6, 0, 0, 'standard', { pickDir: 'down', hintEs: 'Regresa a Mi' }),
      makeNote(6, 3, 1, 'standard', { pickDir: 'down', hintEs: 'Sol (blues bend leve)' }),
      makeNote(6, 4, 2, 'standard', { pickDir: 'down', hintEs: 'Sol#' }),
      makeNote(5, 2, 1, 'standard', { pickDir: 'down', hintEs: 'Cierra en Si (V grado)' }),
    ],
  },
  {
    id: 'blues-pentatonic-am',
    track: 'Blues',
    title: 'Pentatónica Menor de La (Posición 1)',
    level: 'Básico',
    summaryEs: 'La caja fundamental para improvisar Blues y Rock entre trastes 5 y 8.',
    coachingTipEs: 'Dedo 1 siempre en T5, dedo 3 en T7, dedo 4 en T8. Púa alterna constante ↓ ↑.',
    recommendedTuning: 'standard',
    recommendedPresetId: 'blues-chicago-lead',
    defaultBpm: 74,
    defaultPattern: 'blues-shuffle',
    steps: [
      makeNote(6, 5, 1, 'standard', { pickDir: 'down', hintEs: 'La (raíz)' }),
      makeNote(6, 8, 4, 'standard', { pickDir: 'up', hintEs: 'Do' }),
      makeNote(5, 5, 1, 'standard', { pickDir: 'down', hintEs: 'Re' }),
      makeNote(5, 7, 3, 'standard', { pickDir: 'up', hintEs: 'Mi' }),
      makeNote(4, 5, 1, 'standard', { pickDir: 'down', hintEs: 'Sol' }),
      makeNote(4, 7, 3, 'standard', { pickDir: 'up', hintEs: 'La (octava)' }),
      makeNote(3, 5, 1, 'standard', { pickDir: 'down', hintEs: 'Do' }),
      makeNote(3, 7, 3, 'standard', { pickDir: 'up', hintEs: 'Re' }),
      makeNote(2, 5, 1, 'standard', { pickDir: 'down', hintEs: 'Mi' }),
      makeNote(2, 8, 4, 'standard', { pickDir: 'up', hintEs: 'Sol' }),
      makeNote(1, 5, 1, 'standard', { pickDir: 'down', hintEs: 'La agudo' }),
      makeNote(1, 8, 4, 'standard', { pickDir: 'up', hintEs: 'Do agudo' }),
    ],
  },
  {
    id: 'blues-triplets-am',
    track: 'Blues',
    title: 'Fraseo Blues con Nota Blue (La menor)',
    level: 'Intermedio',
    summaryEs: 'Lick melódico real de Blues incorporando la 5ª disminuida (traste 8 en 3ª cuerda).',
    coachingTipEs: 'Escucha el color blues de la nota en 3ª cuerda traste 8 (Mib) resolviendo rápido al traste 7.',
    recommendedTuning: 'standard',
    recommendedPresetId: 'blues-slow-ballad',
    defaultBpm: 70,
    defaultPattern: 'blues-shuffle',
    steps: [
      makeNote(4, 5, 1, 'standard', { pickDir: 'down', hintEs: 'Sol · entrada' }),
      makeNote(4, 7, 3, 'standard', { pickDir: 'up', hintEs: 'La · raíz' }),
      makeNote(3, 5, 1, 'standard', { pickDir: 'down', hintEs: 'Do' }),
      makeNote(3, 7, 3, 'standard', { pickDir: 'up', hintEs: 'Re' }),
      makeNote(3, 8, 4, 'standard', { pickDir: 'down', hintEs: 'Mib — NOTA BLUE' }),
      makeNote(3, 7, 3, 'standard', { pickDir: 'up', hintEs: 'Resuelve a Re' }),
      makeNote(3, 5, 1, 'standard', { pickDir: 'down', hintEs: 'Do' }),
      makeNote(4, 7, 3, 'standard', { pickDir: 'up', hintEs: 'Resuelve firme en La' }),
    ],
  },
  {
    id: 'blues-chords-12bar',
    track: 'Blues',
    title: 'Acordes de Blues en Mi (E7 → A7 → B7)',
    level: 'Básico',
    summaryEs: 'Los 3 acordes de séptima obligatorios para acompañar cualquier Blues de 12 compases.',
    coachingTipEs: 'Rasgueo relajado con muñeca suelta; si alguna cuerda se apaga se marca "?" sin penalizar.',
    recommendedTuning: 'standard',
    recommendedPresetId: 'blues-texas-clean',
    defaultBpm: 68,
    defaultPattern: 'blues-shuffle',
    steps: [
      makeChord('E7', 'down'),
      makeChord('E7', 'down'),
      makeChord('A7', 'down'),
      makeChord('A7', 'down'),
      makeChord('E7', 'down'),
      makeChord('B7', 'down'),
      makeChord('A7', 'down'),
      makeChord('E7', 'down'),
    ],
  },

  // ==================== RUTA 3: NU METAL (5 ejercicios) ====================
  {
    id: 'numetal-dropd-power',
    track: 'Nu Metal',
    title: 'Power Chords 1 Dedo en Drop D',
    level: 'Inicial',
    summaryEs: 'Riff pesado inmediato en afinación Drop D moviendo un solo dedo plano por el mástil.',
    coachingTipEs: 'Afina tu 6ª cuerda en Re (Drop D). Cejilla con el dedo 1 sobre cuerdas 6, 5 y 4.',
    recommendedTuning: 'drop-d',
    recommendedPresetId: 'numetal-drop-d-chug',
    defaultBpm: 90,
    defaultPattern: 'rock',
    steps: [
      makeChord('D5Drop', 'down'),
      makeChord('D5Drop', 'down'),
      makeChord('F5Drop', 'down'),
      makeChord('G5Drop', 'down'),
      makeChord('D5Drop', 'down'),
      makeChord('G5Drop', 'down'),
      makeChord('F5Drop', 'down'),
      makeChord('D5Drop', 'down'),
    ],
  },
  {
    id: 'numetal-palm-chug',
    track: 'Nu Metal',
    title: 'Chug Nu Metal con Palm Mute (Drop D)',
    level: 'Básico',
    summaryEs: 'Groove pesado característico: 2 chugs apagados + acento abierto en trastes 3 y 1.',
    coachingTipEs: 'Usa el preset Drop D Chug o 2000s Scooped. Mantén la 6ª cuerda afinada en D2 (73.4 Hz).',
    recommendedTuning: 'drop-d',
    recommendedPresetId: 'numetal-2000s-scooped',
    defaultBpm: 92,
    defaultPattern: 'rock',
    steps: [
      makeNote(6, 0, 0, 'drop-d', { kind: 'palm-mute', palmMute: true, pickDir: 'down', hintEs: 'Chug PM en D2' }),
      makeNote(6, 0, 0, 'drop-d', { kind: 'palm-mute', palmMute: true, pickDir: 'down', hintEs: 'Chug PM en D2' }),
      makeNote(6, 3, 1, 'drop-d', { kind: 'palm-mute', palmMute: false, pickDir: 'down', hintEs: 'Acento ABIERTO T3' }),
      makeNote(6, 0, 0, 'drop-d', { kind: 'palm-mute', palmMute: true, pickDir: 'down', hintEs: 'Chug PM' }),
      makeNote(6, 0, 0, 'drop-d', { kind: 'palm-mute', palmMute: true, pickDir: 'down', hintEs: 'Chug PM' }),
      makeNote(6, 1, 1, 'drop-d', { kind: 'palm-mute', palmMute: false, pickDir: 'down', hintEs: 'Semitono oscuro T1 ABIERTO' }),
      makeNote(6, 0, 0, 'drop-d', { kind: 'palm-mute', palmMute: true, pickDir: 'down', hintEs: 'Chug PM' }),
      makeNote(6, 5, 3, 'drop-d', { kind: 'palm-mute', palmMute: false, pickDir: 'down', hintEs: 'Remate ABIERTO T5' }),
    ],
  },
  {
    id: 'numetal-phrygian-gallop',
    track: 'Nu Metal',
    title: 'Riff Frigio Oscuro (0–1–0–3–5)',
    level: 'Básico',
    summaryEs: 'El intervalo semitono b2 (traste 0 a 1) que define la tensión oscura del Nu Metal.',
    coachingTipEs: 'Aplica púa alterna firme en 6ª cuerda (Drop D). Controla que no suenen cuerdas adyacentes.',
    recommendedTuning: 'drop-d',
    recommendedPresetId: 'numetal-drop-d-chug',
    defaultBpm: 96,
    defaultPattern: 'rock',
    steps: [
      makeNote(6, 0, 0, 'drop-d', { pickDir: 'down', hintEs: 'D2 al aire' }),
      makeNote(6, 0, 0, 'drop-d', { pickDir: 'up', hintEs: 'Doble golpe rápido' }),
      makeNote(6, 1, 1, 'drop-d', { pickDir: 'down', hintEs: 'Mib (tensión b2)' }),
      makeNote(6, 0, 0, 'drop-d', { pickDir: 'up', hintEs: 'Regresa al aire' }),
      makeNote(6, 3, 2, 'drop-d', { pickDir: 'down', hintEs: 'Fa · T3' }),
      makeNote(6, 5, 4, 'drop-d', { pickDir: 'up', hintEs: 'Sol · T5' }),
      makeNote(6, 3, 2, 'drop-d', { pickDir: 'down', hintEs: 'Fa · T3' }),
      makeNote(6, 1, 1, 'drop-d', { pickDir: 'up', hintEs: 'Mib · T1' }),
      makeNote(6, 0, 0, 'drop-d', { pickDir: 'down', hintEs: 'Resuelve en D2' }),
    ],
  },
  {
    id: 'numetal-octaves',
    track: 'Nu Metal',
    title: 'Melodía de Octavas 2000s (5ª cuerda)',
    level: 'Intermedio',
    summaryEs: 'Desliza la línea melódica clásica de los coros Nu Metal (trastes 5–7–8–10 en 5ª cuerda).',
    coachingTipEs: 'Si tocas la octava completa (5ª y 3ª cuerda), apaga la 4ª con la parte baja del dedo índice.',
    recommendedTuning: 'drop-d',
    recommendedPresetId: 'numetal-lead-octave',
    defaultBpm: 94,
    defaultPattern: 'rock',
    steps: [
      makeNote(5, 5, 1, 'drop-d', { pickDir: 'down', hintEs: 'Re · 5ª T5' }),
      makeNote(5, 5, 1, 'drop-d', { pickDir: 'up', hintEs: 'Re · 5ª T5' }),
      makeNote(5, 8, 1, 'drop-d', { pickDir: 'down', hintEs: 'Fa · desliza a T8' }),
      makeNote(5, 7, 1, 'drop-d', { pickDir: 'up', hintEs: 'Mi · baja a T7' }),
      makeNote(5, 5, 1, 'drop-d', { pickDir: 'down', hintEs: 'Re · T5' }),
      makeNote(5, 3, 1, 'drop-d', { pickDir: 'up', hintEs: 'Do · T3' }),
      makeNote(5, 7, 1, 'drop-d', { pickDir: 'down', hintEs: 'Mi · T7' }),
      makeNote(5, 5, 1, 'drop-d', { pickDir: 'down', hintEs: 'Cierra en Re · T5' }),
    ],
  },
  {
    id: 'numetal-clean-arp',
    track: 'Nu Metal',
    title: 'Intro Limpia con Chorus (Arpegio Dm)',
    level: 'Inicial',
    summaryEs: 'Arpegio atmosférico oscuro antes del drop pesado — perfecto con preset Intro Chorus.',
    coachingTipEs: 'Deja resonar cada cuerda como un arpa mientras cambias suave con púa alterna.',
    recommendedTuning: 'drop-d',
    recommendedPresetId: 'numetal-clean-chorus',
    defaultBpm: 76,
    defaultPattern: 'pop-acoustic',
    steps: [
      makeNote(6, 0, 0, 'drop-d', { pickDir: 'down', hintEs: 'Bajo D2' }),
      makeNote(4, 0, 0, 'drop-d', { pickDir: 'down', hintEs: '4ª al aire' }),
      makeNote(3, 2, 2, 'drop-d', { pickDir: 'up', hintEs: 'La · 3ª T2' }),
      makeNote(2, 3, 3, 'drop-d', { pickDir: 'up', hintEs: 'Re · 2ª T3' }),
      makeNote(1, 1, 1, 'drop-d', { pickDir: 'up', hintEs: 'Fa · 1ª T1' }),
      makeNote(2, 3, 3, 'drop-d', { pickDir: 'down', hintEs: '2ª T3' }),
      makeNote(3, 2, 2, 'drop-d', { pickDir: 'down', hintEs: '3ª T2' }),
      makeNote(4, 0, 0, 'drop-d', { pickDir: 'up', hintEs: '4ª al aire' }),
    ],
  },
];
