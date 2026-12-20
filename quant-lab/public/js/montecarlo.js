// Monte Carlo pricing under geometric Brownian motion (risk-neutral drift
// r − q). European options check the method against Black–Scholes; Asian and
// barrier options depend on the whole path, which is where simulation earns
// its keep. Every estimate comes with its standard error and a 95% interval.
import { createRng, normCdf } from './math.js';
import { payoff } from './bs.js';

function summary(samples, discount) {
  const n = samples.length;
  let m = 0;
  for (let i = 0; i < n; i++) m += samples[i];
  m /= n;
  let v = 0;
  for (let i = 0; i < n; i++) v += (samples[i] - m) ** 2;
  v /= Math.max(1, n - 1);
  const price = discount * m, se = discount * Math.sqrt(v / n);
  return { price, se, lo: price - 1.96 * se, hi: price + 1.96 * se, samples: n };
}

/**
 * European option by simulating the price at expiry. With antithetic
 * variates each normal draw z is paired with −z, which cancels much of the
 * noise; each pair counts as one sample for the error estimate.
 */
export function mcEuropean({ S, K, T, r, q = 0, sigma, type, paths = 100000, seed = 1, antithetic = true }) {
  const rng = createRng(seed);
  const drift = (r - q - 0.5 * sigma * sigma) * T, vol = sigma * Math.sqrt(T);
  const n = antithetic ? Math.max(1, Math.floor(paths / 2)) : Math.max(2, paths);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const z = rng.normal();
    const a = payoff(type, S * Math.exp(drift + vol * z), K);
    out[i] = antithetic ? 0.5 * (a + payoff(type, S * Math.exp(drift - vol * z), K)) : a;
  }
  return { ...summary(out, Math.exp(-r * T)), paths: antithetic ? 2 * n : n };
}

/**
 * Closed-form price of a geometric-average Asian option with `steps` equally
 * spaced observations (t = T/steps … T). Used as the control variate for the
 * arithmetic Asian, which has no closed form.
 */
export function geometricAsian({ S, K, T, r, q = 0, sigma, type, steps }) {
  const n = steps;
  const mu = Math.log(S) + (r - q - 0.5 * sigma * sigma) * T * (n + 1) / (2 * n);
  const s2 = sigma * sigma * T * (n + 1) * (2 * n + 1) / (6 * n * n);
  const s = Math.sqrt(s2);
  const d1 = (mu - Math.log(K) + s2) / s, d2 = d1 - s;
  const fwd = Math.exp(mu + 0.5 * s2), df = Math.exp(-r * T);
  return type === 'put'
    ? df * (K * normCdf(-d2) - fwd * normCdf(-d1))
    : df * (fwd * normCdf(d1) - K * normCdf(d2));
}

/**
 * Arithmetic-average Asian option (the average of the price at each of
 * `steps` observation dates). With control: true the geometric average,
 * whose price is known exactly, is used as a control variate; it moves
 * almost in step with the arithmetic one, so the error shrinks a lot.
 */
export function mcAsian({ S, K, T, r, q = 0, sigma, type, steps = 63, paths = 20000, seed = 1, antithetic = true, control = true }) {
  const rng = createRng(seed);
  const dt = T / steps, drift = (r - q - 0.5 * sigma * sigma) * dt, vol = sigma * Math.sqrt(dt);
  const n = antithetic ? Math.max(2, Math.floor(paths / 2)) : Math.max(2, paths);
  const ys = new Float64Array(n), xs = new Float64Array(n);
  const zs = new Float64Array(steps);
  const x0 = Math.log(S);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < steps; j++) zs[j] = rng.normal();
    let y = 0, x = 0;
    for (let sign = 1; sign >= (antithetic ? -1 : 1); sign -= 2) {
      let lx = x0, arith = 0, logSum = 0;
      for (let j = 0; j < steps; j++) {
        lx += drift + sign * vol * zs[j];
        arith += Math.exp(lx);
        logSum += lx;
      }
      y += payoff(type, arith / steps, K);
      x += payoff(type, Math.exp(logSum / steps), K);
    }
    const k = antithetic ? 2 : 1;
    ys[i] = y / k; xs[i] = x / k;
  }
  const df = Math.exp(-r * T);
  const plain = summary(ys, df);
  const geoExact = geometricAsian({ S, K, T, r, q, sigma, type, steps });
  if (!control) return { ...plain, paths: antithetic ? 2 * n : n, geometric: geoExact };
  // Optimal coefficient b = cov(Y, X) / var(X), on undiscounted payoffs.
  let my = 0, mx = 0;
  for (let i = 0; i < n; i++) { my += ys[i]; mx += xs[i]; }
  my /= n; mx /= n;
  let cov = 0, vx = 0;
  for (let i = 0; i < n; i++) { cov += (ys[i] - my) * (xs[i] - mx); vx += (xs[i] - mx) ** 2; }
  const b = vx > 0 ? cov / vx : 0;
  const ex = geoExact / df;
  const adj = new Float64Array(n);
  for (let i = 0; i < n; i++) adj[i] = ys[i] - b * (xs[i] - ex);
  const cv = summary(adj, df);
  return { ...cv, paths: antithetic ? 2 * n : n, geometric: geoExact, plain, beta: b };
}

export const BARRIERS = {
  'up-out': { label: 'Up-and-out', up: true, out: true },
  'up-in': { label: 'Up-and-in', up: true, out: false },
  'down-out': { label: 'Down-and-out', up: false, out: true },
  'down-in': { label: 'Down-and-in', up: false, out: false },
};

/**
 * Barrier option watched at each of `steps` dates: a knock-out dies if the
 * price touches the barrier, a knock-in only comes alive if it does. The
 * same paths price both and the plain option, so knock-in + knock-out equals
 * the plain option exactly (in–out parity), path by path.
 * Returns { knockOut, knockIn, vanilla, hitRate } for the chosen direction.
 */
export function mcBarrier({ S, K, T, r, q = 0, sigma, type, barrier, direction = 'up', steps = 63, paths = 20000, seed = 1, antithetic = true }) {
  const up = direction !== 'down';
  const rng = createRng(seed);
  const dt = T / steps, drift = (r - q - 0.5 * sigma * sigma) * dt, vol = sigma * Math.sqrt(dt);
  const n = antithetic ? Math.max(2, Math.floor(paths / 2)) : Math.max(2, paths);
  const outs = new Float64Array(n), ins = new Float64Array(n), plains = new Float64Array(n);
  const zs = new Float64Array(steps);
  const startHit = up ? S >= barrier : S <= barrier;
  const x0 = Math.log(S), lb = Math.log(barrier);
  let hits = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < steps; j++) zs[j] = rng.normal();
    let o = 0, inn = 0, pl = 0;
    for (let sign = 1; sign >= (antithetic ? -1 : 1); sign -= 2) {
      let hit = startHit, lx = x0;
      for (let j = 0; j < steps; j++) {
        lx += drift + sign * vol * zs[j];
        if (!hit && (up ? lx >= lb : lx <= lb)) hit = true;
      }
      const pay = payoff(type, Math.exp(lx), K);
      pl += pay;
      if (hit) { inn += pay; hits++; } else o += pay;
    }
    const k = antithetic ? 2 : 1;
    outs[i] = o / k; ins[i] = inn / k; plains[i] = pl / k;
  }
  const df = Math.exp(-r * T);
  const total = antithetic ? 2 * n : n;
  return {
    knockOut: summary(outs, df),
    knockIn: summary(ins, df),
    vanilla: summary(plains, df),
    hitRate: hits / total,
    paths: total,
  };
}
