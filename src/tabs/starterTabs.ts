export interface StoredTabEntry {
  id: string;
  title: string;
  artist: string;
  level: 'Inicial' | 'Básico' | 'Personal';
  format: 'alphatex' | 'binary';
  fileName?: string;
  texContent?: string;
  binaryData?: ArrayBuffer;
  bpmHint?: number;
  createdAt: number;
  builtIn?: boolean;
}

export const STARTER_TABS: StoredTabEntry[] = [
  {
    id: 'starter-blues-shuffle-e',
    title: 'Blues Shuffle Inicial en Mi',
    artist: 'FretLab Songbook',
    level: 'Inicial',
    format: 'alphatex',
    bpmHint: 84,
    createdAt: 1,
    builtIn: true,
    texContent: `\\title "Blues Shuffle Inicial en Mi"
\\subtitle "Ritmo básico en 6ª y 5ª cuerda"
\\tempo 84
\\track "Guitarra Eléctrica"
\\instrument 27
.
:8 (0.6 2.5) (0.6 2.5) (0.6 4.5) (0.6 4.5) (0.6 2.5) (0.6 2.5) (0.6 4.5) (0.6 2.5) |
(0.6 2.5) (0.6 2.5) (0.6 4.5) (0.6 4.5) (0.6 2.5) (0.6 2.5) (0.6 4.5) (0.6 2.5) |
(0.5 2.4) (0.5 2.4) (0.5 4.4) (0.5 4.4) (0.5 2.4) (0.5 2.4) (0.5 4.4) (0.5 2.4) |
(0.6 2.5) (0.6 2.5) (0.6 4.5) (0.6 4.5) (0.6 2.5) (0.6 2.5) (0.6 4.5) (0.6 2.5) |
(2.5 4.4) (2.5 4.4) (2.5 6.4) (2.5 4.4) (0.5 2.4) (0.5 2.4) (0.5 4.4) (0.5 2.4) |
(0.6 2.5) (0.6 2.5) 3.6 4.6 (2.5 4.4).2`,
  },
  {
    id: 'starter-arpegio-am',
    title: 'Arpegio Limpio en La menor',
    artist: 'FretLab Songbook',
    level: 'Inicial',
    format: 'alphatex',
    bpmHint: 72,
    createdAt: 2,
    builtIn: true,
    texContent: `\\title "Arpegio Limpio en La menor"
\\subtitle "Am - C - G - Em con cuerdas abiertas"
\\tempo 72
\\track "Guitarra Limpia"
\\instrument 25
.
:8 0.5 2.4 2.3 1.2 0.1 1.2 2.3 2.4 |
3.5 2.4 0.3 1.2 0.1 1.2 0.3 2.4 |
3.6 2.5 0.4 0.3 0.2 0.3 0.4 2.5 |
0.6 2.5 2.4 0.3 0.2 0.3 2.4 2.5 |
(0.5 2.4 2.3 1.2 0.1).1`,
  },
  {
    id: 'starter-rock-powerchords',
    title: 'Riff Power Chords Rock en Sol',
    artist: 'FretLab Songbook',
    level: 'Básico',
    format: 'alphatex',
    bpmHint: 96,
    createdAt: 3,
    builtIn: true,
    texContent: `\\title "Riff Power Chords Rock en Sol"
\\subtitle "Quintas G5 - C5 - D5 - E5"
\\tempo 96
\\track "Guitarra Rock"
\\instrument 29
.
:8 (3.6 5.5) (3.6 5.5) r (3.6 5.5) (3.5 5.4) (3.5 5.4) r (3.5 5.4) |
(5.5 7.4) (5.5 7.4) r (5.5 7.4) (0.6 2.5) (0.6 2.5) (3.6 5.5) (0.6 2.5) |
(3.6 5.5) (3.6 5.5) (3.6 5.5) (3.6 5.5) (3.5 5.4) (3.5 5.4) (3.5 5.4) (3.5 5.4) |
(5.5 7.4) (5.5 7.4) (5.5 7.4) (5.5 7.4) (3.6 5.5).2`,
  },
  {
    id: 'starter-melodia-do',
    title: 'Melodía Primera Posición en Do',
    artist: 'FretLab Songbook',
    level: 'Inicial',
    format: 'alphatex',
    bpmHint: 76,
    createdAt: 4,
    builtIn: true,
    texContent: `\\title "Melodía Primera Posición en Do"
\\subtitle "Lectura inicial de notas sueltas"
\\tempo 76
\\track "Guitarra"
\\instrument 25
.
:4 3.5 0.4 2.4 3.4 |
0.3 2.3 0.2 1.2 |
1.2 0.2 2.3 0.3 |
3.4 2.4 0.4 3.5 |
:8 3.5 2.4 0.3 1.2 0.1 1.2 0.3 2.4 |
3.5.1`,
  },
];
