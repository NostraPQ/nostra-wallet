// The loader, the same as nostra.sh's: the N fills from its foot, then glides into this app's own header logo while the violet lifts off like a tide.
// The wallet's version draws engraved rays and a line-engraved edge instead of the homepage's pixel waves.
// Shown each time the wallet opens: the script in <head> (boot-theme.js) adds html.n-loading on every load except going back. Everything that moves is a plain transform.
// It waits for the app to say its first view is up (data-ready, a class on <html>), and never longer than 8 s.
(() => {
  const root = document.documentElement, box = document.querySelector(".n-load");
  if (!box) return;
  if (!root.classList.contains("n-loading")) return box.remove();
  const cfg = box.dataset, FORM = 320, ALL = 960, MAX = 8000, IOS = "cubic-bezier(.32,.72,0,1)", t0 = performance.now(); // the curve of an iPhone sheet
  let done = false;
  const end = () => { if (done) return; done = true; root.classList.remove("n-loading"); box.remove(); };
  // The hand-off at the end of the glide: the N lying on the logo fades out over a few frames (opacity only, on the
  // compositor) while the logo is already shown under it, so nothing blinks between the loader and the screen.
  const passToPage = () => {
    if (done) return; done = true; box.style.display = "block"; root.classList.remove("n-loading");
    const a = box.animate({ opacity: [1, 0] }, { duration: 160, easing: "ease-out", fill: "forwards" });
    a.onfinish = () => box.remove(); setTimeout(() => box.remove(), 600);
  };
  setTimeout(end, MAX + 600);
  const fade = (ms) => { box.animate({ opacity: [1, 0] }, { duration: ms, fill: "forwards" }).onfinish = end; };
  // The logo the N lands on: the first one that is on screen (phones and wide screens can show different ones)
  const mark = () => [...document.querySelectorAll(cfg.logo)].find((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight; });
  // ...and it has stopped moving: no screen is still sliding in around it, so the N lands where the logo will stay
  const still = (e) => { for (; e; e = e.parentElement) if (e.getAnimations().some((a) => a.playState == "running" && a.effect?.getComputedTiming().endTime != Infinity)) return false; return true; };
  // The app is ready, its fonts are in (or late), the first view is there and the logo is still
  const ready = () => (!cfg.ready || root.classList.contains(cfg.ready)) && (document.fonts?.status !== "loading" || performance.now() - t0 > 700) && document.querySelector(cfg.first) && still(mark());
  const when = (go) => { const wait = () => (ready() ? go() : performance.now() - t0 > MAX ? fade(200) : requestAnimationFrame(wait)); wait(); };

  const $ = (s) => box.querySelector(s), w = innerWidth, h = innerHeight, D = 4, EDGE = 18 * D, go = h * 1.35;
  const size = Math.round((Math.min(w, h) * (w < h ? 0.42 : 0.3)) / 7) * 7, x = Math.round((w - size) / 2), y = Math.round(h * 0.46 - size / 2);
  for (const n of box.querySelectorAll(".n")) Object.assign(n.style, { left: x + "px", top: y + "px", width: size + "px", height: size + "px" });

  if (matchMedia("(prefers-reduced-motion:reduce)").matches) return when(() => fade(200));

  // The wallet has no pixel waves: engraved rays spread from the N in fine lines, drawn once at screen sharpness, then drift up with the violet
  const r = devicePixelRatio || 1, crisp = (c, cw, ch) => { c.width = Math.round(cw * r); c.height = Math.round(ch * r); c.style.width = cw + "px"; c.style.height = ch + "px"; const p = c.getContext("2d"); p.scale(r, r); return p; };
  const cx = w / 2, cy = y + size / 2, r0 = size * 0.66, far = Math.hypot(w, h + 48) + 48, RAYS = 120;
  const p = crisp($(".tide"), w, h + 48), glow = p.createRadialGradient(cx, cy, r0, cx, cy, r0 * 2.1);
  glow.addColorStop(0, "#6E60AA00"); glow.addColorStop(1, "#6E60AA"); // they rise out of the violet a little way from the N
  p.fillStyle = glow; p.beginPath();
  for (let i = 0; i < RAYS; i++) {
    const a = (i / RAYS) * Math.PI * 2, d = ((i % 3 ? 0.14 : 0.3) * Math.PI) / RAYS; // a broad ray, then two fine ones, as a burin cuts them
    p.moveTo(cx + Math.cos(a - d) * r0, cy + Math.sin(a - d) * r0); p.lineTo(cx + Math.cos(a - d) * far, cy + Math.sin(a - d) * far);
    p.lineTo(cx + Math.cos(a + d) * far, cy + Math.sin(a + d) * far); p.lineTo(cx + Math.cos(a + d) * r0, cy + Math.sin(a + d) * r0); p.closePath();
  }
  p.fill();
  // The violet's foot fades in engraved lines, each thinner and further apart than the one above
  const e = crisp($(".edge"), w, EDGE); e.fillStyle = "#54468C";
  for (let k = 0, at = 0; k < 9; k++) { const t = 4.2 * (1 - k / 9) ** 1.6 + 0.5; e.fillRect(0, at, w, t); at += t + 2 + k * 1.4; }

  // A window that slides while what's inside stays put: both halves share one curve, so they never drift apart
  const move = (e, a, b, o) => e.animate({ transform: [a, b] }, { fill: "both", ...o });
  const slide = (sel, from, to, o) => { move($(sel), `translateY(${from}px)`, `translateY(${to}px)`, o); return move($(sel + ">.in"), `translateY(${-from}px)`, `translateY(${-to}px)`, o); };
  move($(".tide"), "none", `translateY(${-10 * D}px)`, { duration: ALL, easing: "ease-out" });
  const formed = slide(".up .n", size, 0, { duration: FORM, easing: "cubic-bezier(.3,.6,.2,1)" });

  formed.ready.then(() => {
    const began = performance.now();
    const glide = () => {
      const logo = mark(), first = document.querySelector(cfg.first);
      if (!logo) return fade(200);
      const r = logo.getBoundingClientRect(), o = { duration: Math.max(450, ALL - (performance.now() - began)), easing: IOS };
      setTimeout(passToPage, o.duration + 150);
      const to = `translate(${r.left - x}px,${r.top - y}px) scale(${r.width / size})`;
      const look = getComputedStyle(logo);
      $(".low").style.color = look.color; // the N below the tide wears the logo's own ink and weight, by day or night
      for (const n of box.querySelectorAll(".n")) { Object.assign(n.lastChild.style, { stroke: look.stroke == "none" ? "none" : "currentColor", strokeWidth: look.strokeWidth }); move(n, "none", to, o); }
      slide(".up", 0, -go, o); slide(".low", 0, -go, o);
      logo.animate({ opacity: [0, 1] }, { delay: o.duration - 160, duration: 160, fill: "forwards" });
      move(first, "translateY(72px)", "none", { ...o, fill: "none" }).onfinish = passToPage;
    };
    setTimeout(() => when(glide), FORM);
  });
})();
