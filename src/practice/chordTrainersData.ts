import type { DrumPatternId } from '../audio/rhythmEngine';

export interface ChordChangePair {
  id: string;
  chordA: string;
  chordB: string;
  style: 'Abiertos' | 'Blues' | 'Nu Metal';
  tuningId: string;
  tipEs: string;
  goalChanges: number;
}

export const ONE_MINUTE_PAIRS: ChordChangePair[] = [
  {
    id: 'em-am',
    chordA: 'Em',
    chordB: 'Am',
    style: 'Abiertos',
    tuningId: 'standard',
    tipEs: 'Baja dedos 2 y 3 juntos una cuerda y añade el índice (1) en la 2ª cuerda traste 1.',
    goalChanges: 30,
  },
  {
    id: 'am-c',
    chordA: 'Am',
    chordB: 'C',
    style: 'Abiertos',
    tuningId: 'standard',
    tipEs: '¡Dedo pivote! Deja dedos 1 y 2 fijos y solo mueve el anular (3) de 3ª T2 a 5ª T3.',
    goalChanges: 35,
  },
  {
    id: 'e7-a7',
    chordA: 'E7',
    chordB: 'A7',
    style: 'Blues',
    tuningId: 'standard',
    tipEs: 'El cambio base del Blues en Mi: relaja el pulgar detrás del mástil al cambiar.',
    goalChanges: 30,
  },
  {
    id: 'a7-b7',
    chordA: 'A7',
    chordB: 'B7',
    style: 'Blues',
    tuningId: 'standard',
    tipEs: 'Aterriza primero el dedo 2 en 5ª T2 para anclar el acorde B7 con precisión.',
    goalChanges: 25,
  },
  {
    id: 'am-dm',
    chordA: 'Am',
    chordB: 'Dm',
    style: 'Blues',
    tuningId: 'standard',
    tipEs: 'Desplaza toda la forma una cuerda hacia abajo y abre el dedo 3 al traste 3.',
    goalChanges: 30,
  },
  {
    id: 'g-d',
    chordA: 'G',
    chordB: 'D',
    style: 'Abiertos',
    tuningId: 'standard',
    tipEs: 'Usa el dedo 3 en la 2ª cuerda (T3) como guía para cambiar más fluido.',
    goalChanges: 30,
  },
  {
    id: 'd5-f5-dropd',
    chordA: 'D5Drop',
    chordB: 'F5Drop',
    style: 'Nu Metal',
    tuningId: 'drop-d',
    tipEs: 'En Drop D: suelta limpio al aire (D5) y cae con cejilla plana del índice en traste 3 (1er punto).',
    goalChanges: 40,
  },
  {
    id: 'c5-eb5-dropc',
    chordA: 'C5DropC',
    chordB: 'Eb5DropC',
    style: 'Nu Metal',
    tuningId: 'drop-c',
    tipEs: 'En Drop C: alterna cuerdas graves al aire con cejilla firme en traste 3 (1er punto).',
    goalChanges: 40,
  },
];

export type StrumAction = 'down' | 'down-accent' | 'up' | 'palm-mute' | 'mute' | 'ghost';

export interface StrumSlot {
  beatLabel: string; // '1', '&', '2', '&', '3', '&', '4', '&'
  action: StrumAction;
  shortSymbol: string;
  hintEs: string;
}

export interface StrummingPattern {
  id: string;
  title: string;
  style: 'Inicial' | 'Blues' | 'Rock' | 'Nu Metal';
  tuningId: string;
  defaultBpm: number;
  defaultDrumPattern: DrumPatternId;
  chordProgression: string[]; // chordIds from BEGINNER_CHORDS (1 chord per bar)
  coachingTipEs: string;
  slots: StrumSlot[]; // 8 eighth-note slots (1 & 2 & 3 & 4 &)
}

export const STRUMMING_PATTERNS: StrummingPattern[] = [
  {
    id: 'pulse-quarters',
    title: 'Pulso Base en Negras (↓ · ↓ · ↓ · ↓)',
    style: 'Inicial',
    tuningId: 'standard',
    defaultBpm: 72,
    defaultDrumPattern: 'rock',
    chordProgression: ['Em', 'Am', 'Em', 'Am'],
    coachingTipEs: 'Suelta la muñeca como si sacudieras agua de la mano. Sube en silencio en cada "&".',
    slots: [
      { beatLabel: '1', action: 'down-accent', shortSymbol: '↓>', hintEs: 'Abajo firme' },
      { beatLabel: '&', action: 'ghost', shortSymbol: '(↑)', hintEs: 'Sube en el aire' },
      { beatLabel: '2', action: 'down', shortSymbol: '↓', hintEs: 'Abajo' },
      { beatLabel: '&', action: 'ghost', shortSymbol: '(↑)', hintEs: 'Sube en el aire' },
      { beatLabel: '3', action: 'down-accent', shortSymbol: '↓>', hintEs: 'Abajo firme' },
      { beatLabel: '&', action: 'ghost', shortSymbol: '(↑)', hintEs: 'Sube en el aire' },
      { beatLabel: '4', action: 'down', shortSymbol: '↓', hintEs: 'Abajo' },
      { beatLabel: '&', action: 'ghost', shortSymbol: '(↑)', hintEs: 'Sube en el aire' },
    ],
  },
  {
    id: 'universal-pop-rock',
    title: 'Rasgueo Universal (↓ · ↓ ↑ · ↑ ↓ ↑)',
    style: 'Inicial',
    tuningId: 'standard',
    defaultBpm: 80,
    defaultDrumPattern: 'pop-acoustic',
    chordProgression: ['Em', 'C', 'G', 'D'],
    coachingTipEs: 'El secreto está en el tiempo 3: tu mano BAJA en el aire sin tocar las cuerdas para mantener el péndulo.',
    slots: [
      { beatLabel: '1', action: 'down-accent', shortSymbol: '↓>', hintEs: 'Abajo firme' },
      { beatLabel: '&', action: 'ghost', shortSymbol: '(↑)', hintEs: 'Aire arriba' },
      { beatLabel: '2', action: 'down', shortSymbol: '↓', hintEs: 'Abajo' },
      { beatLabel: '&', action: 'up', shortSymbol: '↑', hintEs: 'Arriba suave' },
      { beatLabel: '3', action: 'ghost', shortSymbol: '(↓)', hintEs: '¡Mano fantasma!' },
      { beatLabel: '&', action: 'up', shortSymbol: '↑', hintEs: 'Arriba' },
      { beatLabel: '4', action: 'down', shortSymbol: '↓', hintEs: 'Abajo' },
      { beatLabel: '&', action: 'up', shortSymbol: '↑', hintEs: 'Arriba cierre' },
    ],
  },
  {
    id: 'blues-shuffle-strum',
    title: 'Blues Shuffle 12 Compases (↓ · ↓ ↑ ↓ · ↓ ↑)',
    style: 'Blues',
    tuningId: 'standard',
    defaultBpm: 76,
    defaultDrumPattern: 'blues-shuffle',
    chordProgression: ['E7', 'A7', 'E7', 'B7'],
    coachingTipEs: 'Acentúa los tiempos 2 y 4 junto con la caja de la batería; deja los golpes arriba cortos y ligeros.',
    slots: [
      { beatLabel: '1', action: 'down', shortSymbol: '↓', hintEs: 'Abajo' },
      { beatLabel: '&', action: 'ghost', shortSymbol: '(↑)', hintEs: 'Aire arriba' },
      { beatLabel: '2', action: 'down-accent', shortSymbol: '↓>', hintEs: 'Acento caja' },
      { beatLabel: '&', action: 'up', shortSymbol: '↑', hintEs: 'Arriba swing' },
      { beatLabel: '3', action: 'down', shortSymbol: '↓', hintEs: 'Abajo' },
      { beatLabel: '&', action: 'ghost', shortSymbol: '(↑)', hintEs: 'Aire arriba' },
      { beatLabel: '4', action: 'down-accent', shortSymbol: '↓>', hintEs: 'Acento caja' },
      { beatLabel: '&', action: 'up', shortSymbol: '↑', hintEs: 'Arriba empuje' },
    ],
  },
  {
    id: 'rock-driving-8ths',
    title: 'Rock Clásico Empuje (↓ ↓ ↑ · ↓ ↓ ↑ ·)',
    style: 'Rock',
    tuningId: 'standard',
    defaultBpm: 92,
    defaultDrumPattern: 'rock',
    chordProgression: ['E7', 'G', 'D', 'A7'],
    coachingTipEs: 'Dos golpes abajo seguidos con empuje de muñeca y rebote arriba rápido en el 2 y 4.',
    slots: [
      { beatLabel: '1', action: 'down-accent', shortSymbol: '↓>', hintEs: 'Acento 1' },
      { beatLabel: '&', action: 'down', shortSymbol: '↓', hintEs: 'Abajo' },
      { beatLabel: '2', action: 'up', shortSymbol: '↑', hintEs: 'Arriba' },
      { beatLabel: '&', action: 'ghost', shortSymbol: '(↑)', hintEs: 'Respiro' },
      { beatLabel: '3', action: 'down-accent', shortSymbol: '↓>', hintEs: 'Acento 3' },
      { beatLabel: '&', action: 'down', shortSymbol: '↓', hintEs: 'Abajo' },
      { beatLabel: '4', action: 'up', shortSymbol: '↑', hintEs: 'Arriba' },
      { beatLabel: '&', action: 'mute', shortSymbol: '×', hintEs: 'Corte seco' },
    ],
  },
  {
    id: 'numetal-chug-cut',
    title: 'Nu Metal Chug & Corte (PM ↓ · ↓> · ×)',
    style: 'Nu Metal',
    tuningId: 'drop-d',
    defaultBpm: 94,
    defaultDrumPattern: 'numetal-groove',
    chordProgression: ['D5Drop', 'D5Drop', 'F5Drop', 'G5Drop'],
    coachingTipEs: 'Apoya la palma en los "PM", levántala de golpe en el acento abierto "↓>" y apaga seco en "×".',
    slots: [
      { beatLabel: '1', action: 'palm-mute', shortSymbol: 'PM↓', hintEs: 'Chug PM' },
      { beatLabel: '&', action: 'palm-mute', shortSymbol: 'PM↓', hintEs: 'Chug PM' },
      { beatLabel: '2', action: 'down-accent', shortSymbol: '↓>', hintEs: '¡ABIERTO!' },
      { beatLabel: '&', action: 'mute', shortSymbol: '×', hintEs: 'Apagar seco' },
      { beatLabel: '3', action: 'palm-mute', shortSymbol: 'PM↓', hintEs: 'Chug PM' },
      { beatLabel: '&', action: 'palm-mute', shortSymbol: 'PM↓', hintEs: 'Chug PM' },
      { beatLabel: '4', action: 'down-accent', shortSymbol: '↓>', hintEs: '¡ABIERTO!' },
      { beatLabel: '&', action: 'mute', shortSymbol: '×', hintEs: 'Corte seco' },
    ],
  },
  {
    id: 'numetal-dropc-breakdown',
    title: 'Breakdown Pesado Drop C (↓> × · PM ↓> ×)',
    style: 'Nu Metal',
    tuningId: 'drop-c',
    defaultBpm: 84,
    defaultDrumPattern: 'numetal-breakdown',
    chordProgression: ['C5DropC', 'C5DropC', 'Eb5DropC', 'F5DropC'],
    coachingTipEs: 'Golpes lentos, pesados y súper limpios: el silencio después de "×" es lo que hace sonar masivo el riff.',
    slots: [
      { beatLabel: '1', action: 'down-accent', shortSymbol: '↓>', hintEs: 'Impacto abierto' },
      { beatLabel: '&', action: 'mute', shortSymbol: '×', hintEs: 'Silencio seco' },
      { beatLabel: '2', action: 'ghost', shortSymbol: '·', hintEs: 'Espacio' },
      { beatLabel: '&', action: 'palm-mute', shortSymbol: 'PM↓', hintEs: 'Chug grave' },
      { beatLabel: '3', action: 'down-accent', shortSymbol: '↓>', hintEs: 'Impacto abierto' },
      { beatLabel: '&', action: 'mute', shortSymbol: '×', hintEs: 'Silencio seco' },
      { beatLabel: '4', action: 'palm-mute', shortSymbol: 'PM↓', hintEs: 'Chug doble' },
      { beatLabel: '&', action: 'up', shortSymbol: '↑', hintEs: 'Empuje arriba' },
    ],
  },
];

export function getChordChangeLevelLabel(changes: number): string {
  if (changes >= 60) return '★ Cambio automático dominado';
  if (changes >= 30) return '✓ Nivel sólido para canciones reales';
  if (changes >= 20) return '✓ Listo para canciones lentas';
  return 'Calentando coordinación — prioriza limpieza sobre velocidad';
}
