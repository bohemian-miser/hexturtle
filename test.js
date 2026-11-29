// node test.js
const assert = require('node:assert');
const { parse, expand, walk, wordOf, drawnBy } = require('./hexturtle.js');
const run = (text) => { const e = expand(parse(text)); return { ...e, path: walk(e.turns) }; };

// six gentle left turns close a ring of six hexagons
let r = run('main = l*6');
assert.equal(r.turns.length, 6); assert.ok(r.path.closed);

// backwards: the turns in reverse order, each negated
r = run("A = L S R R S l\nmain = A S S S A'");
assert.equal(wordOf(r.turns), 'LSRRSl' + 'SSS' + 'rSLLSR');

// a word backwards visits the same hexagons in reverse: its steps between hexagons are the
// forward steps in reverse order and turned round, up to one rotation of the whole drawing
{
  const A = [2, 0, -2, -2, 0, 1, -1, 2];
  const n = A.length;
  const dirs = (w) => Array.from({ length: n - 1 }, (_, i) => w.h[i + 1]);   // heading of the step from hexagon i to i + 1
  const f = dirs(walk(A)), b = dirs(walk([...A].reverse().map((t) => -t)));
  const rot = (((b[0] - (f[n - 2] + 3)) % 6) + 6) % 6;
  for (let i = 0; i < n - 1; i++) assert.equal(b[i], (f[n - 2 - i] + 3 + rot) % 6);
}

// mirror negates, repeat repeats, groups nest
assert.equal(wordOf(run('A = L r\nmain = ~A (A S)*2').turns), 'Rl' + 'LrSLrS');
assert.equal(wordOf(run("main = (L (S r)')'").turns), 'SrR');

// the 57: one word three times, closed, 57 hexagons
r = run('A = LSLRLRRLRLRLSRLRLLR\nmain = A*3');
assert.equal(r.turns.length, 57); assert.ok(r.path.closed);
assert.deepEqual(r.labels, ['A #1', 'A #2', 'A #3']);

// which turns a character of the program draws
{
  const turnsAt = (e, text, offset) => {
    const d = drawnBy(e, offset);
    if (!d) return null;
    const out = [];
    for (let i = 0; i < d.ranges.length; i += 2) for (let j = d.ranges[i]; j < d.ranges[i + 1]; j++) out.push(j);
    return { text: text.slice(d.from, d.to), turns: out };
  };

  // a letter inside a piece used twice draws two hexagons
  let text = 'A = L S r\nmain = A S A';
  let e = run(text);
  assert.equal(wordOf(e.turns), 'LSr' + 'S' + 'LSr');
  assert.deepEqual(turnsAt(e, text, text.indexOf('S')), { text: 'S', turns: [1, 5] });
  assert.deepEqual(turnsAt(e, text, text.lastIndexOf('S')), { text: 'S', turns: [3] });
  // the name where it is used: that use; where it is defined: every use; main: everything
  assert.deepEqual(turnsAt(e, text, text.lastIndexOf('A')), { text: 'A', turns: [4, 5, 6] });
  assert.deepEqual(turnsAt(e, text, 0), { text: 'A', turns: [0, 1, 2, 4, 5, 6] });
  assert.deepEqual(turnsAt(e, text, text.indexOf('main') + 2), { text: 'main', turns: [0, 1, 2, 3, 4, 5, 6] });
  assert.equal(drawnBy(e, text.indexOf('=')), null);

  // backwards and mirrored uses still point at the letter that was typed
  text = "A = L S r\nmain = A' ~A";
  e = run(text);
  assert.equal(wordOf(e.turns), 'lSR' + 'RSl');
  assert.deepEqual(turnsAt(e, text, text.indexOf('L')), { text: 'L', turns: [2, 3] });
  assert.deepEqual(turnsAt(e, text, text.indexOf('S')), { text: 'S', turns: [1, 4] });
  assert.deepEqual(turnsAt(e, text, text.indexOf('r')), { text: 'r', turns: [0, 5] });
  for (let i = 0; i < e.turns.length; i++) assert.equal(Math.abs(e.turns[i]), Math.abs({ L: 2, S: 0, r: -1 }[text[e.src[i]]]));

  // a repeat draws each letter once per repetition
  text = 'main = (L r)*3';
  e = run(text);
  assert.deepEqual(turnsAt(e, text, text.indexOf('L')), { text: 'L', turns: [0, 2, 4] });
  assert.deepEqual(turnsAt(e, text, text.indexOf('r')), { text: 'r', turns: [1, 3, 5] });
  text = 'main = l*6';
  assert.deepEqual(turnsAt(run(text), text, text.indexOf('l')), { text: 'l', turns: [0, 1, 2, 3, 4, 5] });

  // a use inside a piece that is itself used twice; long names; comments and definitions over several lines
  text = '# L S r\nbend = L   # r\n  r\npair = bend S\n  bend\nmain = pair*2';
  e = run(text);
  assert.equal(wordOf(e.turns), 'LrSLr'.repeat(2));
  assert.deepEqual(turnsAt(e, text, text.indexOf('  r') + 2), { text: 'r', turns: [1, 4, 6, 9] });
  assert.deepEqual(turnsAt(e, text, text.lastIndexOf('bend') + 3), { text: 'bend', turns: [3, 4, 8, 9] });
  assert.deepEqual(turnsAt(e, text, text.indexOf('bend')), { text: 'bend', turns: [0, 1, 3, 4, 5, 6, 8, 9] });
  assert.equal(drawnBy(e, 2), null);                      // a letter in a comment
  assert.equal(drawnBy(e, text.indexOf('# r') + 2), null);

  // nested, mirrored and backwards uses together: every turn points at a letter of its own size
  text = 'A = LSLRl\nB = A rS ~A\nmain = (B A\')*3 B';
  e = run(text);
  e.turns.forEach((t, i) => assert.equal(Math.abs(t), Math.abs({ L: 2, l: 1, S: 0, r: -1, R: -2 }[text[e.src[i]]])));
}

assert.throws(() => run('A = A L'), /itself/);
assert.throws(() => run('main = Q'), /not defined/);
assert.throws(() => run('main = (L'), /missing \)/);
console.log('ok');
