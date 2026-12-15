// Counts recent attempts per key (an IP address) and blocks a key that has
// too many in the time window. Same as Friend Atlas's AttemptLimiter.
export class AttemptLimiter {
  constructor({ max = 10, windowMs = 15 * 60 * 1000 } = {}) {
    this.max = max;
    this.windowMs = windowMs;
    this.hits = new Map();
  }

  #recent(key, now) {
    const list = (this.hits.get(key) || []).filter((t) => now - t < this.windowMs);
    if (list.length) this.hits.set(key, list); else this.hits.delete(key);
    return list;
  }

  isBlocked(key, now = Date.now()) {
    return this.#recent(key, now).length >= this.max;
  }

  hit(key, now = Date.now()) {
    const list = this.#recent(key, now);
    list.push(now);
    this.hits.set(key, list);
    if (this.hits.size > 10000) {
      // Bound memory: drop keys whose attempts have all expired.
      for (const k of [...this.hits.keys()]) this.#recent(k, now);
    }
  }
}
