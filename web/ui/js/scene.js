// The moving parts of the look: the website's grain over the whole app, the banknote's rosette and foil,
// and the two layouts that hold a scene (the ink plate inside the app, and the stage before the wallet opens:
// an engraved stone floor in front of the stair, and on the unlock screen engraved rays of light behind the temple).
// Everything stops when the window is hidden and stays still for people who ask for reduced motion.
import { esc, icon } from './dom.js';
import { sigil } from './sigil.js';
import { effectiveTheme, setTheme } from './theme.js';

const still = matchMedia('(prefers-reduced-motion: reduce)');
export const MARK = '<svg class="mk" viewBox="0 0 700 700" aria-hidden="true"><path fill="currentColor" d="M0 0H300V300H500V600H600V0H700V700H400V400H200V100H100V700H0Z"/></svg>';
export const lockup = (href = '#/overview') => `<a class="lockup" href="${href}" aria-label="Nostra Wallet">${MARK}Nostra <span>wallet</span></a>`;
const src = art => new URL(`ui/art/${art}.webp`, document.baseURI).href;

// The approved full-size art files only (smaller copies changed how the art looks).
// An engraved picture: the right size for the screen, decoded off the main thread, lazy unless it is the first thing seen.
export const pic = (name, { alt = '', cls = '', style = '', sizes = '100vw', eager = false, high = false } = {}) =>
  `<img${cls ? ` class="${cls}"` : ''} src="ui/art/${name}.webp" alt="${esc(alt)}"${alt ? '' : ' aria-hidden="true"'} decoding="async"${eager ? '' : ' loading="lazy"'}${high ? ' fetchpriority="high"' : ''}${style ? ` style="${style}"` : ''}>`;

// The website's grain: a small sheet of fine violet noise, moved a few times a second.
export function grain() {
  if (document.querySelector('.grain')) return;
  const sheet = document.createElement('canvas'), g = sheet.getContext('2d'); sheet.width = sheet.height = 160;
  const d = g.createImageData(160, 160), noise = Array.from({ length: 160 * 160 }, () => Math.random());
  // Two sheets of the same noise: the day one, and a lighter one for night. The night strength is drawn in, not set
  // with an opacity on the layer: iPhone Safari kept the wrong colour on its own bars under a see-through full-screen layer.
  const draw = strength => { noise.forEach((r, k) => d.data.set([84, 70, 140, r > 0.5 ? (r - 0.5) * 2 * 18 * strength : 0], k * 4)); g.putImageData(d, 0, 0); return `url(${sheet.toDataURL()})`; };
  const n = document.createElement('div'); n.className = 'grain'; n.setAttribute('aria-hidden', 'true');
  n.style.setProperty('--grain', draw(1)); n.style.setProperty('--grain-night', draw(0.7));
  document.body.append(n);
}

// A dark violet plate holding one wide engraved scene: the top of every main screen. state.page() calls this when a
// screen asks for a picture. Pictures listed in SCENES become a composed scene: the main piece big in front, with
// architecture behind it, a base under it and smaller pieces around it, all from ui/art. The scene breaks out of the
// plate at the bottom and the right.
// A layer: [picture, left %, bottom %, width %, kind]. Kinds: bk (far, faded), base, side, main, front, coin (a coin lying down).
const SCENES = {
  arca: [['arcus', 2, 20, 96, 'bk'], ['gradus', 6, 3, 86, 'base'], ['herm', 83, 12, 13, 'side'], ['arca', 24, 12, 52, 'main'], ['nummi', -2, 1, 28, 'front'], ['denar', 66, 1, 10, 'coin'], ['denar', 76, -1, 7, 'coin']],
  mint: [['forum', 0, 24, 100, 'bk'], ['gradus', 4, 3, 88, 'base'], ['amphora', 84, 11, 14, 'side'], ['mint', 14, 12, 70, 'main'], ['nummi', -3, 1, 25, 'front'], ['denar', 70, 0, 9, 'coin']],
  murus: [['arcus', 10, 26, 84, 'bk'], ['murus', 0, 14, 100, 'main'], ['scutum', -2, 1, 18, 'front'], ['sera', 74, 1, 26, 'front']],
  gears: [['forum', 2, 22, 96, 'bk'], ['gradus', 8, 3, 84, 'base'], ['lucerna', 84, 11, 11, 'side'], ['gears', 8, 18, 82, 'main'], ['machina', -4, 1, 26, 'front']],
  sundial: [['temple', 4, 24, 92, 'bk'], ['gradus', 6, 3, 86, 'base'], ['lucerna', 85, 11, 10, 'side'], ['sundial', 14, 11, 70, 'main'], ['volumina', -4, 1, 24, 'front']],
  officina: [['aqua', 0, 34, 100, 'bk'], ['officina', 0, 14, 100, 'main'], ['dolabra', -3, 0, 24, 'front'], ['nummi', 80, 0, 18, 'front']],
  janus: [['temple', 4, 24, 92, 'bk'], ['gradus', 8, 3, 84, 'base'], ['libra', 80, 11, 18, 'side'], ['janus', 18, 13, 62, 'main'], ['denar', 4, 0, 10, 'coin'], ['denar', 14, -1, 7, 'coin']],
};
const scene = (art, alt) => `<div class="scene" data-art="${esc(art)}"><i class="cast" aria-hidden="true"></i>${SCENES[art].map(([a, x, b, w, k]) =>
  pic(a, { cls: `lay ${k}`, alt: k === 'main' ? alt : '', style: `--x:${x}%;--b:${b}%;--w:${w}%`, sizes: `(max-width:860px) ${Math.round(w * 1.12)}vw, ${Math.round(w * 0.62)}vw`, eager: true })).join('')}</div>`;
// (SCENES and scene() above are the old dark plate's collage, kept only until nothing asks for them.)
// The screen pictures (7 Dec, second version): one wide engraved stone scene per screen, rendered with the site's
// engraver (shapes + live.js) into ui/art/scena-*.webp. A stone stylobate runs the whole width, the screen's object
// stands on the right and Greek/Latin architecture recedes to the left, where it fades out under the words.
// "-t" files frame the same scene taller, for the start screens. Old art names map onto the new scenes.
const SCENA = {
  nummus: { tall: true, alt: 'Engraving of a Nostra coin standing in a bronze cradle on a carved stone stand, coin stacks on the steps and a colonnade behind' },
  cista: { alt: 'Engraving of an open strongbox heaped with coins, a coin falling in, an arcade behind and an urn on a plinth' },
  horologium: { tall: true, alt: 'Engraving of a sundial on a fluted column, scrolls on the steps, a Doric colonnade behind and an inscribed stele' },
  claustrum: { tall: true, alt: 'Engraving of a bronze door in a stone doorway, shut with a round padlock, a key lying on the step and a stone wall beside it' },
  rotae: { alt: 'Engraving of stone gears meshing on their piers, the largest with the Nostra N, a Corinthian colonnade behind' },
  mola: { alt: 'Engraving of a Roman millstone with its lever, a pickaxe and coin stacks, and a mine entrance with an ore cart in the rock behind' },
  trutina: { tall: true, alt: 'Engraving of a pair of scales on an Ionic column, two padlocks in one pan and coins in the other, a temple front behind' },
  claves: { tall: true, alt: 'Engraving of two keys with the Nostra N crossed on a stone plinth, an arch and columns beside them' },
};
const FROM_ART = { mint: 'nummus', forum: 'nummus', denar: 'nummus', arca: 'cista', sundial: 'horologium', murus: 'claustrum', 'temple-hi': 'claustrum', gears: 'rotae', officina: 'mola', janus: 'trutina', 'sunken-key': 'claves' };
// On the start screens the tall frame is used, except between 601 and 860px wide, where the stone panel becomes a
// wide strip above the form and the wide frame fits it without cutting the object off.
const STRIP = '(min-width:601px) and (max-width:860px)';
// `strip`: between 601 and 860px the wide frame instead of the tall one. The start screens that show their picture whole
// (15b) keep the tall frame at every width: nothing is cut, so it fills the space best.
const scena = (art, tall = false, strip = true) => {
  const k = FROM_ART[art] || (SCENA[art] ? art : 'nummus'), s = SCENA[k], t = tall && s.tall, wide = `ui/art/scena-${k}.webp`, file = t ? `ui/art/scena-${k}-t.webp` : wide;
  const url = f => new URL(f, document.baseURI).href, img = `<img src="${file}" alt="${esc(s.alt)}" decoding="async" fetchpriority="high">`;
  return `<div class="scena${tall ? ' alta' : ''}" data-scena="${k}" style="--art:url('${url(file)}');--art-w:url('${url(wide)}')">${t && strip ? `<picture><source media="${STRIP}" srcset="${wide}">${img}</picture>` : img}<i class="lux" aria-hidden="true"></i></div>`;
};

// The top of every main screen (7 Dec): a white stone plate with the words on the left and the screen's wide
// engraved scene across the plate behind them, fading out under the words.
export function band({ art, title, la = '', sub = '', acts = '', back = '', hero = '' }) {
  // The scene comes first so that on phones it can sit at the top of the plate with the words under it.
  return `<section class="plate vista">
    ${scena(art)}
    <div class="plate-text">${back ? `<a class="back" href="${esc(String(back[0]).startsWith('#/') ? back[0] : '#/overview')}">${icon('back')} ${esc(back[1])}</a>` : ''}${hero || `${la ? `<p class="la" lang="la">${la}</p>` : ''}<h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}`}${acts ? `<div class="acts">${acts}</div>` : ''}</div>
  </section>`;
}

// The forum floor in front of the stair: square stone slabs in true perspective, every other slab shaded with
// engraved lines that close up as they recede, the way a banknote engraver shades a pavement. Drawn once, still.
let FLOOR = '';
function floor() {
  if (FLOOR) return FLOOR;
  const W = 2400, H = 600, cx = W / 2, yh = -260, K = H - yh, d = 0.46, top = K / -yh;
  const y = z => yh + K / z, x = (X, z) => cx + (X * K) / z, n = v => Math.round(v * 10) / 10;
  let joints = '', shade = '';
  const rows = []; for (let z = 1 - d; y(z) > 0; z += d) rows.push(z);
  for (const z of rows) if (y(z) < H) joints += `M0 ${n(y(z))}H${W}`;
  const reach = Math.ceil(cx / (K / top) / d) + 1;
  for (let j = -reach; j <= reach; j++) joints += `M${n(x(j * d, top))} 0L${n(x(j * d, 1 - d))} ${n(y(1 - d))}`;
  rows.forEach((z, k) => {
    const lines = Math.max(5, Math.round(14 / z));
    for (let j = -reach; j < reach; j++) {
      if ((j + k) & 1) continue;
      for (let m = 1; m <= lines; m++) {
        const zz = z + (d * m) / (lines + 1), yy = y(zz);
        if (yy > H || yy < 0) continue;
        shade += `M${n(x(j * d, zz))} ${n(yy)}H${n(x((j + 1) * d, zz))}`;
      }
    }
  });
  return (FLOOR = `<div class="pavimentum" aria-hidden="true"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMin slice" focusable="false"><path class="sh" d="${shade}"/><path class="jt" d="${joints}"/></svg></div>`);
}

// Unlock: fine engraved rays behind the temple, as on an old banknote. They come up once when the screen opens.
let RAYS = '';
function rays() {
  if (RAYS) return RAYS;
  let d = '';
  for (let k = 0; k < 144; k++) {
    const a = (k / 144) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), r0 = 90, r1 = k % 2 ? 330 : k % 4 ? 420 : 500;
    d += `M${(c * r0).toFixed(1)} ${(s * r0).toFixed(1)}L${(c * r1).toFixed(1)} ${(s * r1).toFixed(1)}`;
  }
  return (RAYS = `<i class="radii" aria-hidden="true"><svg viewBox="-500 -500 1000 1000" focusable="false"><path d="${d}"/></svg></i>`);
}

// The screens before the wallet opens: a stone panel with the words and the form, and the scene beside it.
// close: the picture is a big close-up, cropped off the left and bottom. meta: a quiet row along the bottom of the picture.
// Inside the app (a wallet is open), the start screens are plain pages: a Cancel link, the heading, the form.
// No stage, logo, picture or feature columns (the app's first rule). app.js sets this before each screen.
// The start screens' own theme switch: the app's switch sits in the shell, which is hidden before a wallet is open.
const themeIcon = () => icon(effectiveTheme() === 'dark' ? 'sun' : 'moon');
addEventListener('click', e => { if (e.target.closest?.('.stagetheme')) setTheme(effectiveTheme() === 'dark' ? 'light' : 'dark'); });
addEventListener('theme', () => { for (const b of document.querySelectorAll('.stagetheme')) b.innerHTML = themeIcon(); });
let plain = false;
export const stagePlain = on => { plain = Boolean(on); };
export function stage({ art, alt = '', la = '', en = '', lead = '', body = '', foot = '', tag = '', close = false, meta = '', gear = false, site = false }) {
  if (plain) return `<section class="addpage"><a class="more addcancel" href="#/welcome">${icon('back')} Cancel</a><h1>${en}</h1>${lead ? `<p class="lead">${lead}</p>` : ''}<div class="addbody">${body}</div></section>`;
  // Unlock on phones: the short hero (temple cropped to its pediment and doors, no steps).
  // The CSS only applies it at 600px and below, so desktop keeps the full stage.
  const short = close;
  // The name first (15b): on phones the picture comes before the stone panel, so the panel's header is shown at the top of
  // the picture instead (the same header, drawn twice; CSS shows one of the two at each width).
  const top = `${lockup('#/welcome')}${site ? `<a class="site" href="https://nostra.sh" rel="noopener">nostra.sh ${icon('ext')}</a>` : ''}${tag ? `<span class="tag">${esc(tag)}</span>` : ''}<button class="ib stagetheme" type="button" aria-label="Switch light or dark theme" title="Theme">${themeIcon()}</button>${gear ? `<a class="gear" href="#/settings" aria-label="Settings" title="Settings">${icon('gear')}</a>` : ''}`;
  return `<div class="stage${close ? ' close' : ''}${short ? ' hero-short' : ''}">
    <section class="stone-side">
      <header class="stage-top">${top}</header>
      <div class="stage-body">${close ? '<i class="orn" aria-hidden="true"><b></b></i>' : ''}${la ? `<p class="la" lang="la">${la}</p>` : ''}<h1>${en}</h1>${lead ? `<p class="lead">${lead}</p>` : ''}${body}</div>
    </section>
    <section class="stage-scene vista">
      ${/* 7 Dec: the same white stone plate and engraved scene as the screens inside the wallet, framed taller */ ''}
      ${close ? '' : `<header class="stage-top stage-top-lead">${top}</header>`}
      ${scena(art, true, close)}
      ${foot ? `<div class="stage-foot">${foot}</div>` : ''}${meta ? `<div class="stage-meta">${meta}</div>` : ''}
    </section>
  </div>`;
}

const live = new Set();
let t = 0;

// Starts the moving parts inside root: the banknote. Returns a function that stops them.
export function animate(root) {
  const made = [];
  for (const n of root.querySelectorAll('.bank')) made.push(note(n));
  return () => made.forEach(m => m.stop());
}

// The banknote: a slowly turning rosette behind the balance, and a foil strip and sheen that follow the pointer.
function note(el) {
  const c = el.querySelector('canvas.rosette'), x = c?.getContext('2d');
  let w = 0, h = 0;
  const fit = () => { if (!c) return; const b = c.getBoundingClientRect(), r = Math.min(2, devicePixelRatio || 1); w = b.width; h = b.height; c.width = w * r; c.height = h * r; x.setTransform(r, 0, 0, r, 0, 0); draw(t); };
  const tone = () => getComputedStyle(el).getPropertyValue('--rosette').trim() || 'rgba(134,118,194,.12)';
  function draw(time) {
    if (!x || !w) return;
    x.clearRect(0, 0, w, h);
    const cx = w * 0.5, cy = h * 0.5, R = Math.min(w, h) * 0.4;
    x.lineWidth = 0.6; x.strokeStyle = tone();
    for (let k = 0; k < 34; k++) {
      x.beginPath();
      for (let s = 0; s <= 240; s++) {
        const a = (s / 240) * Math.PI * 2, r = (R + R * 0.22 * Math.sin(18 * a + k * 0.14 + time * 0.05) + R * 0.08 * Math.sin(3 * a - k * 0.05)) * (0.6 + (k / 34) * 0.44);
        const px = cx + Math.cos(a) * r * 1.25, py = cy + Math.sin(a) * r;
        s ? x.lineTo(px, py) : x.moveTo(px, py);
      }
      x.stroke();
    }
  }
  const sizes = new ResizeObserver(fit); if (c) sizes.observe(c);
  // The foil's sheen (--fx) is set on the foil itself, the only thing that uses it, so each tick restyles one strip and
  // not the whole note; and nothing ticks while the note is scrolled out of view.
  const foil = el.querySelector('.foil') ?? el;
  const me = { on: true, draw: time => { draw(time); if (!hover) foil.style.setProperty('--fx', `${50 + Math.sin(time * 0.25) * 50}%`); } };
  const seen = new IntersectionObserver(([e]) => { me.on = e.isIntersecting; }); seen.observe(el);
  let hover = false;
  const holder = el.parentElement;
  const move = e => {
    if (still.matches) return;
    hover = true;
    const b = el.getBoundingClientRect(), px = (e.clientX - b.left) / b.width, py = (e.clientY - b.top) / b.height;
    el.style.setProperty('--ry', `${(px - 0.5) * 5}deg`); el.style.setProperty('--rx', `${(0.5 - py) * 4}deg`);
    holder.style.setProperty('--tx', (px - 0.5).toFixed(3)); holder.style.setProperty('--ty', (py - 0.5).toFixed(3));
    foil.style.setProperty('--fx', `${px * 100}%`); el.style.setProperty('--mx', `${px * 100}%`); el.style.setProperty('--my', `${py * 100}%`);
  };
  const leave = () => { hover = false; holder.style.setProperty('--tx', '0'); holder.style.setProperty('--ty', '0'); el.style.setProperty('--ry', '0deg'); el.style.setProperty('--rx', '0deg'); };
  holder.addEventListener('pointermove', move); holder.addEventListener('pointerleave', leave);
  me.recolour = fit;
  me.stop = () => { sizes.disconnect(); seen.disconnect(); live.delete(me); holder.removeEventListener('pointermove', move); holder.removeEventListener('pointerleave', leave); };
  live.add(me);
  return me;
}

// One clock for everything that moves. Hidden window or reduced motion: no drawing.
setInterval(() => {
  if (document.hidden || still.matches) return;
  t += 0.11;
  for (const m of live) if (m.on) m.draw(t);
}, 110);
addEventListener('theme', () => { for (const m of live) m.recolour?.(); });
document.addEventListener('visibilitychange', () => document.documentElement.classList.toggle('asleep', document.hidden));

// An address's portrait (ui/js/sigil.js): a small stone bust in a niche, drawn from the address alone, so accounts
// and contacts can be told apart at a glance. The same one everywhere the address appears.
export const identicon = (address, size = 40) => sigil(address, size, { cls: 'idc' });
// The light passes over the first picture once. After that its layer stays off, on every screen, until the next visit.
addEventListener('animationend', e => { if (e.animationName === 'scena-lux-o') document.documentElement.classList.add('lit'); });
