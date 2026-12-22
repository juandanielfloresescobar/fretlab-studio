import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDist = path.join(rootDir, 'node_modules', '@coderline', 'alphatab', 'dist');
const outDir = path.join(rootDir, 'public', 'alphatab');

if (!fs.existsSync(srcDist)) {
  console.error('[sync-alphatab] @coderline/alphatab dist directory not found.');
  process.exit(1);
}

fs.mkdirSync(path.join(outDir, 'font'), { recursive: true });
fs.mkdirSync(path.join(outDir, 'soundfont'), { recursive: true });

fs.copyFileSync(
  path.join(srcDist, 'alphaTab.min.js'),
  path.join(outDir, 'alphaTab.min.js'),
);

fs.copyFileSync(
  path.join(srcDist, 'soundfont', 'sonivox.sf2'),
  path.join(outDir, 'soundfont', 'sonivox.sf2'),
);

const fontFiles = fs.readdirSync(path.join(srcDist, 'font'));
for (const file of fontFiles) {
  if (/\.(woff2?|otf|svg|eot)$/i.test(file)) {
    fs.copyFileSync(
      path.join(srcDist, 'font', file),
      path.join(outDir, 'font', file),
    );
  }
}

console.log('[sync-alphatab] Assets synced to public/alphatab');
