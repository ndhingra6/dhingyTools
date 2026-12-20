// Tile groups on the home page: folding sections like Money, Home, Food and Car,
// with the tiles in each one in the order you dragged them.
// Loaded as a plain script by index.html (it sets globalThis.DTGroups) and
// imported by the tests. Saved in "dt-layout" as layout.groups:
//   [{ name: "Money", tools: ["Budget Sleuth", …], closed: false }, …]
(() => {
  const NAME_MAX = 40;

  // Where each tool goes until you move it. A tool not listed here lands in the last group.
  const DEFAULTS = [
    { name: 'Money', tools: ['Budget Sleuth', 'Subscription Tracker', 'Bill Splitter', 'Marketplace Pricer', '3DP Cost Calculator', 'Options Paper Trader'] },
    { name: 'Home', tools: ['Home Maintenance Calendar', 'Shopping List', 'Document & ID Expiry Tracker'] },
    { name: 'Food', tools: ['Meal Planner', 'Pantry & Freezer'] },
    { name: 'Car', tools: ['Vehicle Log'] },
    { name: 'People & Plans', tools: ['Friend Atlas', 'Group Availability', 'Gift Planner', 'Party Planner', 'Trip Planner'] }
  ];

  const cleanName = s => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
  const copy = groups => groups.map(g => ({ name: g.name, tools: [...g.tools], closed: !!g.closed }));

  // Turns saved groups (or nothing) into a clean list where every tool in `names`
  // is in exactly one group. Unknown tools are dropped; new tools go to their
  // default group if it still exists, else to the last group.
  function normalize(saved, names) {
    const known = new Set(names), seen = new Set();
    const src = Array.isArray(saved) && saved.length ? saved : DEFAULTS;
    const groups = [];
    for (const g of src) {
      if (!g || typeof g !== 'object') continue;
      const name = cleanName(g.name);
      if (!name) continue;
      const tools = [];
      for (const t of Array.isArray(g.tools) ? g.tools : []) {
        if (known.has(t) && !seen.has(t)) { seen.add(t); tools.push(t); }
      }
      groups.push({ name, tools, closed: !!g.closed });
    }
    if (!groups.length) groups.push({ name: 'Tools', tools: [], closed: false });
    for (const t of names) {
      if (seen.has(t)) continue;
      seen.add(t);
      const def = DEFAULTS.find(d => d.tools.includes(t));
      const home = (def && groups.find(g => g.name === def.name)) || groups[groups.length - 1];
      home.tools.push(t);
    }
    return groups;
  }

  // Where a tool is: [group index, position], or null.
  function find(groups, tool) {
    for (let i = 0; i < groups.length; i++) {
      const j = groups[i].tools.indexOf(tool);
      if (j >= 0) return [i, j];
    }
    return null;
  }

  // Moves a tool one step earlier (delta -1) or later (+1). At the start or end
  // of a group it moves into the group before or after, skipping folded groups.
  function step(groups, tool, delta) {
    const out = copy(groups), at = find(out, tool);
    if (!at) return out;
    let [gi, pos] = at;
    const g = out[gi], np = pos + delta;
    if (np >= 0 && np < g.tools.length) {
      g.tools.splice(pos, 1);
      g.tools.splice(np, 0, tool);
      return out;
    }
    let ti = gi + delta;
    while (ti >= 0 && ti < out.length && out[ti].closed) ti += delta;
    if (ti < 0 || ti >= out.length) return out;
    g.tools.splice(pos, 1);
    if (delta < 0) out[ti].tools.push(tool); else out[ti].tools.unshift(tool);
    return out;
  }

  // Puts a tool into group `gi` at position `pos` (default: the end).
  function moveTo(groups, tool, gi, pos) {
    const out = copy(groups), at = find(out, tool);
    if (!at || !out[gi]) return out;
    out[at[0]].tools.splice(at[1], 1);
    const list = out[gi].tools;
    list.splice(pos == null ? list.length : Math.max(0, Math.min(pos, list.length)), 0, tool);
    return out;
  }

  function add(groups, name = 'New group') {
    const base = cleanName(name) || 'New group';
    let n = base, k = 2;
    while (groups.some(g => g.name === n)) n = `${base} ${k++}`;
    return [...copy(groups), { name: n, tools: [], closed: false }];
  }

  function rename(groups, gi, name) {
    const out = copy(groups), n = cleanName(name);
    if (out[gi] && n) out[gi].name = n;
    return out;
  }

  // Only an empty group can be removed, and the last group always stays.
  function remove(groups, gi) {
    if (!groups[gi] || groups[gi].tools.length || groups.length < 2) return copy(groups);
    return copy(groups).filter((_, i) => i !== gi);
  }

  function toggle(groups, gi) {
    const out = copy(groups);
    if (out[gi]) out[gi].closed = !out[gi].closed;
    return out;
  }

  globalThis.DTGroups = { DEFAULTS, NAME_MAX, normalize, find, step, moveTo, add, rename, remove, toggle };
})();
