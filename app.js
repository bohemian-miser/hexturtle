/* The page: program box, canvas, playback, links. */
(function () {
  const { parse, expand, walk, drawnBy } = hexturtle;
  const EXAMPLES = {
  "Spectre 023468 \u00b7 140000001 \u00b7 57 tiles": "# Spectre 023468 \u00b7 140000001 \u00b7 57 tiles\nA = LSLRLRRLRLRLSRLRLLR\nmain = A*3\n",
  "Spectre 023468 \u00b7 140000001 \u00b7 447 tiles": "# Spectre 023468 \u00b7 140000001 \u00b7 447 tiles\nA = LSLRLRRLRLRLSRLRLLR\nB = A SSRLRLRSRLSLRLRLSRLSRRLSRLRSRLSLRLRLSRLRLLRLSRLRLRSRLSLRLSRLLSRLSRLRLRLLRLRSRLRRLRLSRLRLSLRLRRLRLRRLRLRLSRLRLLR A\nmain = B*3\n",
  "Spectre 023468 \u00b7 140000001 \u00b7 3,090 tiles": "# Spectre 023468 \u00b7 140000001 \u00b7 3,090 tiles\nA = LSLRLRRLRLRLSRLRLLR\nB = A SSRLRLRSRLSLRLRLSRLSRRLSRLRSRLSLRLRLSRLRLLRLSRLRLRSRLSLRLSRLLSRLSRLRLRLLRLRSRLRRLRLSRLRLSLRLRRLRLRRLRLRLSRLRLLR A\nC = LRSRLSLRLRLSRLRLLRLSRLRLRSRLSLRLSRLLSRLSRLRLRLLRLRSRLRRLRLSRLRLSLRLRRLRLRRLRLRLSRLRLLR A A SSRLRLRSRLSLRLRLSRLSRRLSRLRSRLSLRLRLSRLSRRLSRLRSRLSLRLRLSRLRLLRLSRLRLRSRLSLRLRLSSLRRLRLSRLRLRLLRLRSRLRRLRLSRLRLRLLRLRSRLRRLRLSRLRLRLLRLRLLRLRSRLRLSRLRLLRLSLRLRRLRLRLSRLSRRLSRLRSRLSLRLRLSRLRRLRLSRLRLRSRLSLRLSRLLSRLSRLRLRSRLSLRLRLSSLRRLRLSRLRLRLLRLRSRLRRLRLSRLRLRLLRLRLLRLRSRLRLSRLRLLR A LSRLRLRSRLSLRLRLSRLRRLRLSRLRLRSRLSLRLRLSSLRRLRLSRLRLSLRLRRLRLRRLRLRLSRLRLLR A A SSRLRLRSRLSLRLRLSRLRLLRLSRLRLRSRLSLRLRLSRLRRLRLSRLRLRLLRLRSRLRRLRLSRLRLSLRLRRLRLRRLRLRLSRLRLLR A SSRLRLRSRLSLRLRLSRLRLLRLSRLRLRSRLSLRLRLSRLRRLRLSRLRLRSRLSLRLRLSSLRRLRLSRLRLSLRLRRLRLRRLRLRLSRLRLLRSSRLRLRSRLSLRLSRLLSRLSRLRLRLLRLRSRLRRLRLSRLRLSLRLRRLRLRRLRLRLSRLRLLR A B A SSRLRLRSRLSLRLRLSRLSRRLSR\nmain = C*3\n",
  "Hexagon": "main = l*6\n",
  "Pieces: forwards, backwards, mirrored": "A = L S R R S\nmain = A A' ~A (A ~A)*2\n"
};
  const $ = (id) => document.getElementById(id);
  const box = $('program'), mirror = $('mirror'), canvas = $('view'), ctx = canvas.getContext('2d'), over = $('over'), octx = over.getContext('2d');
  const COLOURS = ['#2f9e6e', '#d9822b', '#4a78d0', '#c2478a', '#8a6fd1', '#3aa7b8', '#b8a12e', '#d2553f'];
  const S3 = Math.sqrt(3);

  let run = null;      // expand()'s result, with path: walk() and distinct: how many different hexagons
  let shown = 0;       // hexagons drawn so far
  let view = null;     // { k, ox, oy }: canvas pixels per hexagon and where hexagon (0, 0) is
  let hover = null;    // drawnBy() for the character under the mouse
  let hoverAt = -1;    // that character's offset in the program
  let stale = false;   // the box has been edited since `run` was made
  let mouse = null;    // where the mouse is while over the box
  let playing = false;
  let last = 0;

  const encode = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const decode = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));

  // centre of hexagon (q, r), flat distance 1 between neighbours; heading 0 points right
  const X = (q, r) => q + r / 2, Y = (q, r) => -r * S3 / 2;
  // the step a heading makes, on the canvas (y down)
  const DX = [0, 1, 2, 3, 4, 5].map((d) => Math.cos(d * Math.PI / 3)), DY = [0, 1, 2, 3, 4, 5].map((d) => -Math.sin(d * Math.PI / 3));
  // handle length of the strand's curve for a turn of 0, 60 or 120 degrees: 0.4 of the distance between the
  // two edge midpoints, at most 0.6 of a hexagon side
  const HANDLE = [0, 1, 2].map((t) => Math.min(0.6 / S3, 0.4 * Math.cos(t * Math.PI / 6)));

  function setProgram(text) {
    box.value = text;
    mirror.textContent = text + '\n';
  }

  function compile() {
    try {
      const e = expand(parse(box.value));
      const path = walk(e.turns), cells = new Set();
      for (let j = 0; j < e.turns.length; j++) cells.add(path.q[j] * 100003 + path.r[j]);
      run = { ...e, path, distinct: cells.size };
      $('error').textContent = '';
    } catch (err) {
      run = null;
      $('error').textContent = err.message;
    }
    shown = run ? run.turns.length : 0;
    playing = false;
    $('play').textContent = 'Play';
    stale = false;
    hover = null; hoverAt = -1;
    draw();
    showHover();
    if (mouse) pointAt(charUnder(mouse.x, mouse.y));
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

  function hexPath(c, cx, cy, k) {
    const rad = k / S3;
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 6 + i * Math.PI / 3;
      const x = cx + rad * Math.cos(a), y = cy + rad * Math.sin(a);
      if (i) c.lineTo(x, y); else c.moveTo(x, y);
    }
    c.closePath();
  }

  function sizeTo(c) {
    const dpr = window.devicePixelRatio || 1;
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  }

  function draw() {
    const dpr = window.devicePixelRatio || 1;
    sizeTo(canvas);
    const w = canvas.width, h = canvas.height;
    const css = getComputedStyle(document.documentElement);
    ctx.fillStyle = css.getPropertyValue('--bg');
    ctx.fillRect(0, 0, w, h);
    if (!run) { $('status').textContent = ''; view = null; return; }
    const { q, r } = run.path, hd = run.path.h, n = run.turns.length;
    const was = view;
    view = fit();
    const { k, ox, oy } = view;
    const px = (i) => ox + k * X(q[i], r[i]), py = (i) => oy + k * Y(q[i], r[i]);
    const upTo = Math.min(shown, n);
    // hexagons, coloured by the piece of main they belong to
    if (k > 3) {
      ctx.globalAlpha = Number(css.getPropertyValue('--fill')) || 0.45;
      for (let i = 0; i < upTo; i++) {
        ctx.fillStyle = COLOURS[run.piece[i] % COLOURS.length];
        ctx.beginPath();
        hexPath(ctx, px(i), py(i), k);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    // their outlines
    if (k > 10 * dpr) {
      ctx.strokeStyle = css.getPropertyValue('--bg');
      ctx.lineWidth = dpr;
      ctx.beginPath();
      for (let i = 0; i < upTo; i++) hexPath(ctx, px(i), py(i), k);
      ctx.stroke();
    }
    // the strand, one stroke per piece. In each hexagon it runs from the middle of the edge it came in by to the
    // middle of the edge it leaves by, square to both, so it carries on smoothly into the next hexagon.
    ctx.lineWidth = Math.max(1, Math.min(2.5 * dpr, k * 0.18));
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const half = k / 2;
    let i = 0;
    while (i < upTo) {
      const p = run.piece[i];
      ctx.strokeStyle = k > 3 ? css.getPropertyValue('--path') : COLOURS[p % COLOURS.length];
      ctx.beginPath();
      ctx.moveTo(px(i) - half * DX[hd[i]], py(i) - half * DY[hd[i]]);
      for (; i < upTo && run.piece[i] === p; i++) {
        const a = hd[i], b = hd[i + 1], cx = px(i), cy = py(i);
        const x1 = cx + half * DX[b], y1 = cy + half * DY[b];
        if (a === b || k <= 3) { ctx.lineTo(x1, y1); continue; }
        const d = k * HANDLE[Math.abs(run.turns[i])];
        ctx.bezierCurveTo(cx + (d - half) * DX[a], cy + (d - half) * DY[a], x1 - d * DX[b], y1 - d * DY[b], x1, y1);
      }
      ctx.stroke();
    }
    // the turtle, at the end of the strand: on the edge it is about to cross
    const a = -hd[upTo] * Math.PI / 3;
    ctx.fillStyle = css.getPropertyValue('--accent');
    ctx.beginPath();
    const tx = px(upTo) - half * DX[hd[upTo]], ty = py(upTo) - half * DY[hd[upTo]], s = Math.max(5 * dpr, k * 0.35);
    ctx.moveTo(tx + s * Math.cos(a), ty + s * Math.sin(a));
    ctx.lineTo(tx + s * 0.6 * Math.cos(a + 2.5), ty + s * 0.6 * Math.sin(a + 2.5));
    ctx.lineTo(tx + s * 0.6 * Math.cos(a - 2.5), ty + s * 0.6 * Math.sin(a - 2.5));
    ctx.closePath();
    ctx.fill();
    const piece = upTo < n ? run.labels[run.piece[upTo]] : null;
    $('status').textContent = `${upTo.toLocaleString()} of ${n.toLocaleString()} hexagons · ${run.distinct.toLocaleString()} distinct · ${run.path.closed ? 'closes' : 'does not close'}${piece ? ` · in ${piece}` : ''}`;
    if (hover && (!was || was.k !== k || was.ox !== ox || was.oy !== oy)) showHover();
  }

  // Hovering. The hexagons drawn by what is under the mouse stay as they are and the rest of the drawing is
  // dimmed, on a canvas of its own so that moving the mouse never redraws the drawing.
  function showHover() {
    sizeTo(over);
    const w = over.width, h = over.height;
    octx.clearRect(0, 0, w, h);
    for (const m of mirror.querySelectorAll('i')) m.remove();
    if (!hover || !run || !view) return;
    const { q, r } = run.path, { k, ox, oy } = view, rs = hover.ranges;
    const css = getComputedStyle(document.documentElement);
    octx.globalAlpha = Number(css.getPropertyValue('--veil')) || 0.75;
    octx.fillStyle = css.getPropertyValue('--bg');
    octx.fillRect(0, 0, w, h);
    octx.globalAlpha = 1;
    if (k > 3) {
      octx.globalCompositeOperation = 'destination-out';
      octx.beginPath();
      let inPath = 0;
      for (let j = 0; j < rs.length; j += 2) {
        for (let i = rs[j]; i < rs[j + 1]; i++) {
          hexPath(octx, ox + k * X(q[i], r[i]), oy + k * Y(q[i], r[i]), k);
          if (++inPath === 2000) { octx.fill(); octx.beginPath(); inPath = 0; }
        }
      }
      octx.fill();
      octx.globalCompositeOperation = 'source-over';
    } else {
      // hexagons no bigger than a few pixels: clear their pixels directly
      const img = octx.getImageData(0, 0, w, h), data = img.data, side = Math.max(1, Math.ceil(k));
      for (let j = 0; j < rs.length; j += 2) {
        for (let i = rs[j]; i < rs[j + 1]; i++) {
          const x0 = Math.round(ox + k * X(q[i], r[i]) - side / 2), y0 = Math.round(oy + k * Y(q[i], r[i]) - side / 2);
          for (let y = Math.max(0, y0); y < Math.min(h, y0 + side); y++) {
            for (let x = Math.max(0, x0); x < Math.min(w, x0 + side); x++) data[(y * w + x) * 4 + 3] = 0;
          }
        }
      }
      octx.putImageData(img, 0, 0);
    }
    // and the letter or name itself, in the box
    const text = mirror.firstChild, at = mirror.getBoundingClientRect(), range = document.createRange();
    range.setStart(text, hover.from);
    range.setEnd(text, hover.to);
    for (const c of range.getClientRects()) {
      const m = document.createElement('i');
      m.style.cssText = `left:${c.left - at.left + mirror.scrollLeft}px;top:${c.top - at.top + mirror.scrollTop}px;width:${c.width}px;height:${c.height}px`;
      mirror.append(m);
    }
  }

  /** Hover the character at this offset of the program; -1 for none. */
  function pointAt(offset) {
    if (stale || !run) offset = -1;
    if (offset === hoverAt) return;
    hoverAt = offset;
    const next = offset < 0 ? null : drawnBy(run, offset);
    if (!next && !hover) return;
    hover = next;
    showHover();
  }

  /** Lays the mirror over the text area of the box. */
  function placeMirror() {
    const st = mirror.style;
    st.left = box.offsetLeft + box.clientLeft + 'px';
    st.top = box.offsetTop + box.clientTop + 'px';
    st.width = box.clientWidth + 'px';
    st.height = box.clientHeight + 'px';
    mirror.scrollTop = box.scrollTop;
    mirror.scrollLeft = box.scrollLeft;
  }

  /** The offset of the character of the program under a point of the window, or -1. */
  function charUnder(x, y) {
    placeMirror();
    mirror.style.pointerEvents = 'auto';   // only while asking, so the box keeps every mouse event
    let node = null, o = 0;
    if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(x, y); if (p) { node = p.offsetNode; o = p.offset; } }
    else { const p = document.caretRangeFromPoint(x, y); if (p) { node = p.startContainer; o = p.startOffset; } }
    mirror.style.pointerEvents = '';
    if (!node || node !== mirror.firstChild) return -1;
    // the caret is between two characters: take the one whose box holds the point, give or take the gap between lines
    const range = document.createRange();
    for (const c of [o - 1, o]) {
      if (c < 0 || c >= box.value.length) continue;
      range.setStart(node, c);
      range.setEnd(node, c + 1);
      for (const b of range.getClientRects()) if (x >= b.left && x < b.right && y >= b.top - 3 && y < b.bottom + 3) return c;
    }
    return -1;
  }

  /** The offset of the letter that drew the hexagon under a point of the window (its latest pass), or -1. */
  function letterUnder(x, y) {
    if (!run || !view) return -1;
    const dpr = window.devicePixelRatio || 1, at = canvas.getBoundingClientRect();
    const wx = ((x - at.left) * dpr - view.ox) / view.k, wy = ((y - at.top) * dpr - view.oy) / view.k;
    // nearest hexagon: round in cube coordinates
    const fr = -wy * 2 / S3, fq = wx - fr / 2;
    let cq = Math.round(fq), cr = Math.round(fr);
    const cs = Math.round(-fq - fr), dq = Math.abs(cq - fq), dr = Math.abs(cr - fr), ds = Math.abs(cs + fq + fr);
    if (dq > dr && dq > ds) cq = -cr - cs; else if (dr > ds) cr = -cq - cs;
    const { q, r } = run.path;
    for (let i = run.turns.length - 1; i >= 0; i--) if (q[i] === cq && r[i] === cr) return run.src[i];
    return -1;
  }

  let waiting = null;
  const soon = (fn) => { if (!waiting) requestAnimationFrame(() => { const f = waiting; waiting = null; f(); }); waiting = fn; };
  box.onmousemove = (e) => { mouse = { x: e.clientX, y: e.clientY }; soon(() => { if (mouse) pointAt(charUnder(mouse.x, mouse.y)); }); };
  box.onmouseleave = () => { mouse = null; soon(() => pointAt(-1)); };
  box.onscroll = () => { placeMirror(); if (mouse) soon(() => { if (mouse) pointAt(charUnder(mouse.x, mouse.y)); }); };
  new ResizeObserver(placeMirror).observe(box);
  canvas.onmousemove = (e) => { const x = e.clientX, y = e.clientY; soon(() => pointAt(letterUnder(x, y))); };
  canvas.onmouseleave = () => soon(() => pointAt(-1));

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
  $('examples').onchange = (e) => { if (e.target.value) { setProgram(EXAMPLES[e.target.value]); compile(); } e.target.value = ''; };
  let timer = 0;
  box.oninput = () => { mirror.textContent = box.value + '\n'; stale = true; pointAt(-1); clearTimeout(timer); timer = setTimeout(compile, 250); };
  window.onresize = draw;
  window.onhashchange = load;

  function load() {
    let text = null;
    if (location.hash.length > 1) { try { text = decode(location.hash.slice(1)); } catch { text = null; } }
    setProgram(text ?? EXAMPLES[Object.keys(EXAMPLES)[0]]);
    compile();
  }
  load();
})();
