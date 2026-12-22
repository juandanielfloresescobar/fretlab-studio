export interface StoredTabEntry {
  id: string;
  title: string;
  artist: string;
  level: 'Blues' | 'Nu Metal' | 'Púa' | 'Personal';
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
    artist: 'FretLab Blues',
    level: 'Blues',
    format: 'alphatex',
    bpmHint: 84,
    createdAt: 1,
    builtIn: true,
    texContent: `\\title "Blues Shuffle Inicial en Mi"
\\subtitle "Ritmo 12 compases en 6ª y 5ª cuerda"
\\tempo 84
\\track "Guitarra Blues"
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
    id: 'starter-numetal-dropd',
    title: 'Riff Nu Metal Chug (Drop D)',
    artist: 'FretLab Nu Metal',
    level: 'Nu Metal',
    format: 'alphatex',
    bpmHint: 96,
    createdAt: 2,
    builtIn: true,
    texContent: `\\title "Riff Nu Metal Chug (Drop D)"
\\subtitle "Power Chords 1 dedo + Palm Mute"
\\tempo 96
\\track "Guitarra Drop D"
\\tuning D2 A2 D3 G3 B3 E4
\\instrument 30
.
:8 0.6{pm} 0.6{pm} (3.6 3.5 3.4) r 0.6{pm} 0.6{pm} (1.6 1.5 1.4) r |
0.6{pm} 0.6{pm} (5.6 5.5 5.4) (3.6 3.5 3.4) 0.6{pm} 0.6{pm} (1.6 1.5 1.4).4 |
(0.6 0.5 0.4) (0.6 0.5 0.4) r (3.6 3.5 3.4) (5.6 5.5 5.4) (3.6 3.5 3.4) (1.6 1.5 1.4) (0.6 0.5 0.4) |
0.6{pm} 0.6{pm} 0.6{pm} (3.6 3.5 3.4) (0.6 0.5 0.4).2`,
  },
  {
    id: 'starter-numetal-intro-clean',
    title: 'Intro Limpia Oscura (Arpegio Dm)',
    artist: 'FretLab Nu Metal',
    level: 'Nu Metal',
    format: 'alphatex',
    bpmHint: 76,
    createdAt: 3,
    builtIn: true,
    texContent: `\\title "Intro Limpia Oscura (Arpegio Dm)"
\\subtitle "Ideal con preset Intro Chorus"
\\tempo 76
\\track "Guitarra Clean Chorus"
\\tuning D2 A2 D3 G3 B3 E4
\\instrument 27
.
:8 0.6 0.4 2.3 3.2 1.1 3.2 2.3 0.4 |
1.6 0.4 3.3 3.2 1.1 3.2 3.3 0.4 |
3.6 0.4 2.3 1.2 0.1 1.2 2.3 0.4 |
(0.6 0.4 2.3 3.2).1`,
  },
  {
    id: 'starter-arpegio-am',
    title: 'Arpegio Limpio & Púa Alterna en La menor',
    artist: 'FretLab Púa',
    level: 'Púa',
    format: 'alphatex',
    bpmHint: 74,
    createdAt: 4,
    builtIn: true,
    texContent: `\\title "Arpegio Limpio & Púa Alterna en La menor"
\\subtitle "Am - C - G - Em"
\\tempo 74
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
    id: 'starter-blues-turnaround',
    title: 'Fraseo Blues & Turnaround en Mi',
    artist: 'FretLab Blues',
    level: 'Blues',
    format: 'alphatex',
    bpmHint: 78,
    createdAt: 5,
    builtIn: true,
    texContent: `\\title "Fraseo Blues & Turnaround en Mi"
\\subtitle "Pentatónica y cierre clásico"
\\tempo 78
\\track "Guitarra Blues"
\\instrument 27
.
:8 0.6 3.6 0.5 2.5 0.4 2.4 0.3 2.3 |
3.1 0.1 3.2 0.2 2.3 0.3 2.4 0.4 |
4.3 0.1 3.3 0.1 2.3 0.1 1.3 0.1 |
0.6 1.5 2.5 (2.5 1.4 2.3).2`,
  },
];
