// Draws each .btn's (and status .tag's, and every small cut-corner frame's: badges, word plates, chips) edge and engraved line as a 1px SVG stroke on whole device pixels, so the cut corners stay as crisp as the
// straight runs at any zoom. Without this script, buttons.css draws the same shape with clip-paths.
(() => {
  const NS = "http://www.w3.org/2000/svg", R = Math.SQRT2 - 1; // insetting by d moves each corner point R*d further along its edge
  // an octagon whose stroke centre sits d px inside the button's edge
  const oct = (w, h, c, d) => {
    const k = c + R * d, a = d, b = w - d, t = d, u = h - d;
    return [[k, t], [w - k, t], [b, k], [b, h - k], [w - k, u], [k, u], [a, h - k], [a, k]].map((p) => p.join(",")).join(" ");
  };
  // Every pass reads all the sizes first and only then writes the drawings, so the page is laid out once per pass
  // instead of once per button (a History list has hundreds of tags), and a drawing that is already right is left alone.
  function drawAll(list) {
    const px = devicePixelRatio || 1, snap = (v) => Math.round(v * px) / px; // the drawing is moved onto the device pixel grid
    const jobs = [];
    for (const b of list) {
      if (!b.isConnected) continue;
      const r = b.getBoundingClientRect();
      if (!r.width) continue;
      // Inside a sheet that is still scaling in, the box on screen is smaller than the button will be. Draw it at its
      // real size then (the drawing scales along with the sheet), and once more when the motion ends (below).
      const lw = b.offsetWidth, lh = b.offsetHeight, moving = lw > 0 && (Math.abs(r.width - lw) > 0.75 || Math.abs(r.height - lh) > 0.75);
      jobs.push([b, moving ? { left: 0, top: 0, right: lw, bottom: lh } : r, parseFloat(getComputedStyle(b).getPropertyValue("--c")) || 9]);
    }
    for (const [b, r, c] of jobs) {
      let s = b.firstElementChild;
      if (!s || s.getAttribute("class") !== "ln") {
        s = document.createElementNS(NS, "svg");
        s.setAttribute("class", "ln"); s.setAttribute("aria-hidden", "true"); s.setAttribute("focusable", "false");
        s.innerHTML = '<polygon class="e"/><polygon class="k"/>';
        b.prepend(s); b.classList.add("lined");
      }
      const x = snap(r.left), y = snap(r.top), w = snap(r.right) - x, h = snap(r.bottom) - y;
      const key = `${x - r.left} ${y - r.top} ${w} ${h} ${c}`;
      if (s.__k === key) continue;
      s.__k = key;
      s.style.left = x - r.left + "px"; s.style.top = y - r.top + "px";
      s.setAttribute("width", w); s.setAttribute("height", h); s.setAttribute("viewBox", `0 0 ${w} ${h}`);
      s.children[0].setAttribute("points", oct(w, h, c, 0.5));
      s.children[1].setAttribute("points", oct(w, h, c, 4.5));
    }
  }
  const ro = new ResizeObserver((es) => drawAll(es.map((e) => e.target)));
  const seen = new WeakSet();
  // every element whose cut-corner outline is drawn here (inputs can't hold a drawing: style.css frames them with an SVG border-image)
  const SEL = ".btn,.tag,.dir,.acct .av,.menu .num,kbd,.flowsteps b,.stp,.acct-chip,.search,.words li,.method,.qr,.minepill,.seg button";
  const scan = () => { const list = [...document.querySelectorAll(SEL)]; for (const b of list) if (!seen.has(b)) { seen.add(b); ro.observe(b); } drawAll(list); };
  let queued = 0;
  const all = () => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; scan(); }); };
  scan();
  addEventListener("resize", all);
  addEventListener("load", all);
  if (document.fonts) document.fonts.ready.then(all);
  // A sheet, menu or page that slid or scaled into place: draw again where everything came to rest. A button's own
  // press and hover motion is left out.
  addEventListener("animationend", all, true);
  addEventListener("animationcancel", all, true);
  addEventListener("transitionend", (e) => { if (e.propertyName === "transform" && !(e.target.matches && e.target.matches(SEL))) all(); }, true);
  // buttons added later (the coin's copy button, for one) get drawn too
  const isBtn = (n) => n.nodeType === 1 && n.getAttribute("class") !== "ln" && (n.matches(SEL) || n.querySelector(SEL));
  // ...and a frame whose contents were replaced (the QR code, the miner pill) gets its drawing back
  const lost = (m) => m.target.nodeType === 1 && m.target.matches(SEL) && !m.target.querySelector(":scope>svg.ln");
  new MutationObserver((ms) => { if (ms.some((m) => [...m.addedNodes].some(isBtn) || lost(m))) all(); }).observe(document.body, { childList: true, subtree: true });
})();
