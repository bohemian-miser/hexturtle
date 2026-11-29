/* The page: program box, canvas, playback, links. */
(function () {
  const { parse, expand, walk } = hexturtle;
  const EXAMPLES = {
  "Spectre 023468 \u00b7 140000001 \u00b7 57 tiles": "# Spectre 023468 \u00b7 140000001 \u00b7 57 tiles\nA = LSLRLRRLRLRLSRLRLLR\nmain = A*3\n",
  "Spectre 023468 \u00b7 140000001 \u00b7 447 tiles": "# Spectre 023468 \u00b7 140000001 \u00b7 447 tiles\nA = LSLRLRRLRLRLSRLRLLR\nB = A SSRLRLRSRLSLRLRLSRLSRRLSRLRSRLSLRLRLSRLRLLRLSRLRLRSRLSLRLSRLLSRLSRLRLRLLRLRSRLRRLRLSRLRLSLRLRRLRLRRLRLRLSRLRLLR A\nmain = B*3\n",
  "Spectre 023468 \u00b7 140000001 \u00b7 3,090 tiles": "# Spectre 023468 \u00b7 140000001 \u00b7 3,090 tiles\nA = LSLRLRRLRLRLSRLRLLR\nB = A SSRLRLRSRLSLRLRLSRLSRRLSRLRSRLSLRLRLSRLRLLRLSRLRLRSRLSLRLSRLLSRLSRLRLRLLRLRSRLRRLRLSRLRLSLRLRRLRLRRLRLRLSRLRLLR A\nC = LRSRLSLRLRLSRLRLLRLSRLRLRSRLSLRLSRLLSRLSRLRLRLLRLRSRLRRLRLSRLRLSLRLRRLRLRRLRLRLSRLRLLR A A SSRLRLRSRLSLRLRLSRLSRRLSRLRSRLSLRLRLSRLSRRLSRLRSRLSLRLRLSRLRLLRLSRLRLRSRLSLRLRLSSLRRLRLSRLRLRLLRLRSRLRRLRLSRLRLRLLRLRSRLRRLRLSRLRLRLLRLRLLRLRSRLRLSRLRLLRLSLRLRRLRLRLSRLSRRLSRLRSRLSLRLRLSRLRRLRLSRLRLRSRLSLRLSRLLSRLSRLRLRSRLSLRLRLSSLRRLRLSRLRLRLLRLRSRLRRLRLSRLRLRLLRLRLLRLRSRLRLSRLRLLR A LSRLRLRSRLSLRLRLSRLRRLRLSRLRLRSRLSLRLRLSSLRRLRLSRLRLSLRLRRLRLRRLRLRLSRLRLLR A A SSRLRLRSRLSLRLRLSRLRLLRLSRLRLRSRLSLRLRLSRLRRLRLSRLRLRLLRLRSRLRRLRLSRLRLSLRLRRLRLRRLRLRLSRLRLLR A SSRLRLRSRLSLRLRLSRLRLLRLSRLRLRSRLSLRLRLSRLRRLRLSRLRLRSRLSLRLRLSSLRRLRLSRLRLSLRLRRLRLRRLRLRLSRLRLLRSSRLRLRSRLSLRLSRLLSRLSRLRLRLLRLRSRLRRLRLSRLRLSLRLRRLRLRRLRLRLSRLRLLR A B A SSRLRLRSRLSLRLRLSRLSRRLSR\nmain = C*3\n",
  "Hexagon": "main = l*6\n",
  "Pieces: forwards, backwards, mirrored": "A = L S R R S\nmain = A A' ~A (A ~A)*2\n"
};
  const $ = (id) => document.getElementById(id);
  const box = $('program'), canvas = $('view'), ctx = canvas.getContext('2d');
  const COLOURS = ['#2f9e6e', '#d9822b', '#4a78d0', '#c2478a', '#8a6fd1', '#3aa7b8', '#b8a12e', '#d2553f'];
  const S3 = Math.sqrt(3);

  let run = null;      // { turns, piece, labels, path: walk() }
  let shown = 0;       // hexagons drawn so far
  let playing = false;
  let last = 0;

  const encode = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const decode = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));

  // centre of hexagon (q, r), flat distance 1 between neighbours; heading 0 points right
  const X = (q, r) => q + r / 2, Y = (q, r) => -r * S3 / 2;

  function compile() {
    try {
      const e = expand(parse(box.value));
      run = { ...e, path: walk(e.turns) };
      $('error').textContent = '';
    } catch (err) {
      run = null;
      $('error').textContent = err.message;
    }
    shown = run ? run.turns.length : 0;
    playing = false;
    $('play').textContent = 'Play';
    draw();
  }

  function fit() {
    const { q, r } = run.path;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < q.length; i++) {
      const x = X(q[i], r[i]), y = Y(q[i], r[i]);
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    const w = canvas.width, h = canvas.height, pad = 1.2;
    const k = Math.min(w / (x1 - x0 + 2 * pad), h / (y1 - y0 + 2 * pad));
    return { k, ox: w / 2 - k * (x0 + x1) / 2, oy: h / 2 - k * (y0 + y1) / 2 };
  }

  function hexPath(cx, cy, k) {
    const rad = k / S3;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 6 + i * Math.PI / 3;
      const x = cx + rad * Math.cos(a), y = cy + rad * Math.sin(a);
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.closePath();
  }

  function draw() {
    const dpr = window.devicePixelRatio || 1;
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const css = getComputedStyle(document.documentElement);
    ctx.fillStyle = css.getPropertyValue('--bg');
    ctx.fillRect(0, 0, w, h);
    if (!run) { $('status').textContent = ''; return; }
    const { q, r } = run.path, n = run.turns.length;
    const { k, ox, oy } = fit();
    const px = (i) => ox + k * X(q[i], r[i]), py = (i) => oy + k * Y(q[i], r[i]);
    const upTo = Math.min(shown, n);
    // hexagons, coloured by the piece of main they belong to
    if (k > 3) {
      ctx.globalAlpha = 0.45;
      for (let i = 0; i < upTo; i++) {
        ctx.fillStyle = COLOURS[run.piece[i] % COLOURS.length];
        hexPath(px(i), py(i), k);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    // the strand, hexagon centre to hexagon centre, one stroke per piece
    ctx.lineWidth = Math.max(1, Math.min(2.5 * dpr, k * 0.18));
    ctx.lineJoin = 'round';
    let i = 0;
    while (i < upTo) {
      const p = run.piece[i];
      ctx.strokeStyle = k > 3 ? css.getPropertyValue('--path') : COLOURS[p % COLOURS.length];
      ctx.beginPath();
      ctx.moveTo(px(i), py(i));
      while (i < upTo && run.piece[i] === p) { i++; ctx.lineTo(px(i), py(i)); }
      ctx.stroke();
    }
    // the turtle
    const hd = run.path.h[upTo], a = -hd * Math.PI / 3;
    ctx.fillStyle = css.getPropertyValue('--accent');
    ctx.beginPath();
    const tx = px(upTo), ty = py(upTo), s = Math.max(5 * dpr, k * 0.35);
    ctx.moveTo(tx + s * Math.cos(a), ty + s * Math.sin(a));
    ctx.lineTo(tx + s * 0.6 * Math.cos(a + 2.5), ty + s * 0.6 * Math.sin(a + 2.5));
    ctx.lineTo(tx + s * 0.6 * Math.cos(a - 2.5), ty + s * 0.6 * Math.sin(a - 2.5));
    ctx.closePath();
    ctx.fill();
    const cells = new Set();
    for (let j = 0; j < n; j++) cells.add(q[j] * 100003 + r[j]);
    const piece = upTo < n ? run.labels[run.piece[upTo]] : null;
    $('status').textContent = `${upTo.toLocaleString()} of ${n.toLocaleString()} hexagons · ${cells.size.toLocaleString()} distinct · ${run.path.closed ? 'closes' : 'does not close'}${piece ? ` · in ${piece}` : ''}`;
  }

  function tick(t) {
    if (!playing || !run) return;
    const rate = Math.pow(10, 0.3 + Number($('speed').value) / 25);   // hexagons a second
    const add = Math.max(1, Math.round((t - last) / 1000 * rate));
    if ((t - last) / 1000 * rate >= 1) { shown = Math.min(run.turns.length, shown + add); last = t; draw(); }
    if (shown >= run.turns.length) { playing = false; $('play').textContent = 'Play'; return; }
    requestAnimationFrame(tick);
  }

  $('play').onclick = () => {
    if (!run) return;
    playing = !playing;
    $('play').textContent = playing ? 'Pause' : 'Play';
    if (playing) { if (shown >= run.turns.length) shown = 0; last = performance.now(); requestAnimationFrame(tick); }
  };
  $('step').onclick = () => { if (run) { playing = false; $('play').textContent = 'Play'; shown = shown >= run.turns.length ? 1 : shown + 1; draw(); } };
  $('end').onclick = () => { if (run) { playing = false; $('play').textContent = 'Play'; shown = run.turns.length; draw(); } };
  $('reset').onclick = () => { playing = false; $('play').textContent = 'Play'; shown = 0; draw(); };
  $('share').onclick = async () => {
    location.hash = encode(box.value);
    try { await navigator.clipboard.writeText(location.href); $('share').textContent = 'Copied'; } catch { $('share').textContent = 'Link is in the address bar'; }
    setTimeout(() => { $('share').textContent = 'Copy link'; }, 1500);
  };
  for (const name of Object.keys(EXAMPLES)) $('examples').add(new Option(name, name));
  $('examples').onchange = (e) => { if (e.target.value) { box.value = EXAMPLES[e.target.value]; compile(); } e.target.value = ''; };
  let timer = 0;
  box.oninput = () => { clearTimeout(timer); timer = setTimeout(compile, 250); };
  window.onresize = draw;
  window.onhashchange = load;

  function load() {
    let text = null;
    if (location.hash.length > 1) { try { text = decode(location.hash.slice(1)); } catch { text = null; } }
    box.value = text ?? EXAMPLES[Object.keys(EXAMPLES)[0]];
    compile();
  }
  load();
})();
