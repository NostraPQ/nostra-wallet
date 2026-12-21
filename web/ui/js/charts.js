// Charts drawn as SVG in the brand's colours. Hover to read the numbers.
// Anatomy (same for every chart): value labels sit in their own column on the left, so they never touch the data;
// time labels sit under the baseline; hairline grid on clean round steps; a 2px line or round-topped bars.
// Colours come from CSS classes (.ch-*), so night mode restyles a chart without drawing it again.
import { hideTip, nf, showTip } from './dom.js';

const at = (e, el) => e.clientX - el.getBoundingClientRect().left;
const clock = (t, days) => new Date(t * 1000).toLocaleString('en-GB', days ? { day: 'numeric', month: 'short' } : { hour: '2-digit', minute: '2-digit' });
// Axis time: the date joins the hour when a chart runs over more than one day, so 02:59 can't be read as today's.
const stamp = (t, days, dated) => (dated && !days ? `${clock(t, true)}, ${clock(t)}` : clock(t, days));
const say = v => (Math.abs(v) >= 100 ? nf(v) : nf(v, Math.abs(v) < 1 ? 4 : 2));
const X_BAND = 26, TOP = 10; // room under the baseline for time labels, and over the top line

// An empty chart keeps the height of a drawn one, so cards in a row stay level.
const quiet = (el, text, h) => { el.innerHTML = `<p class="quiet ch-empty" style="min-height:${h}px"><span>${text}</span></p>`; el.onpointermove = el.onpointerleave = null; };

// Round steps (1, 2, 2.5, 5 × 10ⁿ) from zero to just over the highest value, in 2 to 4 steps.
function ticks(max, whole = false) {
  if (!(max > 0)) max = 1;
  const want = max * 1.06;
  let best = null; // the tightest top wins; on a tie, fewer lines
  for (const n of [2, 3, 4]) {
    for (let p = 10 ** Math.floor(Math.log10(want / 4)) / 10; p < want * 10; p *= 10) {
      for (const m of [1, 2, 2.5, 5]) {
        const step = m * p;
        if (whole && step % 1) continue;
        if (step * n >= want && step * (n - 1) < want && (!best || step * n < best.top - 1e-9)) best = { n, step, top: step * n };
      }
    }
  }
  return best ? Array.from({ length: best.n + 1 }, (_, i) => i * best.step) : [0, want / 2, want];
}
// Axis numbers: in full under 10,000, short above (20k, 1.5M); one style per axis.
export const compact = v => (v >= 1e6 ? `${nf(v / 1e6, 1)}M` : v >= 1e4 ? `${nf(v / 1e3, 1)}k` : nf(v, v < 1 && v > 0 ? 4 : v < 10 ? 2 : 0));

let ruler;
const width = (text, font = '12px Geist, system-ui, sans-serif') => { ruler ??= document.createElement('canvas').getContext('2d'); ruler.font = font; return ruler.measureText(text).width; };

// Redraw when the chart's box changes width (window resized, sidebar folded), never on every pixel.
const watch = (el, draw) => {
  el._draw = draw;
  if (el._ro) return;
  el._w = el.clientWidth;
  el._ro = new ResizeObserver(() => { const w = el.clientWidth; if (w && Math.abs(w - el._w) > 4) { el._w = w; el._draw?.(); } });
  el._ro.observe(el);
};

// The frame: left value column, grid lines and the time labels. Returns the plot's geometry.
function frame({ w, h, steps, tick, first, mid, last }) {
  const labels = steps.map(tick), gut = Math.ceil(Math.max(...labels.map(l => width(l)))) + 12;
  const x0 = gut, x1 = w, base = h - X_BAND, top = steps.at(-1), y = v => base - (v / top) * (base - TOP);
  const grid = steps.map((v, i) => `<path class="${i ? 'ch-grid' : 'ch-base'}" d="M${x0} ${y(v).toFixed(1)}H${x1}"/><text class="ch-y" x="${gut - 10}" y="${y(v).toFixed(1)}" text-anchor="end" dominant-baseline="middle">${labels[i]}</text>`).join('');
  const xs = `<text class="ch-x" x="${x0}" y="${h - 6}">${first}</text>${mid ? `<text class="ch-x" x="${(x0 + x1) / 2}" y="${h - 6}" text-anchor="middle">${mid}</text>` : ''}<text class="ch-x" x="${x1}" y="${h - 6}" text-anchor="end">${last}</text>`;
  return { x0, x1, base, y, svg: grid + xs };
}

// points: [{ t, v }] oldest first
export function line(el, points, opts = {}) {
  if (!el) return;
  const { h = 190, unit = '', fill = true, bare = false, least = 0, empty = 'There isn’t enough data yet.', format = say, tick = compact, label = 'Chart' } = opts;
  watch(el, () => line(el, points, opts));
  if (points.length < 2) return quiet(el, empty, h);
  const w = Math.max(240, el.clientWidth);
  const t0 = points[0].t, t1 = points.at(-1).t, span = Math.max(1, t1 - t0), days = span > 129600;
  const max = points.reduce((most, p) => (p.v > most ? p.v : most), least);
  const now = Date.now() / 1000 - t1 < 900, dated = new Date(t0 * 1000).toDateString() !== new Date(t1 * 1000).toDateString();
  hideTip();
  const f = bare ? { x0: 0, x1: w, base: h - 2, y: v => h - 2 - (v / (max * 1.1 || 1)) * (h - 8), svg: '' }
    : frame({ w, h, steps: ticks(max), tick, first: stamp(t0, days, dated), mid: w > 480 ? stamp(t0 + span / 2, days, dated) : '', last: now ? 'Now' : stamp(t1, days, dated) });
  const pw = f.x1 - f.x0, x = p => f.x0 + ((p.t - t0) / span) * pw;
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(p).toFixed(1)} ${f.y(p.v).toFixed(1)}`).join('');
  const end = points.at(-1);
  el.innerHTML = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}: ${format(end.v)} ${unit} now">${f.svg}
${fill ? `<path class="ch-area" d="${path}L${x(end).toFixed(1)} ${f.base}L${f.x0} ${f.base}Z"/>` : ''}<path class="ch-line" d="${path}"/>
<circle class="ch-dot" cx="${x(end).toFixed(1)}" cy="${f.y(end.v).toFixed(1)}" r="4"/>
<g class="ch-hover" opacity="0"><path class="ch-cross" d="M0 ${TOP}V${f.base}"/><circle class="ch-dot" r="4.5"/></g></svg>`;
  const mark = el.querySelector('.ch-hover');
  el.onpointermove = e => {
    const want = t0 + ((at(e, el) - f.x0) / pw) * span;
    let best = points[0]; for (const p of points) if (Math.abs(p.t - want) < Math.abs(best.t - want)) best = p;
    mark.setAttribute('opacity', 1); mark.setAttribute('transform', `translate(${x(best).toFixed(1)} 0)`); mark.lastChild.setAttribute('cy', f.y(best.v).toFixed(1));
    showTip(e, `${format(best.v)} ${unit}\n${clock(best.t, true)}, ${clock(best.t)}`);
  };
  el.onpointerleave = () => { mark.setAttribute('opacity', 0); hideTip(); };
}

// groups: [{ label, values: [a, b] }], with one colour for each value. Counts, so the steps are whole numbers.
const cap = (x, y, bw, base) => { const r = Math.min(4, bw / 2, base - y); return `M${x.toFixed(1)} ${base}V${(y + r).toFixed(1)}Q${x.toFixed(1)} ${y.toFixed(1)} ${(x + r).toFixed(1)} ${y.toFixed(1)}H${(x + bw - r).toFixed(1)}Q${(x + bw).toFixed(1)} ${y.toFixed(1)} ${(x + bw).toFixed(1)} ${(y + r).toFixed(1)}V${base}Z`; };
export function bars(el, groups, opts = {}) {
  if (!el) return;
  const { h = 190, colours = ['--c2', '--c3'], names = [], unit = '', empty = 'Nothing yet.', tick = compact, whole = true, label = 'Chart', last = '' } = opts;
  watch(el, () => bars(el, groups, opts));
  const max = groups.reduce((most, g) => g.values.reduce((m, v) => (v > m ? v : m), most), 0);
  if (!(max > 0)) return quiet(el, empty, h);
  hideTip();
  const w = Math.max(240, el.clientWidth), n = groups[0].values.length;
  const f = frame({ w, h, steps: ticks(max, whole), tick, first: groups[0].label, mid: w > 420 && groups.length > 4 ? groups[Math.floor(groups.length / 2)].label : '', last: last || groups.at(-1).label });
  const slot = (f.x1 - f.x0) / groups.length, air = Math.max(1, Math.min(slot * 0.3, 14)), gap = n > 1 ? 2 : 0;
  const bw = Math.max(1, Math.min(24, (slot - air - gap * (n - 1)) / n)), used = bw * n + gap * (n - 1);
  const body = groups.map((g, i) => g.values.map((v, j) => {
    if (!v) return '';
    const x = f.x0 + i * slot + (slot - used) / 2 + j * (bw + gap);
    return `<path d="${cap(x, f.y(v), bw, f.base)}" style="fill:var(${colours[j]})"/>`;
  }).join('')).join('');
  el.innerHTML = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}"><rect class="ch-band" x="0" y="${TOP}" width="${slot.toFixed(1)}" height="${f.base - TOP}" opacity="0"/>${f.svg}${body}</svg>`;
  const band = el.querySelector('.ch-band');
  el.onpointermove = e => {
    const i = Math.floor((at(e, el) - f.x0) / slot);
    if (i < 0 || i >= groups.length) { band.setAttribute('opacity', 0); hideTip(); return; }
    band.setAttribute('x', (f.x0 + i * slot).toFixed(1)); band.setAttribute('opacity', 1);
    showTip(e, `${groups[i].label}\n${groups[i].values.map((v, j) => `${names[j] ? `${names[j]}: ` : ''}${say(v)} ${unit}`.trim()).join('\n')}`);
  };
  el.onpointerleave = () => { band.setAttribute('opacity', 0); hideTip(); };
}
