/**
 * The language and the turtle. No DOM here, so this file also runs in Node.
 *
 * A word is a list of turns, one per hexagon: the turtle enters a hexagon with
 * a heading, turns, and leaves into the next. Headings are 0..5, sixths of a
 * turn anticlockwise. A turn is the change of heading: L +2, l +1, S 0, r -1, R -2.
 *
 * Because each turn belongs to one hexagon, a word drawn backwards is its
 * turns in reverse order, each negated; its mirror image is each turn negated.
 */
(function (root) {
  const TURN = { L: 2, l: 1, S: 0, r: -1, R: -2 };
  const LETTER = { 2: 'L', 1: 'l', 0: 'S', '-1': 'r', '-2': 'R' };
  const MAX = 3000000;

  /** Tokens of text, each with `at`: its offset in the program, given that text starts at offset `base`. */
  function tokenize(text, base) {
    const out = [];
    const re = /\s+|([A-Za-z_][A-Za-z0-9_]*)|(\*\s*\d+)|([()'~])/y;
    let i = 0;
    while (i < text.length) {
      re.lastIndex = i;
      const m = re.exec(text);
      if (!m) throw new Error(`unexpected "${text[i]}"`);
      if (m[1]) out.push({ t: 'word', v: m[1], at: base + i });
      i = re.lastIndex;
      if (m[2]) out.push({ t: 'rep', v: Number(m[2].slice(1)) });
      else if (m[3]) out.push({ t: m[3] });
    }
    return out;
  }

  /**
   * A body as a list of items: { kind: 'letters' | 'call' | 'group', ..., mirror, reverse, repeat }.
   * Letters and calls carry `at`, the offset in the program of their first character.
   */
  function parseBody(tokens, names) {
    let i = 0;
    const seq = (closing) => {
      const items = [];
      while (i < tokens.length) {
        let tok = tokens[i];
        if (tok.t === ')') { if (!closing) throw new Error('unmatched )'); break; }
        let mirror = false;
        while (tok && tok.t === '~') { mirror = !mirror; tok = tokens[++i]; }
        if (!tok) throw new Error('~ with nothing after it');
        let item;
        if (tok.t === '(') {
          i++;
          const inner = seq(true);
          if (!tokens[i] || tokens[i].t !== ')') throw new Error('missing )');
          i++;
          item = { kind: 'group', items: inner };
        } else if (tok.t === 'word') {
          i++;
          if (names.has(tok.v)) item = { kind: 'call', name: tok.v, at: tok.at };
          else if (/^[LlSrR]+$/.test(tok.v)) item = { kind: 'letters', turns: [...tok.v].map((c) => TURN[c]), at: tok.at };
          else throw new Error(`"${tok.v}" is not defined and is not made of the letters L l S r R`);
        } else throw new Error(`unexpected ${tok.t === 'rep' ? '*' : tok.t}`);
        item.mirror = mirror; item.reverse = false; item.repeat = 1;
        for (;;) {
          const next = tokens[i];
          if (next && next.t === "'") { item.reverse = !item.reverse; i++; }
          else if (next && next.t === 'rep') { item.repeat *= next.v; i++; }
          else break;
        }
        items.push(item);
      }
      return items;
    };
    const items = seq(false);
    if (i < tokens.length) throw new Error('unmatched )');
    return items;
  }

  /**
   * The program's pieces: { defs: Map name -> items, main: name, names: Map name -> offset of the name where it is defined }.
   * Throws with a line number on a mistake.
   */
  function parse(text) {
    // comments are blanked, not cut, so an offset here is an offset in the text as typed
    const clean = text.replace(/#.*/g, (c) => ' '.repeat(c.length));
    const raw = [];
    let start = 0;
    clean.split('\n').forEach((line, n) => {
      const end = start + line.length;
      const last = raw[raw.length - 1];
      const m = /^(\s*)([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line);
      if (!line.trim()) { /* blank */ }
      else if (m) raw.push({ name: m[2], at: start + m[1].length, from: start + m[0].length, to: end, line: n + 1 });
      else if (last && last.line === n) { last.to = end; last.line = n + 1; }
      else raw.push({ name: 'main', at: -1, from: start, to: end, line: n + 1 });
      start = end + 1;
    });
    if (!raw.length) throw new Error('nothing to draw');
    const known = new Set(raw.map((r) => r.name));
    const defs = new Map(), names = new Map();
    for (const r of raw) {
      try { defs.set(r.name, parseBody(tokenize(clean.slice(r.from, r.to), r.from), known)); } catch (e) { throw new Error(`line ${r.line}: ${e.message}`); }
      if (r.at >= 0) names.set(r.name, r.at); else names.delete(r.name);
    }
    return { defs, main: defs.has('main') ? 'main' : raw[raw.length - 1].name, names };
  }

  /**
   * The turns of the main piece. For turn i:
   *   piece[i]  which top-level item of main it came from (labels[piece[i]] names it);
   *   src[i]    the offset in the program of the letter that made it.
   * uses: Map from the offset of a piece's name where it is used to { name, ranges }, ranges being the
   * turns drawn through that use as [start, end, start, end, …], end exclusive.
   */
  function expand(prog) {
    const turns = [];
    const piece = [];
    const src = [];
    const labels = [];
    const uses = new Map();
    const active = new Set();
    let top = -1;
    const emit = (items, mirror, reverse) => {
      const list = reverse ? [...items].reverse() : items;
      for (const it of list) {
        const m = mirror !== it.mirror, r = reverse !== it.reverse;
        for (let k = 0; k < it.repeat; k++) {
          if (it.kind === 'letters') {
            const len = it.turns.length;
            for (let j = 0; j < len; j++) {
              const c = r ? len - 1 - j : j, t = it.turns[c];
              turns.push(m !== r ? -t : t); piece.push(top); src.push(it.at + c);
            }
            if (turns.length > MAX) throw new Error(`more than ${MAX} hexagons`);
          } else if (it.kind === 'group') emit(it.items, m, r);
          else {
            if (active.has(it.name)) throw new Error(`"${it.name}" is defined in terms of itself`);
            active.add(it.name);
            const from = turns.length;
            emit(prog.defs.get(it.name), m, r);
            active.delete(it.name);
            let use = uses.get(it.at);
            if (!use) uses.set(it.at, use = { name: it.name, ranges: [] });
            addRange(use.ranges, from, turns.length);
          }
        }
      }
    };
    const main = prog.defs.get(prog.main);
    active.add(prog.main);
    // colour by the items of main; when main is one item repeated, by its repeats
    const single = main.length === 1 && main[0].repeat > 1 ? main[0] : null;
    if (single) {
      for (let k = 0; k < single.repeat; k++) { top = k; labels.push(`${describe(single, true)} #${k + 1}`); emit([{ ...single, repeat: 1 }], false, false); }
    } else {
      main.forEach((it, i) => { top = i; labels.push(describe(it)); emit([it], false, false); });
    }
    return { turns, piece, labels, src, uses, names: prog.names, main: prog.main };
  }

  /** Appends [from, to) to a flat list of ranges in increasing order, joining it to the last one when they touch. */
  function addRange(ranges, from, to) {
    if (to <= from) return;
    if (ranges.length && ranges[ranges.length - 1] === from) ranges[ranges.length - 1] = to;
    else ranges.push(from, to);
  }

  /**
   * What the character at `offset` of the program draws, given expand()'s result:
   * { from, to, ranges }, or null if it draws nothing. from..to is the letter or the name the
   * character is part of. A letter draws one turn each time its piece is used; a name where it is used
   * draws the turns of that use; a name where it is defined draws the turns of every use.
   */
  function drawnBy(e, offset) {
    let from = offset, to = offset + 1;
    const ranges = [];
    const inName = (at, name) => offset >= at && offset < at + name.length && (from = at, to = at + name.length, true);
    const use = [...e.uses].find(([at, u]) => inName(at, u.name));
    const def = use ? null : [...e.names].find(([name, at]) => inName(at, name));
    if (use) ranges.push(...use[1].ranges);
    else if (def && def[0] === e.main) addRange(ranges, 0, e.turns.length);
    else if (def) {
      const spans = [];
      for (const u of e.uses.values()) if (u.name === def[0]) for (let i = 0; i < u.ranges.length; i += 2) spans.push([u.ranges[i], u.ranges[i + 1]]);
      spans.sort((a, b) => a[0] - b[0]);
      for (const [a, b] of spans) addRange(ranges, a, b);
    } else {
      for (let i = 0; i < e.src.length; i++) if (e.src[i] === offset) addRange(ranges, i, i + 1);
    }
    return ranges.length ? { from, to, ranges } : null;
  }

  function describe(it, bare) {
    const core = it.kind === 'call' ? it.name : it.kind === 'letters' ? it.turns.map((t) => LETTER[t]).join('') : '(…)';
    return `${it.mirror ? '~' : ''}${core.length > 14 ? core.slice(0, 12) + '…' : core}${it.reverse ? "'" : ''}${!bare && it.repeat > 1 ? '*' + it.repeat : ''}`;
  }

  /** Axial steps for headings 0..5. */
  const DQ = [1, 0, -1, -1, 0, 1], DR = [0, 1, 1, 0, -1, -1];

  /** The hexagons visited: cell i is where turn i is made; one more cell at the end. Heading 0 at the start. */
  function walk(turns) {
    const n = turns.length;
    const q = new Int32Array(n + 1), r = new Int32Array(n + 1), h = new Int8Array(n + 1);
    let d = 0;
    for (let i = 0; i < n; i++) {
      h[i] = d;
      d = (((d + turns[i]) % 6) + 6) % 6;
      q[i + 1] = q[i] + DQ[d];
      r[i + 1] = r[i] + DR[d];
    }
    h[n] = d;
    return { q, r, h, closed: n > 0 && q[n] === 0 && r[n] === 0 && d === 0 };
  }

  const wordOf = (turns) => turns.map((t) => LETTER[t]).join('');

  const api = { TURN, parse, expand, walk, wordOf, drawnBy };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.hexturtle = api;
})(typeof self !== 'undefined' ? self : this);
