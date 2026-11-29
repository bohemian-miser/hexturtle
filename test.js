// node test.js
const assert = require('node:assert');
const { parse, expand, walk, wordOf } = require('./hexturtle.js');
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

assert.throws(() => run('A = A L'), /itself/);
assert.throws(() => run('main = Q'), /not defined/);
assert.throws(() => run('main = (L'), /missing \)/);
console.log('ok');
