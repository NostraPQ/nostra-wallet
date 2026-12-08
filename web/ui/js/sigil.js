// A small seal for an address: a plaque with cut corners (the same cut as the app's buttons) holding four
// geometric pieces on a 2 x 2 grid: arches, quarter discs, pediment halves, discs and blocks, in the violet palette.
// Everything comes from the public address alone, so the same address always gets the same seal, and with
// 8 colourings and about 30 choices for each of the 4 cells, two addresses rarely share one. No other data is used.
// Plain module, no imports: the wallet (ui/js/sigil.js) and the explorer (js/sigil.js) each keep the same copy of this file.

const V = 40;           // the drawing is 40 x 40 units
const P = 6, C = 14;    // the grid starts 6 units in; each cell is 14 units (whole pixels at 20, 40 and 80 px)
const CUT = 6;          // the plaque's cut corners

// Plaque (g), main piece colour (a), second piece colour (b). Dark plaques carry light pieces and the other way round.
const TONE = [
  { g: '#54468C', a: '#F1EDFC', b: '#A99BE0' },
  { g: '#29233F', a: '#D9D1F0', b: '#8676C2' },
  { g: '#685AA0', a: '#FBFAFD', b: '#2E2650' },
  { g: '#D9D1F0', a: '#54468C', b: '#8676C2' },
  { g: '#BEB2E8', a: '#29233F', b: '#FBFAFD' },
  { g: '#3E3560', a: '#BEB2E8', b: '#7E72AE' },
  { g: '#A99BE0', a: '#29233F', b: '#F1EDFC' },
  { g: '#8676C2', a: '#FBFAFD', b: '#29233F' },
];

// The pieces a cell can hold. Turned ones come in four turns (r = 0..3, a quarter turn each).
// q: a quarter disc from one corner; h: an arch standing on one side; t: half the cell cut on its diagonal;
// o: a disc; s: a full block; e: empty (only ever one empty cell per seal).
const KINDS = ['q', 'q', 'h', 'h', 't', 't', 'o', 's', 'e'], ROUND = ['o', 'q', 'h', 't'];

// 16 well-mixed bytes from any string (FNV-1a with four salts), so near-identical addresses look unrelated.
function bytes(text) {
  const out = [];
  for (let salt = 0; salt < 4; salt++) {
    let h = 0x811c9dc5 ^ (salt * 0x9e3779b9);
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
    out.push(h & 255, (h >>> 8) & 255, (h >>> 16) & 255, (h >>> 24) & 255);
  }
  return out;
}

// Which colouring and pieces an address gets: tone, and per cell { k: kind, r: turn, c: 'a' or 'b' }.
export function sigilParts(address) {
  const b = bytes(String(address ?? '').trim().toLowerCase());
  // A block or an empty cell only once per seal (two of either read as one big shape); a repeat becomes a round piece.
  const once = new Set();
  const cells = [0, 1, 2, 3].map(i => {
    let k = KINDS[b[1 + i] % KINDS.length];
    if (k === 's' || k === 'e') { if (once.has(k)) k = ROUND[(b[14] + i) % 4]; else once.add(k); }
    return { k, r: b[5 + i] & 3, c: (b[9 + i] & 1) ? 'b' : 'a' };
  });
  // at least two cells in the main colour, so every seal reads clearly against its plaque
  if (cells.filter(x => x.c === 'a').length < 2) cells[b[13] & 3].c = 'a', cells[(b[13] + 2) & 3].c = 'a';
  return { tone: b[0] % TONE.length, cells };
}

// One piece as path data, drawn in the cell whose top left corner is (x, y).
function piece({ k, r }, x, y) {
  const c = C, m = c / 2;
  // the cell's corners, clockwise from the top left; a turn starts the walk at another corner
  const pt = [[x, y], [x + c, y], [x + c, y + c], [x, y + c]];
  const at = i => pt[(i + r) % 4];
  switch (k) {
    case 'q': { // a quarter disc: centre on one corner, curving through the opposite two
      const [o, p1, , p3] = [at(0), at(1), at(2), at(3)];
      return `M${o}L${p1}A${c} ${c} 0 0 1 ${p3}Z`;
    }
    case 'h': { // an arch: its flat side on one edge of the cell
      const [p0, p1] = [at(3), at(2)];
      return `M${p0}A${m} ${m} 0 0 1 ${p1}Z`;
    }
    case 't': { const [p0, p1, p2] = [at(0), at(1), at(2)]; return `M${p0}L${p1}L${p2}Z`; }
    case 'o': return `M${x} ${y + m}a${m} ${m} 0 1 0 ${c} 0a${m} ${m} 0 1 0 ${-c} 0Z`;
    case 's': return `M${x} ${y}h${c}v${c}h${-c}Z`;
    default: return '';
  }
}

// The seal as an SVG string. size: the drawn size in CSS pixels (20, 40 and 80 put every straight edge on a whole pixel).
export function sigil(address, size = 40, { cls = '', title = '', parts: set = null } = {}) {
  const parts = { ...sigilParts(address), ...set }, t = TONE[parts.tone % TONE.length];
  const plaque = `M${CUT} 0H${V - CUT}L${V} ${CUT}V${V - CUT}L${V - CUT} ${V}H${CUT}L0 ${V - CUT}V${CUT}Z`;
  const paths = { a: '', b: '' };
  parts.cells.forEach((cell, i) => { paths[cell.c] += piece(cell, P + (i % 2) * C, P + Math.floor(i / 2) * C).replace(/,/g, ' '); });
  // Large seals get a fine inner frame, like the rim of a coin die; small ones stay plain so they stay crisp.
  const rim = size >= 56 ? `<path fill="none" stroke="${t.a}" stroke-opacity=".28" stroke-width=".6" d="M${CUT + .6} 2.3H${V - CUT - .6}L${V - 2.3} ${CUT + .6}V${V - CUT - .6}L${V - CUT - .6} ${V - 2.3}H${CUT + .6}L2.3 ${V - CUT - .6}V${CUT + .6}Z"/>` : '';
  const body = `<path fill="${t.g}" d="${plaque}"/>${rim}${paths.b ? `<path fill="${t.b}" d="${paths.b}"/>` : ''}${paths.a ? `<path fill="${t.a}" d="${paths.a}"/>` : ''}`;
  const label = title ? ` role="img" aria-label="${String(title).replace(/[&<>"]/g, '')}"` : ' aria-hidden="true"';
  return `<svg class="sigil${cls ? ` ${cls}` : ''}" viewBox="0 0 ${V} ${V}" width="${size}" height="${size}"${label}>${body}</svg>`;
}
