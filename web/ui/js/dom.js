// Small things every screen uses. Anything that comes from outside goes through esc().
export const $ = (s, from = document) => from.querySelector(s);
export const $$ = (s, from = document) => [...from.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const nf = (n, digits = 0) => Number(n).toLocaleString('en-US', { maximumFractionDigits: digits });

export function since(t) {
  const s = Math.max(0, Date.now() / 1000 - t);
  return s < 60 ? `${Math.floor(s)} s ago` : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 172800 ? `${Math.floor(s / 3600)} h ago` : `${Math.floor(s / 86400)} days ago`;
}
export const when = t => `<time data-t="${Number(t)}">${since(t)}</time>`;
export const full = t => new Date(t * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
// Rounded first, then split: never "60 s", "1 min 60 s" or "1 h 60 min".
export const secs = v => {
  if (v == null || !Number.isFinite(v)) return '—';
  const s = Math.round(v), m = Math.round(v / 60);
  return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min ${s % 60} s` : m < 2880 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.round(v / 86400)} days`;
};
export const speed = h => (h >= 1e6 ? `${nf(h / 1e6, 2)} M` : h >= 1e4 ? `${nf(h / 1e3, 1)} k` : nf(h, h < 10 ? 1 : 0));
export const kb = b => (b >= 1000 ? `${nf(b / 1000, 1)} KB` : `${nf(b)} bytes`);

setInterval(() => $$('time[data-t]').forEach(t => { const v = since(Number(t.dataset.t)); if (t.textContent !== v) t.textContent = v; }), 1000);

// The shared kit's copy plate: a copy sign that turns into a green ✓, with "Copied" said just above it.
export const CP_ICONS = '<svg class="i" viewBox="0 0 20 20" aria-hidden="true"><path d="M7 7h10v10H7zM13 7V3H3v10h4"/></svg><svg class="ok" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5l4 4 8-9"/></svg>';
export const copyBtn = (value, label = 'Copy') => `<button class="cp" type="button" data-copy="${esc(value)}" aria-label="${esc(label)}" title="${esc(label)}">${CP_ICONS}</button>`;

// Toasts: short results in the corner. kind is '', 'good' or 'bad'.
export function toast(text, kind = '') {
  const box = $('#toasts'); if (!box) return;
  const t = document.createElement('div'); t.className = `toast ${kind}`; t.textContent = text; box.append(t);
  while (box.children.length > 3) box.firstElementChild.remove();
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 250); }, kind === 'bad' ? 6000 : 4200);
}

// A modal dialog. Returns { el, body, foot, close, set }. Escape or the x closes it unless it's busy.
export function modal({ title, body = '', foot = '', onClose = () => {}, wide = false }) {
  const d = document.createElement('dialog'); d.className = 'modal';
  if (wide) d.style.width = 'min(720px,calc(100vw - 32px))';
  d.innerHTML = `<div class="modal-h"><h3>${esc(title)}</h3><button class="ib" type="button" data-x aria-label="Close">${icon('x')}</button></div><div class="modal-b">${body}</div><div class="modal-f">${foot}</div>`;
  document.body.append(d);
  const api = {
    el: d, busy: false,
    body: d.querySelector('.modal-b'), foot: d.querySelector('.modal-f'),
    set(b, f) { if (b != null) api.body.innerHTML = b; if (f != null) api.foot.innerHTML = f; },
    title(t) { d.querySelector('.modal-h h3').textContent = t; },
    close() { if (d.open) d.close(); },
  };
  d.addEventListener('cancel', e => { if (api.busy) e.preventDefault(); });
  d.addEventListener('close', () => {
    d.remove(); onClose();
    // The button that opened it may be gone (its list was redrawn): then the page itself takes the focus.
    setTimeout(() => {
      if (document.querySelector('dialog[open]') || (document.activeElement && document.activeElement !== document.body)) return;
      const v = document.querySelector('#view'); if (v) { v.tabIndex = -1; v.focus({ preventScroll: true }); }
    }, 60);
  });
  d.querySelector('[data-x]').onclick = () => { if (!api.busy) api.close(); };
  d.showModal();
  // Start on the first thing to fill in or decide, not on Close (Enter there would shut the dialog).
  (d.querySelector('[autofocus]') ?? d.querySelector('.modal-b input:not([type=hidden]):not([disabled]), .modal-b textarea, .modal-b select')
    ?? d.querySelector('.modal-f .btn.main:not([disabled])') ?? d.querySelector('.modal-f .btn:not([disabled])'))?.focus({ preventScroll: true });
  return api;
}

// Where people write decimals with a comma, a phone's number keys have a comma and no dot. There a typed comma becomes the dot,
// in plain sight. Pasted text is left as it is, and explained if it can't be read.
const COMMA_KEYS = () => matchMedia('(pointer: coarse)').matches || (1.5).toLocaleString().includes(',');
const fromComma = new WeakMap(); // field → what stood in it when its dot last came from a typed comma
export function commaKey(input) {
  let swapped = false;
  input.addEventListener('beforeinput', e => {
    if (e.inputType !== 'insertText' || e.data !== ',' || input.value.includes('.') || !COMMA_KEYS()) return;
    e.preventDefault(); input.setRangeText('.', input.selectionStart, input.selectionEnd, 'end');
    swapped = true; input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  input.addEventListener('input', e => {
    const typing = swapped || (fromComma.has(input) && /^(?:insertText|insertCompositionText|delete.*)$/.test(e.inputType ?? '') && !e.data?.includes('.')); swapped = false;
    if (typing && input.value.includes('.')) fromComma.set(input, input.value); else fromComma.delete(input);
  }, true);
}
// What was typed: "1,500" on such keys stands as 1.500, and can still mean fifteen hundred. The comma is given back then, so the
// question is asked as on any computer (core/money.js).
export const typedAmount = input => { const v = input.value.trim(); return fromComma.get(input) === input.value && /^[1-9]\d{0,2}\.\d{3}$/.test(v) ? v.replace('.', ',') : v; };

// Copies text. The modern clipboard first; if the browser refuses (older Safari, no permission, not focused),
// the old copy command on a hidden text box. Returns true when the text was copied.
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* try the old way */ }
  const t = document.createElement('textarea');
  t.value = text; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0';
  (document.querySelector('dialog[open]') ?? document.body).append(t);
  t.focus(); t.select(); t.setSelectionRange(0, text.length);
  let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; }
  t.remove(); return ok;
}
// When copying fails: select the visible text so the person can press Cmd+C or Ctrl+C themselves.
function selectFor(b) {
  const el = b.dataset.copyFrom ? document.querySelector(b.dataset.copyFrom) : b.closest('dd,td,li,p,.copyable')?.querySelector('.mono,.addrbig,.addr4,code,ol') ?? b.parentElement;
  if (!el) return;
  const r = document.createRange(); r.selectNodeContents(el); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
}
let clearer = 0, due = false;
// Browsers may refuse to empty the clipboard while the tab isn't in front: then it is tried again when it is.
const clearNow = () => { due = true; Promise.resolve().then(() => navigator.clipboard.writeText(' ')).then(() => { due = false; }, () => {}); };
export const clearClipboard = seconds => { clearTimeout(clearer); clearer = setTimeout(clearNow, seconds * 1000); };
for (const [on, e] of [[globalThis, 'focus'], [globalThis.document, 'visibilitychange']]) on?.addEventListener?.(e, () => { if (due && !document.hidden) clearNow(); });
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-copy]'); if (!b) return;
  if (!(await copyText(b.dataset.copy))) { selectFor(b); toast('Copying was blocked. The text is selected: press Cmd+C (Mac) or Ctrl+C to copy it.'); return; }
  const secs = Number(b.dataset.copyClear || 0);
  toast(secs ? `Copied. This page empties the clipboard in ${secs} seconds if your browser lets it.` : 'Copied.', 'good');
  // Secrets: try to empty the clipboard after a while (the browser may refuse if the tab isn't in front).
  if (secs) clearClipboard(secs);
  if (b.classList.contains('cp')) { // the kit's copy plate shows its own ✓ and a small "Copied" above it
    const r = b.getBoundingClientRect(), t = document.createElement('span'); t.className = 'cp-said'; t.textContent = 'Copied';
    t.style.left = `${r.left + r.width / 2}px`; t.style.top = `${r.top - 8}px`; document.body.append(t); setTimeout(() => t.remove(), 1500);
    b.classList.add('done'); clearTimeout(b.later); b.later = setTimeout(() => b.classList.remove('done'), 1600); return;
  }
  // The button's own icon turns into a tick for a moment, so the copy is seen where it was pressed.
  const own = () => [...b.querySelectorAll('svg')].find(v => !v.classList.contains('ln'));
  const was = own(); if (!was || b.classList.contains('copied')) return;
  const old = was.outerHTML; was.outerHTML = icon('check'); b.classList.add('copied');
  // The words say so too: a tile's subtitle, or the button's own label, reads "Copied" for a moment.
  const label = b.querySelector(':scope>span') ?? [...b.childNodes].find(n => n.nodeType === 3 && n.data.trim());
  const text = label?.textContent; if (label) label.textContent = label.nodeType === 3 ? ' Copied' : 'Copied';
  setTimeout(() => { b.classList.remove('copied'); if (!b.isConnected) return; const now = own(); if (now) now.outerHTML = old; if (label) label.textContent = text; }, 1500);
});

const tip = () => $('#tip');
export function showTip(e, text) {
  const t = tip(); t.textContent = text; t.style.opacity = 1;
  t.style.left = `${Math.max(8, Math.min(innerWidth - t.offsetWidth - 8, e.clientX + 14))}px`;
  t.style.top = `${Math.max(8, e.clientY - t.offsetHeight - 12)}px`;
}
export const hideTip = () => { tip().style.opacity = 0; };

// Pixel icons, drawn like the explorer's: one string a row, # is ink.
const PIX = {
  qr: '###.###|#.#.#.#|###.###|.......|###.#.#|#.#..#.|###.#.#',
  minus: '.......|.......|.......|#######|.......|.......|.......',
  stop: '######|######|######|######|######|######',
  play: '#.....|###...|#####.|######|#####.|###...|#.....',
  doc: '######..|#....##.|#.....##|#.###..#|#......#|#.####.#|#......#|########',
  more: '.......|.......|.......|##.##.##|.......|.......|.......',
  copy: '..######|..#....#|###....#|#.#....#|#.######|#....#..|######..',
  home: '####.####|####.####|####.####|####.####|.........|####.####|####.####|####.####|####.####',
  send: '.......#...|.......##..|##########.|.......##..|.......#...|...........|...........',
  recv: '...#.......|..##.......|.##########|..##.......|...#.......|...........|...........',
  hist: '...#####...|..#.....#..|.#...#...#.|#....#....#|#....#....#|#....###..#|#.........#|#.........#|.#.......#.|..#.....#..|...#####...',
  shield: '###########|#.........#|#.......#.#|#......##.#|#.##..##..#|#..####...#|#...##....#|.#.......#.|..##...##..|....###....',
  pick: '..######...|.########..|......####.|.....######|....###.###|...###..###|..###....##|.###.....##|###.......#|##.........',
  chart: '.........##|.........##|.....##..##|.....##..##|.....##..##|.##..##..##|.##..##..##|.##..##..##',
  gear: '....###....|.#.#####.#.|..#######..|.###...###.|####...####|####...####|.###...###.|..#######..|.#.#####.#.|....###....',
  in: '#.........|.#........|..#.....#.|...#....#.|....#...#.|.....#..#.|......#.#.|.......##.|..#######.',
  out: '.#######..|.##.......|.#.#......|.#..#.....|.#...#....|.#....#...|.#.....#..|........#.|.........#',
  lock: '...###...|..#...#..|..#...#..|..#...#..|#########|#########|####.####|####.####|#########|#########',
  sun: '....#....|.#.....#.|...###...|..#####..|#.#####.#|..#####..|...###...|.#.....#.|....#....',
  // a crescent, thick at the back and thin at the tips: an open ring read as a capital C at this size
  moon: '....#......|..##.......|.##........|.##........|###........|###........|####.......|.####......|.#####.....|..#######..|....###....',
  x: '#.......#|.#.....#.|..#...#..|...#.#...|....#....|...#.#...|..#...#..|.#.....#.|#.......#',
  back: '...#.....|..#......|.#.......|#########|.#.......|..#......|...#.....',
  ext: '..#####|.....##|....#.#|...#..#|..#....|.#.....|#......',
  block: '#########|#.......#|#.#####.#|#.#...#.#|#.#...#.#|#.#####.#|#.......#|#########',
  bolt: '.....##.|....##..|...##...|..######|....##..|...##...|..##....|.##.....',
  peers: '.##...##.|####.####|.##...##.|.........|##.....##|###...###|.#######.',
  clock: '..#####..|.#.....#.|#...#...#|#...#...#|#...###.#|#.......#|.#.....#.|..#####..',
  key: '.###.....|#...#....|#...######|#...#.#.#|.###..#.#',
  down: '#.....#|.#...#.|..#.#..|...#...',
  check: '........#|.......#.|#.....#..|.#...#...|..#.#....|...#.....',
  plus: '...#...|...#...|...#...|#######|...#...|...#...|...#...',
  edit: '......##|.....###|....###.|...###..|..###...|.###....|###.....|##......',
  book: '########.|#..#....#|#..#.##.#|#..#....#|#..#.##.#|#..#....#|########.',
  search: '.####....|#....#...|#....#...|#....#...|.####....|.....##..|......##.|.......##',
  save: '....#....|....#....|....#....|..#####..|...###...|....#....|.........|#########',
  eye: '...#####...|.##.....##.|#....#....#|#...###...#|#....#....#|.##.....##.|...#####...',
};
export function icon(k) {
  const rows = PIX[k].split('|'), w = rows[0].length;
  const d = rows.map((r, y) => [...r.matchAll(/#+/g)].map(m => `M${m.index} ${y}h${m[0].length}v1h-${m[0].length}z`).join('')).join('');
  return `<svg viewBox="0 0 ${w} ${rows.length}" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="${d}"/></svg>`;
}

// Runs a form's work once, with the button showing it's busy, and puts any problem under the form.
export function onSubmit(form, busy, work) {
  form.onsubmit = async e => {
    e.preventDefault();
    const b = form.querySelector('button.main, button[type=submit]'), say = form.querySelector('.say'), was = b?.innerHTML;
    if (b) { b.disabled = true; b.innerHTML = `<span class="spin"></span> ${esc(busy)}`; }
    if (say) { say.textContent = ''; say.className = 'say'; }
    try { await work(); } catch (error) { if (say && say.isConnected) { say.textContent = error.message; say.className = 'say bad'; } }
    if (b && b.isConnected) { b.disabled = false; b.innerHTML = was; }
  };
}

export function download(name, text, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type })), a = document.createElement('a');
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// Every password field gets a show/hide eye inside its right edge. It stays a password field for autofill and is
// hidden again whenever its form is sent.
export function eyes(root) {
  for (const input of root.querySelectorAll('input[type="password"]:not([data-eye])')) {
    input.dataset.eye = '1';
    const wrap = document.createElement('span'); wrap.className = 'pwf';
    input.replaceWith(wrap); wrap.append(input);
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'eye'; b.setAttribute('aria-label', 'Show password'); b.setAttribute('aria-pressed', 'false'); b.innerHTML = icon('eye');
    b.onclick = () => { const show = input.type === 'password'; input.type = show ? 'text' : 'password'; b.setAttribute('aria-pressed', String(show)); b.setAttribute('aria-label', show ? 'Hide password' : 'Show password'); input.focus(); };
    input.form?.addEventListener('submit', () => { input.type = 'password'; b.setAttribute('aria-pressed', 'false'); b.setAttribute('aria-label', 'Show password'); });
    wrap.append(b);
  }
}

// A Nostra drop-down list in place of the device's own picker: an ink-framed list under its button that opens with a
// short fade, moves with the arrow keys, picks with Enter or a tap and closes on Esc, Tab or a tap outside.
// items: [{ value, html, label?, quiet? }]. onPick(value) runs after the list closes. Returns a close function.
let openList = null;
export function popList(anchor, { items, value = null, onPick, label = '', cls = '' }) {
  openList?.();
  const ul = document.createElement('ul'), uid = `dd${Math.random().toString(36).slice(2, 8)}`;
  ul.className = `dd-l${cls ? ` ${cls}` : ''}`; ul.id = uid; ul.setAttribute('role', 'listbox'); ul.tabIndex = -1;
  if (label) ul.setAttribute('aria-label', label);
  ul.innerHTML = items.map((x, i) => `<li role="option" id="${uid}-${i}" class="dd-o${x.quiet ? ' quiet' : ''}" aria-selected="${String(x.value) === String(value)}"><span class="dd-t">${x.html}</span>${String(x.value) === String(value) ? icon('check') : ''}</li>`).join('');
  const opts = [...ul.children];
  let at = Math.max(0, items.findIndex(x => String(x.value) === String(value)));
  const mark = i => { at = (i + opts.length) % opts.length; opts.forEach((o, n) => o.classList.toggle('on', n === at)); ul.setAttribute('aria-activedescendant', opts[at].id); opts[at].scrollIntoView({ block: 'nearest' }); };
  const place = () => {
    const r = anchor.getBoundingClientRect(), h = Math.min(ul.scrollHeight, 320), below = innerHeight - r.bottom - 8;
    ul.style.minWidth = `${Math.round(r.width)}px`; ul.style.maxWidth = `${Math.max(Math.round(r.width), Math.min(360, innerWidth - 16))}px`;
    const w = ul.offsetWidth, left = Math.min(Math.max(8, r.left), innerWidth - w - 8);
    ul.style.left = `${Math.round(left)}px`;
    const up = below < h && r.top - 8 > below;
    ul.style.top = up ? `${Math.round(r.top - 6 - h)}px` : `${Math.round(r.bottom + 6)}px`;
    ul.classList.toggle('up', up);
  };
  const close = (back = true) => {
    if (openList !== close) return;
    openList = null; ul.remove(); anchor.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', outside, true); removeEventListener('resize', away); removeEventListener('scroll', away, true);
    if (back) anchor.focus({ preventScroll: true });
  };
  const pick = i => { const x = items[i]; close(); if (x) onPick?.(x.value); };
  const outside = e => { if (!ul.contains(e.target) && !anchor.contains(e.target)) close(false); };
  const away = e => { if (e?.type === 'scroll' && ul.contains(e.target)) return; close(false); };
  ul.addEventListener('click', e => { const o = e.target.closest('.dd-o'); if (o) pick(opts.indexOf(o)); });
  ul.addEventListener('pointermove', e => { const o = e.target.closest('.dd-o'); if (o && opts.indexOf(o) !== at) mark(opts.indexOf(o)); });
  ul.addEventListener('keydown', e => {
    const k = e.key;
    if (k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); mark(at + (k === 'ArrowDown' ? 1 : -1)); }
    else if (k === 'Home' || k === 'End') { e.preventDefault(); mark(k === 'Home' ? 0 : opts.length - 1); }
    else if (k === 'Enter' || k === ' ') { e.preventDefault(); pick(at); }
    else if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (k === 'Tab') close(false);
    else if (k.length === 1) { const i = items.findIndex((x, n) => n > at && (x.label ?? '').toLowerCase().startsWith(k.toLowerCase())); const j = i < 0 ? items.findIndex(x => (x.label ?? '').toLowerCase().startsWith(k.toLowerCase())) : i; if (j >= 0) mark(j); }
  });
  document.body.append(ul); place(); mark(at);
  anchor.setAttribute('aria-expanded', 'true'); anchor.setAttribute('aria-controls', uid);
  ul.focus({ preventScroll: true });
  // listen after this tap has finished, so the tap that opened the list doesn't close it again
  setTimeout(() => { if (openList !== close) return; document.addEventListener('pointerdown', outside, true); addEventListener('resize', away); addEventListener('scroll', away, true); });
  openList = close;
  return close;
}

// Every <select> becomes the drop-down above: a framed button showing the choice, with a hidden field that keeps the
// select's id, name and value, so the screens' own code (.value, change events, form fields) works unchanged.
export function dropdowns(root) {
  for (const sel of root.querySelectorAll('select')) {
    const items = [...sel.options].filter(o => !o.disabled).map(o => ({ value: o.value, label: o.textContent, html: esc(o.textContent) }));
    const box = document.createElement('span'); box.className = 'dd';
    const keep = document.createElement('input'); keep.type = 'hidden'; keep.value = sel.value;
    if (sel.id) keep.id = sel.id; if (sel.name) keep.name = sel.name;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'dd-b';
    b.setAttribute('role', 'combobox'); b.setAttribute('aria-haspopup', 'listbox'); b.setAttribute('aria-expanded', 'false');
    // its name: the select's own label, either one pointing at it or one wrapped around it (the label's own words only)
    const forLabel = sel.id ? root.querySelector?.(`label[for="${sel.id}"]`) : null, wrap = sel.closest('label');
    const name = sel.getAttribute('aria-label') || forLabel?.textContent.trim() || (wrap ? [...wrap.childNodes].filter(n => n !== sel && !n.contains?.(sel)).map(n => n.textContent).join(' ').replace(/\s+/g, ' ').trim() : '');
    if (name) b.setAttribute('aria-label', name.replace(/:$/, ''));
    if (forLabel) { b.id = `${sel.id}-dd`; forLabel.htmlFor = b.id; }
    const show = () => { const x = items.find(i => i.value === keep.value); b.innerHTML = `<span class="dd-v">${x ? x.html : ''}</span>${icon('down')}`; };
    show();
    const open = () => popList(b, { items, value: keep.value, label: name, onPick: v => { if (v === keep.value) return; keep.value = v; show(); keep.dispatchEvent(new Event('input', { bubbles: true })); keep.dispatchEvent(new Event('change', { bubbles: true })); } });
    b.onclick = open;
    b.onkeydown = e => { if (['ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); open(); } };
    box.append(keep, b);
    sel.replaceWith(box);
  }
}
