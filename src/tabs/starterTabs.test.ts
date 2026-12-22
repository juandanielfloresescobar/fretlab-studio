import * as alphaTab from '@coderline/alphatab';
import { describe, expect, it } from 'vitest';
import { asciiTabToAlphaTex } from './asciiTabParser';
import { STARTER_TABS } from './starterTabs';

function parseAlphaTex(tex: string): alphaTab.model.Score {
  const importer = new alphaTab.importer.AlphaTexImporter();
  const settings = new alphaTab.Settings();
  importer.initFromString(tex, settings);
  return importer.readScore();
}

describe('Starter Songbook & ASCII Tab alphaTab integration', () => {
  it.each(STARTER_TABS)('parses starter tab "$title" cleanly with alphaTab AlphaTexImporter', (tab) => {
    expect(tab.texContent).toBeTruthy();
    const score = parseAlphaTex(tab.texContent!);
    expect(score.title).toBe(tab.title);
    expect(score.tracks.length).toBeGreaterThanOrEqual(1);
    expect(score.masterBars.length).toBeGreaterThanOrEqual(4);
  });

  it('parses converted 6-string ASCII tab cleanly with alphaTab AlphaTexImporter', () => {
    const ascii = `
e|-----------------|-----------------|
B|-----------------|-----------------|
G|-----------------|-----------------|
D|---------2-------|-----------------|
A|-----2-------2---|---0---2---3-----|
E|-0-3---5-------0-|-3---5-----------|
`;
    const tex = asciiTabToAlphaTex(ascii, { title: 'Riff Prueba', bpm: 88 });
    const score = parseAlphaTex(tex);
    expect(score.title).toBe('Riff Prueba');
    expect(score.tempo).toBe(88);
    expect(score.tracks.length).toBe(1);
    expect(score.masterBars.length).toBeGreaterThanOrEqual(2);
  });
});
