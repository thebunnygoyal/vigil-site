// Motion for the landing page. Only transform, opacity and CSS variables are
// animated; one requestAnimationFrame loop drives everything that moves
// continuously, and it sleeps while nothing is on screen. Under
// prefers-reduced-motion every element is shown in its final state at once.

export const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
export const FINE = matchMedia("(pointer: fine)").matches;

/* ---------- Seeing things enter the viewport ---------- */

const watchers = new Map();
const io = "IntersectionObserver" in window
  ? new IntersectionObserver((entries) => {
      for (const e of entries) {
        const w = watchers.get(e.target);
        if (!w) continue;
        if (e.isIntersecting) {
          w.enter?.(e.target);
          if (w.once) { io.unobserve(e.target); watchers.delete(e.target); }
        } else w.leave?.(e.target);
      }
    }, { rootMargin: "0px 0px -12% 0px", threshold: 0.01 })
  : null;

export function onView(el, enter, { once = true, leave } = {}) {
  if (!el) return;
  if (!io || REDUCED) { enter(el); return; }
  watchers.set(el, { enter, leave, once });
  io.observe(el);
}

// [data-reveal] elements get .in when they first scroll into view.
export function reveal(root = document) {
  root.querySelectorAll("[data-reveal]:not([data-seen])").forEach((el) => {
    el.setAttribute("data-seen", "");
    onView(el, () => el.classList.add("in"));
  });
}

// Wrap each <br>-separated line of a heading so it can rise out of a mask.
export function splitLines(el) {
  if (!el || el.dataset.split) return;
  el.dataset.split = "1";
  el.innerHTML = el.innerHTML.split(/<br\s*\/?>/i).map((l, i) => `<span class="ln" style="--i:${i}"><span>${l.trim()}</span></span>`).join("");
  el.setAttribute("data-reveal", "");
  el.classList.add("rise");
}

/* ---------- Numbers ---------- */

const ease = (t) => 1 - Math.pow(1 - t, 4);
export function countUp(el, to, { dur = 1400, fmt = (n) => Math.round(n).toLocaleString("en-US"), from = 0 } = {}) {
  if (!el) return;
  if (REDUCED || !isFinite(to)) { el.textContent = fmt(to); return; }
  const t0 = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - t0) / dur);
    el.textContent = fmt(from + (to - from) * ease(t));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ---------- One loop for everything continuous ---------- */

const tasks = new Set();
let running = false, last = 0;
function frame(now) {
  const dt = Math.min(3, (now - last) / 16.667 || 1);
  last = now;
  for (const fn of tasks) fn(dt, now);
  if (tasks.size) requestAnimationFrame(frame);
  else running = false;
}
export function loop(fn) {
  if (REDUCED) return () => {};
  tasks.add(fn);
  if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
  return () => tasks.delete(fn);
}

/* ---------- Things that hang: tags swing like they are on a string ----------
   A damped spring on an angle. The pointer passing a tag pushes it in the
   direction it moved; scrolling nudges it; a faint breeze keeps it alive. */

const pends = new Set();
let px = -1e4, py = -1e4, pvx = 0, scrollV = 0, lastScroll = scrollY;

export function hang(el, { k = 0.006, c = 0.045, max = 9, breeze = 1, push = 1 } = {}) {
  if (!el || REDUCED) return null;
  const p = { el, a: 0, v: 0, k, c, max, breeze, push, seed: Math.random() * 1000, dir: Math.random() < 0.5 ? -1 : 1, visible: false, box: null };
  pends.add(p);
  onView(el, () => (p.visible = true), { once: false, leave: () => (p.visible = false) });
  return p;
}
export const kick = (p, v) => p && (p.v += v);
export const unhang = (p) => p && pends.delete(p);

if (!REDUCED) {
  addEventListener("pointermove", (e) => { pvx = e.movementX ?? 0; px = e.clientX; py = e.clientY; }, { passive: true });
  addEventListener("scroll", () => { scrollV += scrollY - lastScroll; lastScroll = scrollY; }, { passive: true });
  loop((dt, now) => {
    for (const p of pends) {
      if (!p.visible || !p.el.isConnected) { if (!p.el.isConnected) pends.delete(p); continue; }
      let f = -p.k * p.a - p.c * p.v;
      f += Math.sin(now * 0.0009 + p.seed) * 0.0035 * p.breeze;
      if (pvx && p.push) {
        const r = p.el.getBoundingClientRect();
        if (px > r.left - 30 && px < r.right + 30 && py > r.top - 20 && py < r.bottom + 20) f += pvx * 0.012 * p.push;
      }
      f += scrollV * 0.0016 * p.dir * p.breeze;
      p.v += f * dt;
      p.a = Math.max(-p.max, Math.min(p.max, p.a + p.v * dt));
      p.el.style.setProperty("--sw", `${p.a.toFixed(3)}deg`);
    }
    pvx *= 0.5;
    scrollV *= 0.6;
  });
}

/* ---------- Tilt toward the pointer ---------- */

export function tilt(el, { max = 8 } = {}) {
  if (!el || REDUCED || !FINE) return;
  let tx = 0, ty = 0, x = 0, y = 0, stop = null;
  const run = () => {
    stop ??= loop((dt) => {
      x += (tx - x) * 0.12 * dt; y += (ty - y) * 0.12 * dt;
      el.style.setProperty("--rx", `${(-y * max).toFixed(2)}deg`);
      el.style.setProperty("--ry", `${(x * max).toFixed(2)}deg`);
      if (!tx && !ty && Math.abs(x) < 0.002 && Math.abs(y) < 0.002) { stop(); stop = null; }
    });
  };
  el.addEventListener("pointermove", (e) => {
    const r = el.getBoundingClientRect();
    tx = (e.clientX - r.left) / r.width - 0.5; ty = (e.clientY - r.top) / r.height - 0.5; run();
  });
  el.addEventListener("pointerleave", () => { tx = 0; ty = 0; run(); });
}

/* ---------- Scroll progress of an element through the viewport (0 → 1) ---------- */

const scrubs = [];
export function scrub(el, fn) {
  if (!el) return;
  if (REDUCED) { fn(1); return; }
  scrubs.push({ el, fn, lastP: -1 });
  queueScrub();
}
let scrubQueued = false;
function queueScrub() {
  if (scrubQueued) return;
  scrubQueued = true;
  requestAnimationFrame(() => {
    scrubQueued = false;
    const vh = innerHeight;
    for (const s of scrubs) {
      const r = s.el.getBoundingClientRect();
      if (r.bottom < -200 || r.top > vh + 200) continue;
      const p = Math.max(0, Math.min(1, (vh - r.top) / (vh + r.height)));
      if (Math.abs(p - s.lastP) > 0.0005) { s.lastP = p; s.fn(p, r); }
    }
  });
}
if (!REDUCED) { addEventListener("scroll", queueScrub, { passive: true }); addEventListener("resize", queueScrub, { passive: true }); }

/* ---------- Typing ---------- */

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function type(el, text, { cps = 28 } = {}) {
  if (REDUCED) { el.textContent = text; return; }
  for (let i = 1; i <= text.length; i++) { el.textContent = text.slice(0, i); await sleep(1000 / cps * (0.6 + Math.random() * 0.8)); }
}

/* ---------- Smooth <details> ---------- */

export function smoothDetails(d) {
  const s = d.querySelector("summary");
  if (!s || REDUCED || !d.animate) return;
  s.addEventListener("click", (e) => {
    e.preventDefault();
    const start = d.offsetHeight;
    const opening = !d.open;
    if (opening) d.open = true;
    const end = opening ? d.scrollHeight : s.offsetHeight + parseFloat(getComputedStyle(d).paddingTop) + parseFloat(getComputedStyle(d).paddingBottom);
    d.style.overflow = "hidden";
    const a = d.animate({ height: [`${start}px`, `${end}px`] }, { duration: 320, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
    d.classList.toggle("opening", opening);
    a.onfinish = () => { if (!opening) d.open = false; d.style.overflow = ""; d.classList.remove("opening"); };
  });
}
