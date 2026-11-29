/* The page: program box, canvas, playback, links. */
(function () {
  const { parse, expand, walk, drawnBy } = hexturtle;
  const { hexAt, pixel, blend, fillHexagon } = hexview;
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
  const VECTOR = 6000;    // at most this many hexagons are drawn as shapes; more are drawn by setting pixels

  let run = null;      // expand()'s result, with path: walk(), distinct: how many different hexagons,
                       // index: hexview.index() of the path, tint: which of COLOURS each hexagon has
  let shown = 0;       // hexagons drawn so far
  let followed = -1;   // where the turtle was when the view last followed it
  let following = false;
  let pixels = null;   // pixelsFor() the canvas, and for the hover canvas
  let veilPixels = null;
  let veiled = '';     // camera() when the hover canvas was last drawn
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

  // while a slow drawing is being moved as a picture the hover canvas is blank; the next draw() fills it again
  const view = hexview.attach(canvas, { draw, moving: () => { octx.clearRect(0, 0, over.width, over.height); veiled = ''; }, controls: $('zoom') });

  function setProgram(text) {
    box.value = text;
    mirror.textContent = text + '\n';
  }

  /** Runs the program in the box. `refit` shows the whole drawing; without it the view stays where the user has put it. */
  function compile(refit) {
    try {
      const e = expand(parse(box.value));
      const n = e.turns.length, path = walk(e.turns), cells = new Set();
      for (let j = 0; j < n; j++) cells.add(path.q[j] * 100003 + path.r[j]);
      run = { ...e, path, distinct: cells.size, index: hexview.index(path.q, path.r, n), tint: Uint8Array.from(e.piece, (p) => p % COLOURS.length) };
      view.frame(hexview.bounds(path.q, path.r, n + 1), refit);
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
    view.draw();
    showHover();
    if (mouse) pointAt(charUnder(mouse.x, mouse.y));
  }

  // the corners of a hexagon 1 across, from its centre
  const CX = [0, 1, 2, 3, 4, 5].map((i) => Math.cos(Math.PI / 6 + i * Math.PI / 3) / S3), CY = [0, 1, 2, 3, 4, 5].map((i) => Math.sin(Math.PI / 6 + i * Math.PI / 3) / S3);

  function hexPath(c, cx, cy, k) {
    c.moveTo(cx + k * CX[0], cy + k * CY[0]);
    for (let i = 1; i < 6; i++) c.lineTo(cx + k * CX[i], cy + k * CY[i]);
    c.closePath();
  }

  /** A picture the size of the canvas to set pixels in: { img, data }, data being one number a pixel. Kept between frames. */
  function pixelsFor(c, kept) {
    if (!kept || kept.img.width !== c.width || kept.img.height !== c.height) {
      const img = c.getContext('2d').createImageData(c.width, c.height);
      kept = { img, data: new Uint32Array(img.data.buffer) };
    }
    return kept;
  }

  function draw() {
    const w = canvas.width, h = canvas.height, s = view.s;
    const css = getComputedStyle(document.documentElement), bg = css.getPropertyValue('--bg');
    if (!run) { ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h); $('status').textContent = ''; return; }
    const { q, r } = run.path, hd = run.path.h, n = run.turns.length, tint = run.tint;
    const upTo = Math.min(shown, n);
    if (view.follow && (upTo !== followed || !following)) view.keep(X(q[upTo], r[upTo]), Y(q[upTo], r[upTo]));
    followed = upTo; following = view.follow;
    // canvas pixels per hexagon, and where hexagon (0, 0) is
    const k = view.cam.k * s, ox = view.cam.x * s, oy = view.cam.y * s, half = k / 2;
    const px = (i) => ox + k * X(q[i], r[i]), py = (i) => oy + k * Y(q[i], r[i]);
    // the hexagons in sight, and one more all round, in the order they were drawn
    const count = run.index.visible(-ox / k - 1, -oy / k - 1, (w - ox) / k + 1, (h - oy) / k + 1, upTo), vis = run.index.list;
    const alpha = Number(css.getPropertyValue('--fill')) || 0.45;
    if (k > 3 && count <= VECTOR) {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      // hexagons, coloured by the piece of main they belong to
      ctx.globalAlpha = alpha;
      for (let j = 0; j < count; j++) {
        const i = vis[j];
        ctx.fillStyle = COLOURS[tint[i]];
        ctx.beginPath();
        hexPath(ctx, px(i), py(i), k);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      // their outlines
      if (k > 10 * s) {
        ctx.strokeStyle = bg;
        ctx.lineWidth = s;
        for (let j = 0; j < count;) {
          ctx.beginPath();
          for (const end = Math.min(count, j + 200); j < end; j++) hexPath(ctx, px(vis[j]), py(vis[j]), k);
          ctx.stroke();
        }
      }
      // the strand. In each hexagon it runs from the middle of the edge it came in by to the middle of the edge
      // it leaves by, square to both, so it carries on smoothly into the next hexagon.
      ctx.strokeStyle = css.getPropertyValue('--path');
      ctx.lineWidth = Math.max(1, Math.min(2.5 * s, k * 0.18));
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      let before = -2, open = 0;
      for (let j = 0; j < count; j++) {
        const i = vis[j], a = hd[i], b = hd[i + 1], cx = px(i), cy = py(i);
        if (i !== before + 1 || open === 200) {
          if (open) ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(cx - half * DX[a], cy - half * DY[a]);
          open = 0;
        }
        before = i; open++;
        const x1 = cx + half * DX[b], y1 = cy + half * DY[b];
        if (a === b) { ctx.lineTo(x1, y1); continue; }
        const d = k * HANDLE[Math.abs(run.turns[i])];
        ctx.bezierCurveTo(cx + (d - half) * DX[a], cy + (d - half) * DY[a], x1 - d * DX[b], y1 - d * DY[b], x1, y1);
      }
      if (open) ctx.stroke();
    } else {
      // hexagons too small, or too many, to draw as shapes: set their pixels. Flat hexagons while they are more
      // than 3 pixels across, with the strand one pixel wide; smaller than that the strand alone, in the
      // piece's colour, down to one pixel a hexagon.
      const { img, data } = pixels = pixelsFor(canvas, pixels);
      data.fill(pixel(bg));
      const big = k > 3, ink = pixel(css.getPropertyValue('--path')), plain = COLOURS.map((c) => pixel(c));
      if (big) {
        const flat = COLOURS.map((c) => blend(c, bg, alpha));
        for (let j = 0; j < count; j++) fillHexagon(data, w, h, px(vis[j]), py(vis[j]), k, flat[tint[vis[j]]]);
      }
      // the strand's pixels: along the straight line from the edge it comes in by towards the edge it leaves by.
      // The next hexagon starts where this one stops.
      const steps = Math.ceil(k);
      for (let j = 0; j < count; j++) {
        const i = vis[j], cx = px(i), cy = py(i), colour = big ? ink : plain[tint[i]];
        if (k < 1) {
          const x = Math.round(cx), y = Math.round(cy);
          if (x >= 0 && x < w && y >= 0 && y < h) data[y * w + x] = colour;
          continue;
        }
        const x0 = cx - half * DX[hd[i]], y0 = cy - half * DY[hd[i]], dx = (cx + half * DX[hd[i + 1]] - x0) / steps, dy = (cy + half * DY[hd[i + 1]] - y0) / steps;
        for (let t = 0; t < steps; t++) {
          const x = Math.round(x0 + dx * t), y = Math.round(y0 + dy * t);
          if (x >= 0 && x < w && y >= 0 && y < h) data[y * w + x] = colour;
        }
      }
      ctx.putImageData(img, 0, 0);
    }
    // the turtle, at the end of the strand: on the edge it is about to cross
    const a = -hd[upTo] * Math.PI / 3;
    ctx.fillStyle = css.getPropertyValue('--accent');
    ctx.beginPath();
    const tx = px(upTo) - half * DX[hd[upTo]], ty = py(upTo) - half * DY[hd[upTo]], size = Math.max(5 * s, k * 0.35);
    ctx.moveTo(tx + size * Math.cos(a), ty + size * Math.sin(a));
    ctx.lineTo(tx + size * 0.6 * Math.cos(a + 2.5), ty + size * 0.6 * Math.sin(a + 2.5));
    ctx.lineTo(tx + size * 0.6 * Math.cos(a - 2.5), ty + size * 0.6 * Math.sin(a - 2.5));
    ctx.closePath();
    ctx.fill();
    const piece = upTo < n ? run.labels[run.piece[upTo]] : null;
    $('status').textContent = `${upTo.toLocaleString()} of ${n.toLocaleString()} hexagons · ${run.distinct.toLocaleString()} distinct · ${run.path.closed ? 'closes' : 'does not close'}${piece ? ` · in ${piece}` : ''}`;
    if (hover && veiled !== camera()) showHover();
  }

  /** The camera and the canvas size as one string, to tell when the hover canvas is out of date. */
  const camera = () => `${view.cam.k} ${view.cam.x} ${view.cam.y} ${canvas.width} ${canvas.height}`;

  // Hovering. The hexagons drawn by what is under the mouse stay as they are and the rest of the drawing is
  // dimmed, on a canvas of its own so that moving the mouse never redraws the drawing.
  function showHover() {
    if (over.width !== canvas.width || over.height !== canvas.height) { over.width = canvas.width; over.height = canvas.height; }
    const w = over.width, h = over.height;
    octx.clearRect(0, 0, w, h);
    for (const m of mirror.querySelectorAll('i')) m.remove();
    veiled = camera();
    if (!hover || !run) return;
    const { q, r } = run.path, rs = hover.ranges;
    const k = view.cam.k * view.s, ox = view.cam.x * view.s, oy = view.cam.y * view.s;
    const css = getComputedStyle(document.documentElement), bg = css.getPropertyValue('--bg'), veil = Number(css.getPropertyValue('--veil')) || 0.75;
    // calls fn(x, y) with the centre on the canvas of each of the hovered hexagons that is in sight
    const each = (fn) => {
      for (let j = 0; j < rs.length; j += 2) {
        for (let i = rs[j]; i < rs[j + 1]; i++) {
          const x = ox + k * X(q[i], r[i]), y = oy + k * Y(q[i], r[i]);
          if (x > -k && x < w + k && y > -k && y < h + k) fn(x, y);
        }
      }
    };
    let count = 0;
    each(() => { count++; });
    if (k > 3 && count <= VECTOR) {
      octx.globalAlpha = veil;
      octx.fillStyle = bg;
      octx.fillRect(0, 0, w, h);
      octx.globalAlpha = 1;
      octx.globalCompositeOperation = 'destination-out';
      octx.beginPath();
      let inPath = 0;
      each((x, y) => {
        hexPath(octx, x, y, k);
        if (++inPath === 200) { octx.fill(); octx.beginPath(); inPath = 0; }
      });
      octx.fill();
      octx.globalCompositeOperation = 'source-over';
    } else {
      // as in draw(): clear their pixels
      const { img, data } = veilPixels = pixelsFor(over, veilPixels);
      data.fill(pixel(bg, veil));
      if (k > 3) each((x, y) => fillHexagon(data, w, h, x, y, k, 0));
      else {
        const side = Math.max(1, Math.ceil(k));
        each((x, y) => {
          const x0 = Math.max(0, Math.round(x - side / 2)), y0 = Math.max(0, Math.round(y - side / 2)), x1 = Math.min(w, x0 + side);
          for (let yy = y0; yy < Math.min(h, y0 + side); yy++) data.fill(0, yy * w + x0, yy * w + x1);
        });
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
    if (!run) return -1;
    const p = view.at(x, y), cell = hexAt(p.x, p.y), i = run.index.lastAt(cell.q, cell.r);
    return i < 0 ? -1 : run.src[i];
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
    if ((t - last) / 1000 * rate >= 1) { shown = Math.min(run.turns.length, shown + add); last = t; view.draw(); }
    if (shown >= run.turns.length) { playing = false; $('play').textContent = 'Play'; return; }
    requestAnimationFrame(tick);
  }

  $('play').onclick = () => {
    if (!run) return;
    playing = !playing;
    $('play').textContent = playing ? 'Pause' : 'Play';
    if (playing) { if (shown >= run.turns.length) shown = 0; last = performance.now(); requestAnimationFrame(tick); }
  };
  $('step').onclick = () => { if (run) { playing = false; $('play').textContent = 'Play'; shown = shown >= run.turns.length ? 1 : shown + 1; view.draw(); } };
  $('end').onclick = () => { if (run) { playing = false; $('play').textContent = 'Play'; shown = run.turns.length; view.draw(); } };
  $('reset').onclick = () => { playing = false; $('play').textContent = 'Play'; shown = 0; view.draw(); };
  $('share').onclick = async () => {
    location.hash = encode(box.value);
    try { await navigator.clipboard.writeText(location.href); $('share').textContent = 'Copied'; } catch { $('share').textContent = 'Link is in the address bar'; }
    setTimeout(() => { $('share').textContent = 'Copy link'; }, 1500);
  };
  for (const name of Object.keys(EXAMPLES)) $('examples').add(new Option(name, name));
  $('examples').onchange = (e) => { if (e.target.value) { setProgram(EXAMPLES[e.target.value]); compile(true); } e.target.value = ''; };
  let timer = 0;
  box.oninput = () => { mirror.textContent = box.value + '\n'; stale = true; pointAt(-1); clearTimeout(timer); timer = setTimeout(compile, 250); };
  matchMedia('(prefers-color-scheme: dark)').onchange = () => { view.draw(); showHover(); };
  window.onhashchange = load;

  function load() {
    let text = null;
    if (location.hash.length > 1) { try { text = decode(location.hash.slice(1)); } catch { text = null; } }
    setProgram(text ?? EXAMPLES[Object.keys(EXAMPLES)[0]]);
    compile(true);
  }
  load();
})();
