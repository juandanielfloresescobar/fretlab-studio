import { describe, expect, it } from 'vitest';
import { asciiTabToAlphaTex } from './asciiTabParser';

describe('ASCII Tab to alphaTex parser', () => {
  it('converts a standard 6-string riff with single & double-digit frets and chords', () => {
    const sample = `
e|-----------------|---0---12---|
B|-----------------|---0--------|
G|-----------------|------------|
D|---------2-------|------------|
A|-----2-----------|------------|
E|-0-3---5---3-0---|------------|
`;
    const tex = asciiTabToAlphaTex(sample, { title: 'Mi Riff', bpm: 92 });
    expect(tex).toContain('\\title "Mi Riff"');
    expect(tex).toContain('\\tempo 92');
    expect(tex).toContain('0.6.8');
    expect(tex).toContain('3.6.8');
    expect(tex).toContain('2.5.8');
    expect(tex).toContain('(0.1 0.2).4');
    expect(tex).toContain('12.1.8');
  });

  it('throws a clear Spanish message if fewer than 6 strings are provided', () => {
    expect(() => asciiTabToAlphaTex('E|-0-3-5-|')).toThrow(/6 líneas/);
  });
});
