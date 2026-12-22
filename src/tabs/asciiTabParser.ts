/**
 * Converts a standard 6-string plain-text ASCII guitar tab into valid alphaTex
 * so beginners can paste simple tabs from anywhere and practice them with
 * alphaTab's synchronized cursor, tempo control, looping, and audio playback.
 */
export function asciiTabToAlphaTex(
  rawText: string,
  options?: { title?: string; bpm?: number },
): string {
  const title = (options?.title || 'Tab Importada').replace(/"/g, "'");
  const bpm = Math.max(40, Math.min(220, Math.round(options?.bpm ?? 85)));

  // If user already pasted alphaTex syntax, preserve it cleanly
  if (/\\title|\\tempo|\.\s*[\r\n]|\d+\.\d+/.test(rawText) && !/^[eBGDAE]\|/m.test(rawText)) {
    return rawText.trim();
  }

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);

  // Group into 6-line blocks representing strings 1 (high e) through 6 (low E)
  const stringLineRegex = /^(?:[eEBGDAa#b]{1,2})?\s*\|(.+)$/;
  const matchedLines: string[] = [];

  for (const line of lines) {
    const m = line.match(stringLineRegex);
    if (m) {
      matchedLines.push(m[1]);
    }
  }

  if (matchedLines.length < 6) {
    throw new Error(
      'No se detectaron las 6 líneas de tablatura (e| B| G| D| A| E|). Pega un bloque estándar de 6 cuerdas o usa formato alphaTex.',
    );
  }

  const blocks: string[][] = [];
  for (let i = 0; i + 5 < matchedLines.length; i += 6) {
    blocks.push(matchedLines.slice(i, i + 6));
  }

  const allBeats: string[] = [];

  for (const block of blocks) {
    const maxLen = Math.max(...block.map((s) => s.length));
    let col = 0;

    while (col < maxLen) {
      // Check if column is a bar divider across most strings
      const isBar = block.filter((s) => s[col] === '|').length >= 4;
      if (isBar) {
        if (allBeats.length > 0 && allBeats[allBeats.length - 1] !== '|') {
          allBeats.push('|');
        }
        col++;
        continue;
      }

      // Extract notes occurring at this column (handles 2-digit frets like 10, 12, 15)
      const notesInCol: Array<{ stringNum: number; fret: number }> = [];
      let advance = 1;

      for (let strIdx = 0; strIdx < 6; strIdx++) {
        const line = block[strIdx];
        const ch = line[col];
        if (ch && /\d/.test(ch)) {
          const nextCh = line[col + 1];
          if (nextCh && /\d/.test(nextCh)) {
            const fret = Number.parseInt(ch + nextCh, 10);
            if (fret <= 24) {
              notesInCol.push({ stringNum: strIdx + 1, fret });
              advance = 2;
              continue;
            }
          }
          notesInCol.push({ stringNum: strIdx + 1, fret: Number.parseInt(ch, 10) });
        }
      }

      if (notesInCol.length === 1) {
        const n = notesInCol[0];
        allBeats.push(`${n.fret}.${n.stringNum}.8`);
      } else if (notesInCol.length > 1) {
        const chordNotes = notesInCol.map((n) => `${n.fret}.${n.stringNum}`).join(' ');
        allBeats.push(`(${chordNotes}).4`);
      }

      col += advance;
    }
  }

  // Strip leading/trailing bar markers and collapse consecutive bars
  const cleaned: string[] = [];
  for (const token of allBeats) {
    if (token === '|') {
      if (cleaned.length > 0 && cleaned[cleaned.length - 1] !== '|') {
        cleaned.push('|');
      }
    } else {
      cleaned.push(token);
    }
  }
  while (cleaned.length > 0 && cleaned[cleaned.length - 1] === '|') {
    cleaned.pop();
  }

  if (cleaned.length === 0) {
    throw new Error('No se encontraron trastes numéricos (0–24) dentro de la tablatura.');
  }

  // If no explicit bars exist, group every 8 beats into bars cleanly
  let bodyTokens = cleaned;
  if (!cleaned.includes('|')) {
    bodyTokens = [];
    for (let i = 0; i < cleaned.length; i++) {
      if (i > 0 && i % 8 === 0) bodyTokens.push('|');
      bodyTokens.push(cleaned[i]);
    }
  }

  return [
    `\\title "${title}"`,
    `\\tempo ${bpm}`,
    `\\instrument 25`,
    '.',
    bodyTokens.join(' '),
  ].join('\n');
}
