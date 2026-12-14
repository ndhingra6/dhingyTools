// Seasonal touches: a strand of small lights along the top of the page and
// a light snowfall. Both are decorative only, sit behind the content, and stay
// still for people who ask their device for reduced motion.

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const SVG_NS = 'http://www.w3.org/2000/svg';

/** Draws a gently drooping strand of bulbs across `host`, sized to its width. */
export function drawLights(host) {
  const width = Math.max(320, host.clientWidth || innerWidth);
  const span = width < 640 ? 46 : 58;
  const n = Math.max(4, Math.round(width / span));
  const step = width / n;
  const top = 3;
  const sag = 12;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} 34`);
  svg.setAttribute('width', width);
  svg.setAttribute('height', 34);
  svg.setAttribute('aria-hidden', 'true');
  let d = `M0 ${top}`;
  for (let i = 0; i < n; i++) d += ` Q${(i + 0.5) * step} ${top + sag * 2} ${(i + 1) * step} ${top}`;
  const wire = document.createElementNS(SVG_NS, 'path');
  wire.setAttribute('d', d);
  wire.setAttribute('class', 'wire');
  svg.append(wire);
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * step;
    const y = top + sag; // the lowest point of a quadratic curve with control at 2×sag
    const g = document.createElementNS(SVG_NS, 'g');
    g.setAttribute('class', `bulb b${i % 4}`);
    g.style.setProperty('--d', `${(i * 1.37) % 5}s`);
    const cap = document.createElementNS(SVG_NS, 'rect');
    cap.setAttribute('x', x - 2); cap.setAttribute('y', y - 1); cap.setAttribute('width', 4); cap.setAttribute('height', 4); cap.setAttribute('rx', 1);
    cap.setAttribute('class', 'cap');
    const glass = document.createElementNS(SVG_NS, 'ellipse');
    glass.setAttribute('cx', x); glass.setAttribute('cy', y + 8); glass.setAttribute('rx', 3.6); glass.setAttribute('ry', 5.2);
    glass.setAttribute('class', 'glass');
    g.append(cap, glass);
    svg.append(g);
  }
  host.replaceChildren(svg);
}

/** Starts a snowfall on a full-screen canvas. Returns { stop }. */
export function startSnow(canvas) {
  const ctx = canvas.getContext('2d');
  let flakes = [];
  let raf = 0;
  let last = 0;
  let color = '255,255,255';
  let alpha = 0.8;

  function readColor() {
    const cs = getComputedStyle(document.documentElement);
    color = (cs.getPropertyValue('--snow-rgb') || '255,255,255').trim();
    alpha = parseFloat(cs.getPropertyValue('--snow-alpha')) || 0.8;
  }
  function size() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = innerWidth * dpr;
    canvas.height = innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const want = Math.min(80, Math.round((innerWidth * innerHeight) / 26000));
    while (flakes.length < want) flakes.push(flake(true));
    flakes.length = want;
  }
  function flake(anywhere) {
    const r = 0.7 + Math.random() ** 2 * 2.3;
    return {
      x: Math.random() * innerWidth,
      y: anywhere ? Math.random() * innerHeight : -6,
      r,
      vy: 10 + r * 9 + Math.random() * 6, // px per second; larger flakes fall faster
      sway: 8 + Math.random() * 16,
      phase: Math.random() * Math.PI * 2,
      freq: 0.25 + Math.random() * 0.4,
      o: 0.35 + Math.random() * 0.65,
    };
  }
  function frame(t) {
    const dt = Math.min(0.05, (t - (last || t)) / 1000);
    last = t;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (const f of flakes) {
      f.y += f.vy * dt;
      f.phase += f.freq * dt * Math.PI * 2 * 0.25;
      if (f.y > innerHeight + 6) Object.assign(f, flake(false));
      const x = f.x + Math.sin(f.phase) * f.sway;
      ctx.beginPath();
      ctx.fillStyle = `rgba(${color},${(f.o * alpha).toFixed(3)})`;
      ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    raf = requestAnimationFrame(frame);
  }
  function run() {
    cancelAnimationFrame(raf);
    last = 0;
    if (document.hidden || reduceMotion.matches) { ctx.clearRect(0, 0, innerWidth, innerHeight); return; }
    raf = requestAnimationFrame(frame);
  }
  const onVisibility = () => run();
  const onResize = () => size();
  const onTheme = () => readColor();
  readColor();
  size();
  run();
  addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVisibility);
  reduceMotion.addEventListener('change', onVisibility);
  document.addEventListener('gp-theme', onTheme);
  return {
    stop() {
      cancelAnimationFrame(raf);
      removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      reduceMotion.removeEventListener('change', onVisibility);
      document.removeEventListener('gp-theme', onTheme);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    },
  };
}
