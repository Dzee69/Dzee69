import fs from 'node:fs';
import path from 'node:path';

const IN_DIR = process.env.PACMAN_DIR || 'dist';
const OUT_DIR = process.env.OUT_DIR || 'output_dist';

// Recolor only GitHub's 4 green contribution levels into Crimson -> Orange (Magma)
// Pac-Man and ghosts are embedded PNG sprites, so they stay untouched & iconic.
const PALETTES = {
  'pacman-contribution-graph-dark.svg': {
    '#0e4429': '#6b1218', // Level 1: Deep ember crimson
    '#006d32': '#b91c1c', // Level 2: Rich crimson red
    '#26a641': '#ef4444', // Level 3: Bright red
    '#39d353': '#f97316', // Level 4: Blazing orange (magma peak)
  },
  'pacman-contribution-graph.svg': {
    '#9be9a8': '#fed7aa', // Level 1: Soft warm orange
    '#40c463': '#fb923c', // Level 2: Vibrant orange
    '#30a14e': '#ef4444', // Level 3: Crimson red
    '#216e39': '#991b1b', // Level 4: Deep crimson
  },
};

fs.mkdirSync(OUT_DIR, { recursive: true });

for (const [filename, colorMap] of Object.entries(PALETTES)) {
  const srcPath = path.join(IN_DIR, filename);
  const dstPath = path.join(OUT_DIR, filename);

  if (!fs.existsSync(srcPath)) {
    throw new Error(`Expected Pac-Man SVG not found: ${srcPath}`);
  }

  let svg = fs.readFileSync(srcPath, 'utf8');
  let replacements = 0;

  for (const [fromHex, toHex] of Object.entries(colorMap)) {
    const regex = new RegExp(fromHex, 'gi');
    const matches = svg.match(regex);
    if (matches) {
      replacements += matches.length;
      svg = svg.replace(regex, toHex);
    }
  }

  fs.writeFileSync(dstPath, svg, 'utf8');
  console.log(`Recolored ${filename} -> Crimson-Orange (${replacements} color tokens updated)`);
}
