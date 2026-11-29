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

// view.js: the camera, the hexagons in sight, and hexagons as pixels
{
  const view = require('./view.js');
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
  const screen = (cam, x, y) => [x * cam.k + cam.x, y * cam.k + cam.y];
  const S3 = Math.sqrt(3);

  // the hexagon under a point: its own centre, and points most of the way to each corner
  for (const [q, r] of [[0, 0], [3, -2], [-5, 7], [1000000, -999999]]) {
    const x = view.hexX(q, r), y = view.hexY(q, r);
    assert.deepEqual(view.hexAt(x, y), { q, r });
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 6 + i * Math.PI / 3;
      assert.deepEqual(view.hexAt(x + 0.9 / S3 * Math.cos(a), y + 0.9 / S3 * Math.sin(a)), { q, r });
    }
  }

  // fitting: the box is centred, with the margin on the tighter side
  const box = { x0: -10, y0: -3, x1: 30, y1: 5 };
  let cam = view.fit(box, 800, 600);
  near(cam.k, 800 / (40 + 2 * view.PAD));
  assert.deepEqual(screen(cam, 10, 1).map(Math.round), [400, 300]);
  near(screen(cam, -10 - view.PAD, 0)[0], 0);
  near(screen(cam, 30 + view.PAD, 0)[0], 800);
  near(view.fit(box, 100, 600).k, 100 / (40 + 2 * view.PAD));
  // one hexagon fits too
  assert.ok(Number.isFinite(view.fit({ x0: 0, y0: 0, x1: 0, y1: 0 }, 800, 600).k));

  // the limits: out to a quarter of the fitted size, in to three hexagons across the shorter side
  let lim = view.limits(box, 800, 600);
  near(lim.min, cam.k / 4); near(lim.max, 200);
  // a drawing that already fits larger than that can still be shown fitted
  lim = view.limits({ x0: 0, y0: 0, x1: 0, y1: 0 }, 800, 600);
  near(lim.max, 600 / (2 * view.PAD));
  assert.equal(view.clamp(1e9, lim), lim.max); assert.equal(view.clamp(0, lim), lim.min);

  // zooming leaves the drawing where it is under the cursor
  const under = [(123 - cam.x) / cam.k, (456 - cam.y) / cam.k];
  const zoomed = view.zoomAbout(cam, 123, 456, cam.k * 3);
  near(zoomed.k, cam.k * 3);
  near(screen(zoomed, ...under)[0], 123); near(screen(zoomed, ...under)[1], 456);

  // the wheel: up zooms in, down undoes it, lines count as 16 pixels, and a fling is capped
  assert.ok(view.wheelFactor(-100, 0, false) > 1);
  near(view.wheelFactor(-100, 0, false) * view.wheelFactor(100, 0, false), 1);
  near(view.wheelFactor(-3, 1, false), view.wheelFactor(-48, 0, false));
  near(view.wheelFactor(-1e6, 0, false), view.wheelFactor(-600, 0, false));
  assert.ok(view.wheelFactor(-10, 0, true) > view.wheelFactor(-10, 0, false));

  // a pinch: fingers twice as far apart double the scale, and the drawing between them follows their middle
  const wide = { min: 0, max: Infinity };
  const a0 = { x: 100, y: 100 }, b0 = { x: 200, y: 100 }, a1 = { x: 150, y: 250 }, b1 = { x: 350, y: 250 };
  const mid = [(150 - cam.x) / cam.k, (100 - cam.y) / cam.k];
  let p = view.pinch(cam, a0, b0, a1, b1, wide);
  near(p.k, cam.k * 2);
  near(screen(p, ...mid)[0], 250); near(screen(p, ...mid)[1], 250);
  // at the limit the scale stops and the pinch still pans
  p = view.pinch(cam, a0, b0, a1, b1, { min: 0, max: cam.k });
  near(p.k, cam.k); near(screen(p, ...mid)[0], 250);

  // a resize keeps the scale and what was in the middle
  const centre = [(400 - cam.x) / cam.k, (300 - cam.y) / cam.k];
  const r2 = view.resized(cam, 800, 600, 500, 900);
  near(r2.k, cam.k); near(screen(r2, ...centre)[0], 250); near(screen(r2, ...centre)[1], 450);

  // following: a point well inside leaves the camera alone; one in the outer sixth or outside is centred
  assert.equal(view.keepInSight(cam, 800, 600, ...centre), cam);
  const far = view.keepInSight(cam, 800, 600, 500, -400);
  near(far.k, cam.k); near(screen(far, 500, -400)[0], 400); near(screen(far, 500, -400)[1], 300);
  const edge = [(790 - cam.x) / cam.k, (300 - cam.y) / cam.k];
  near(screen(view.keepInSight(cam, 800, 600, ...edge), ...edge)[0], 400);

  // the hexagons in sight: the same as testing every one, in the order drawn, for walks of several shapes
  const DQ = [1, 0, -1, -1, 0, 1], DR = [0, 1, 1, 0, -1, -1];
  const walkOf = (n, turn) => {
    const q = new Int32Array(n + 1), r = new Int32Array(n + 1);
    for (let i = 0, d = 0; i < n; i++) { d = (d + turn(i) + 6) % 6; q[i + 1] = q[i] + DQ[d]; r[i + 1] = r[i] + DR[d]; }
    return { q, r };
  };
  const terdragon = (i) => { let n = i + 1; while (n % 3 === 0) n /= 3; return n % 3 === 1 ? 2 : -2; };
  for (const [n, turn] of [[6560, terdragon], [5000, () => 0], [3000, (i) => (i % 2 ? 2 : -2)], [600, () => 1], [1, () => 0], [0, () => 0]]) {
    const { q, r } = walkOf(n, turn), ix = view.index(q, r, n), b = view.bounds(q, r, n) || { x0: 0, y0: 0, x1: 0, y1: 0 };
    const w = b.x1 - b.x0 + 1, h = b.y1 - b.y0 + 1;
    const boxes = [[b.x0 - 1, b.y0 - 1, b.x1 + 1, b.y1 + 1], [b.x0 + w * 0.4, b.y0 + h * 0.4, b.x0 + w * 0.45, b.y0 + h * 0.5], [b.x0 - 5, b.y0 - 5, b.x0 + w * 0.7, b.y0 + h * 0.9],
      [b.x0 + 0.2, b.y0 + 0.2, b.x0 + 0.3, b.y0 + 0.3], [b.x1 + 10, b.y0, b.x1 + 20, b.y1]];
    for (const [x0, y0, x1, y1] of boxes) {
      for (const upTo of [n, Math.floor(n / 3), 0, n + 10]) {
        const count = ix.visible(x0, y0, x1, y1, upTo), got = Array.from(ix.list.subarray(0, count));
        for (let j = 1; j < count; j++) assert.ok(got[j] > got[j - 1], 'in the order drawn');
        const seen = new Set(got);
        for (let i = 0; i < n; i++) {
          const x = view.hexX(q[i], r[i]), y = view.hexY(q[i], r[i]);
          // every hexagon in the box before upTo is listed
          if (i < upTo && x >= x0 && x <= x1 && y >= y0 && y <= y1) assert.ok(seen.has(i), `hexagon ${i} of ${n} is missing`);
          if (i >= upTo) assert.ok(!seen.has(i));
        }
      }
    }
    // the last hexagon drawn at a place
    const last = new Map();
    for (let i = 0; i < n; i++) last.set(q[i] + ',' + r[i], i);
    for (let i = 0; i < n; i += 7) assert.equal(ix.lastAt(q[i], r[i]), last.get(q[i] + ',' + r[i]));
    assert.equal(ix.lastAt(123456, 654321), -1);
    if (!last.has('1,-1')) assert.equal(ix.lastAt(1, -1), -1);
  }
  // a view of a small part of a big drawing lists a small part of it
  {
    const n = 59048, { q, r } = walkOf(n, terdragon), ix = view.index(q, r, n);
    const x = view.hexX(q[30000], r[30000]), y = view.hexY(q[30000], r[30000]);
    const count = ix.visible(x - 3, y - 3, x + 3, y + 3, n);
    assert.ok(count > 0 && count < 600, `${count} listed`);
    assert.ok(Array.from(ix.list.subarray(0, count)).includes(30000));
  }

  // colours as pixels: bytes R G B A in memory order
  const bytes = (v) => Array.from(new Uint8Array(new Uint32Array([v]).buffer));
  assert.deepEqual(bytes(view.pixel('#2f9e6e')), [0x2f, 0x9e, 0x6e, 255]);
  assert.deepEqual(bytes(view.pixel(' #f5f6f4', 0.6)), [0xf5, 0xf6, 0xf4, 153]);
  assert.deepEqual(bytes(view.blend('#000000', '#ffffff', 0.5)), [128, 128, 128, 255]);
  assert.deepEqual(bytes(view.blend('#2f9e6e', '#131816', 1)), [0x2f, 0x9e, 0x6e, 255]);
  assert.deepEqual(bytes(view.blend('#2f9e6e', '#131816', 0)), [0x13, 0x18, 0x16, 255]);

  // hexagons as pixels: neighbours cover the picture with no gap and no overlap, each with about its own area
  for (const k of [3.5, 6, 9.3, 40]) {
    const w = 120, h = 90, data = new Uint32Array(w * h), counts = new Map();
    const ox = 60.3, oy = 44.6, reach = Math.ceil(120 / k) + 2;
    let id = 0;
    for (let q = -2 * reach; q <= 2 * reach; q++) {
      for (let r = -reach; r <= reach; r++) {
        // adding, so a pixel set twice shows
        const before = data.slice(), value = ++id;
        view.fillHexagon(data, w, h, ox + k * view.hexX(q, r), oy + k * view.hexY(q, r), k, value);
        for (let i = 0; i < data.length; i++) if (data[i] !== before[i]) { assert.equal(before[i], 0, 'a pixel in two hexagons'); counts.set(value, (counts.get(value) || 0) + 1); }
      }
    }
    assert.ok(data.every((v) => v !== 0), `a gap at ${k} pixels across`);
    // a hexagon wholly inside the picture: the one at the centre
    const centre = data[Math.floor(oy) * w + Math.floor(ox)], area = k * k * S3 / 2;
    if (k < 40) assert.ok(Math.abs(counts.get(centre) - area) < 0.25 * area + 2, `${counts.get(centre)} pixels for an area of ${area}`);
  }
  // off the picture: nothing is written, and nothing throws
  {
    const data = new Uint32Array(100);
    view.fillHexagon(data, 10, 10, -50, 5, 8, 1); view.fillHexagon(data, 10, 10, 5, 500, 8, 1); view.fillHexagon(data, 10, 10, 9.5, -2, 8, 1);
    assert.ok(data.every((v) => v === 0 || v === 1));
    view.fillHexagon(data, 10, 10, 5, 5, 1000, 2);
    assert.ok(data.every((v) => v === 2));
  }
}

console.log('ok');
