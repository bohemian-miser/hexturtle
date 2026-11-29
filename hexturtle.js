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

  function tokenize(text) {
    const out = [];
    const re = /\s+|([A-Za-z_][A-Za-z0-9_]*)|(\*\s*\d+)|([()'~])/y;
    let i = 0;
    while (i < text.length) {
      re.lastIndex = i;
      const m = re.exec(text);
      if (!m) throw new Error(`unexpected "${text[i]}"`);
      i = re.lastIndex;
      if (m[1]) out.push({ t: 'word', v: m[1] });
      else if (m[2]) out.push({ t: 'rep', v: Number(m[2].slice(1)) });
      else if (m[3]) out.push({ t: m[3] });
    }
    return out;
  }

  /** A body as a list of items: { kind: 'letters' | 'call' | 'group', ..., mirror, reverse, repeat }. */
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
          if (names.has(tok.v)) item = { kind: 'call', name: tok.v };
          else if (/^[LlSrR]+$/.test(tok.v)) item = { kind: 'letters', turns: [...tok.v].map((c) => TURN[c]) };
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

  /** The program's pieces: { defs: Map name -> items, main: name }. Throws with a line number on a mistake. */
  function parse(text) {
    const lines = text.split('\n').map((l) => l.replace(/#.*/, ''));
    const raw = [];
    lines.forEach((line, n) => {
      if (!line.trim()) return;
      const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/.exec(line);
      if (m) raw.push({ name: m[1], body: m[2], line: n + 1 });
      else if (raw.length && raw[raw.length - 1].line === n) { raw[raw.length - 1].body += ' ' + line; raw[raw.length - 1].line = n + 1; }
      else raw.push({ name: 'main', body: line, line: n + 1, bare: true });
    });
    if (!raw.length) throw new Error('nothing to draw');
    const names = new Set(raw.map((r) => r.name));
    const defs = new Map();
    for (const r of raw) {
      try { defs.set(r.name, parseBody(tokenize(r.body), names)); } catch (e) { throw new Error(`line ${r.line}: ${e.message}`); }
    }
    return { defs, main: defs.has('main') ? 'main' : raw[raw.length - 1].name };
  }

  /** The turns of the main piece, and for each turn which top-level item of main it came from. */
  function expand(prog) {
    const turns = [];
    const piece = [];
    const labels = [];
    const active = new Set();
    let top = -1;
    const emit = (items, mirror, reverse) => {
      const list = reverse ? [...items].reverse() : items;
      for (const it of list) {
        const m = mirror !== it.mirror, r = reverse !== it.reverse;
        for (let k = 0; k < it.repeat; k++) {
          if (it.kind === 'letters') {
            const ts = r ? [...it.turns].reverse() : it.turns;
            for (const t of ts) { turns.push(m !== r ? -t : t); piece.push(top); }
            if (turns.length > MAX) throw new Error(`more than ${MAX} hexagons`);
          } else if (it.kind === 'group') emit(it.items, m, r);
          else {
            if (active.has(it.name)) throw new Error(`"${it.name}" is defined in terms of itself`);
            active.add(it.name);
            emit(prog.defs.get(it.name), m, r);
            active.delete(it.name);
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
    return { turns, piece, labels };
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

  const api = { TURN, parse, expand, walk, wordOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.hexturtle = api;
})(typeof self !== 'undefined' ? self : this);
