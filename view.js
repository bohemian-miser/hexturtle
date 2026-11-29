/**
 * The view of a drawing on a grid of hexagons: the camera, which hexagons are in sight, and the mouse,
 * touch and keys that move the camera. hexturtle and hexmachine each carry a copy of this file.
 *
 * Hexagon (q, r) has its centre at (q + r / 2, -r * √3 / 2), so neighbours are 1 apart. The camera is
 * { k, x, y }: the point (wx, wy) of the drawing is at (wx * k + x, wy * k + y) on the canvas, in CSS pixels.
 *
 * Everything above attach() is free of the DOM and also loads in Node.
 */
(function (root) {
  const S3 = Math.sqrt(3);
  const PAD = 1.2;       // hexagons of margin round a fitted drawing
  const BUTTON = 1.25;   // what one press of + or − multiplies the scale by
  const SLOW = 50;       // ms; a drawing that takes longer than this to paint is moved as a picture while a gesture lasts
  const SETTLE = 120;    // ms after the last move of such a gesture before the drawing is painted again

  const hexX = (q, r) => q + r / 2, hexY = (q, r) => -r * S3 / 2;

  /** The hexagon that holds a point of the drawing. */
  function hexAt(wx, wy) {
    // nearest hexagon: round in cube coordinates
    const fr = -wy * 2 / S3, fq = wx - fr / 2;
    let q = Math.round(fq), r = Math.round(fr);
    const s = Math.round(-fq - fr), dq = Math.abs(q - fq), dr = Math.abs(r - fr), ds = Math.abs(s + fq + fr);
    if (dq > dr && dq > ds) q = -r - s; else if (dr > ds) r = -q - s;
    return { q, r };
  }

  /** The box round the centres of the first `count` hexagons: { x0, y0, x1, y1 }, or null for none. */
  function bounds(q, r, count) {
    if (!count) return null;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < count; i++) {
      const x = hexX(q[i], r[i]), y = hexY(q[i], r[i]);
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    return { x0, y0, x1, y1 };
  }

  /** The camera that shows the whole box, centred, in a canvas of w by h. */
  function fit(box, w, h) {
    const k = Math.min(w / (box.x1 - box.x0 + 2 * PAD), h / (box.y1 - box.y0 + 2 * PAD));
    return { k, x: w / 2 - k * (box.x0 + box.x1) / 2, y: h / 2 - k * (box.y0 + box.y1) / 2 };
  }

  /** How far the scale may go: out to the drawing a quarter of its fitted size, in to three hexagons across. */
  function limits(box, w, h) {
    const k = fit(box, w, h).k;
    return { min: k / 4, max: Math.max(k, Math.min(w, h) / 3) };
  }

  const clamp = (k, lim) => Math.max(lim.min, Math.min(lim.max, k));

  /** The camera at scale k that leaves the drawing where it is at the canvas point (px, py). */
  function zoomAbout(cam, px, py, k) {
    const f = k / cam.k;
    return { k, x: px - (px - cam.x) * f, y: py - (py - cam.y) * f };
  }

  /** What a wheel event multiplies the scale by. `pinch` is a trackpad pinch, which arrives as a wheel with ctrl held. */
  function wheelFactor(deltaY, deltaMode, pinch) {
    const pixels = deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? 400 : 1);
    // at most 600 pixels an event, so one fling does not cross the whole range
    return Math.exp(-Math.max(-600, Math.min(600, pixels)) * (pinch ? 0.01 : 0.0015));
  }

  /**
   * Two fingers that started at a0 and b0 with the camera at `cam` and are now at a1 and b1: the drawing
   * under the point midway between them stays under it, and the scale follows the distance between them.
   */
  function pinch(cam, a0, b0, a1, b1, lim) {
    const d0 = Math.hypot(b0.x - a0.x, b0.y - a0.y), d1 = Math.hypot(b1.x - a1.x, b1.y - a1.y);
    const k = clamp(cam.k * (d0 > 1e-6 ? d1 / d0 : 1), lim);
    const wx = ((a0.x + b0.x) / 2 - cam.x) / cam.k, wy = ((a0.y + b0.y) / 2 - cam.y) / cam.k;
    return { k, x: (a1.x + b1.x) / 2 - wx * k, y: (a1.y + b1.y) / 2 - wy * k };
  }

  /** The camera after the canvas changes from w0 by h0 to w1 by h1: the same scale and the same point in the middle. */
  function resized(cam, w0, h0, w1, h1) {
    return { k: cam.k, x: cam.x + (w1 - w0) / 2, y: cam.y + (h1 - h0) / 2 };
  }

  /** The camera moved, if it must be, so the point (wx, wy) of the drawing is not in the outer sixth of the canvas. */
  function keepInSight(cam, w, h, wx, wy) {
    const px = wx * cam.k + cam.x, py = wy * cam.k + cam.y, m = Math.min(w, h) / 6;
    if (px >= m && px <= w - m && py >= m && py <= h - m) return cam;
    return { k: cam.k, x: w / 2 - wx * cam.k, y: h / 2 - wy * cam.k };
  }

  /**
   * Where the first n hexagons of a walk are, sorted into the squares of a grid.
   *   visible(x0, y0, x1, y1, upTo)  fills `list` with the hexagons before `upTo` whose centres are in or near
   *                                  that box of the drawing, in the order they were drawn, and returns how many
   *   lastAt(q, r)                   the last hexagon drawn at (q, r), or -1
   */
  function index(q, r, n) {
    const b = bounds(q, r, n) || { x0: 0, y0: 0, x1: 0, y1: 0 };
    const wide = b.x1 - b.x0, high = b.y1 - b.y0;
    // squares that hold about eight hexagons each where the drawing is dense, and never more than 4 million of them
    let size = Math.max(2, Math.sqrt((wide + 1) * (high + 1) / (n / 8 + 1)));
    while ((Math.floor(wide / size) + 1) * (Math.floor(high / size) + 1) > 1 << 22) size *= 2;
    const cols = Math.floor(wide / size) + 1, rows = Math.floor(high / size) + 1;
    const col = (x) => Math.floor((x - b.x0) / size), row = (y) => Math.floor((y - b.y0) / size);
    // items[start[s] .. start[s + 1]) are the hexagons of square s, in the order they were drawn
    const start = new Int32Array(cols * rows + 1), items = new Int32Array(n);
    for (let i = 0; i < n; i++) start[row(hexY(q[i], r[i])) * cols + col(hexX(q[i], r[i])) + 1]++;
    for (let s = 0; s < cols * rows; s++) start[s + 1] += start[s];
    const next = start.slice(0, cols * rows);
    for (let i = 0; i < n; i++) items[next[row(hexY(q[i], r[i])) * cols + col(hexX(q[i], r[i]))]++] = i;

    const ix = { list: new Int32Array(0), visible, lastAt };

    function visible(x0, y0, x1, y1, upTo) {
      upTo = Math.min(upTo, n);
      if (x1 < b.x0 || x0 > b.x1 || y1 < b.y0 || y0 > b.y1 || upTo <= 0) return 0;
      if (ix.list.length < n) ix.list = new Int32Array(n);
      const list = ix.list;
      let count = 0;
      if (x0 <= b.x0 && x1 >= b.x1 && y0 <= b.y0 && y1 >= b.y1) {
        for (; count < upTo; count++) list[count] = count;
        return count;
      }
      const c0 = Math.max(0, col(x0)), c1 = Math.min(cols - 1, col(x1)), r0 = Math.max(0, row(y0)), r1 = Math.min(rows - 1, row(y1));
      let held = 0;
      for (let s = r0; s <= r1; s++) held += start[s * cols + c1 + 1] - start[s * cols + c0];
      if (held > n / 4) {
        // most of the drawing is in sight: testing every hexagon in order is quicker than sorting
        for (let i = 0; i < upTo; i++) {
          const x = hexX(q[i], r[i]), y = hexY(q[i], r[i]);
          if (x >= x0 && x <= x1 && y >= y0 && y <= y1) list[count++] = i;
        }
        return count;
      }
      for (let s = r0; s <= r1; s++) {
        for (let j = start[s * cols + c0], end = start[s * cols + c1 + 1]; j < end; j++) if (items[j] < upTo) list[count++] = items[j];
      }
      list.subarray(0, count).sort();
      return count;
    }

    function lastAt(cq, cr) {
      const x = hexX(cq, cr), y = hexY(cq, cr);
      if (x < b.x0 || x > b.x1 || y < b.y0 || y > b.y1) return -1;
      const s = row(y) * cols + col(x);
      for (let j = start[s + 1] - 1; j >= start[s]; j--) if (q[items[j]] === cq && r[items[j]] === cr) return items[j];
      return -1;
    }

    return ix;
  }

  /** A colour written #rrggbb as one pixel of an ImageData seen through a Uint32Array, alpha 0..1. */
  function pixel(hex, alpha = 1) {
    const n = parseInt(hex.trim().slice(1), 16);
    return ((Math.round(alpha * 255) << 24) | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0;
  }

  /** The pixel of colour `hex` laid over colour `under` at this alpha. */
  function blend(hex, under, alpha) {
    const a = parseInt(hex.trim().slice(1), 16), b = parseInt(under.trim().slice(1), 16);
    const mix = (shift) => Math.round(((a >> shift) & 255) * alpha + ((b >> shift) & 255) * (1 - alpha));
    return ((255 << 24) | (mix(0) << 16) | (mix(8) << 8) | mix(16)) >>> 0;
  }

  /**
   * Sets the pixels of a hexagon k pixels across with its centre at (cx, cy), in `data`, a picture w by h with
   * one number a pixel. A pixel belongs to the hexagon that holds its centre, so neighbours neither overlap nor
   * leave gaps.
   */
  function fillHexagon(data, w, h, cx, cy, k, value) {
    const rad = k / S3, top = Math.max(0, Math.ceil(cy - rad - 0.5)), bottom = Math.min(h - 1, Math.ceil(cy + rad - 0.5) - 1);
    for (let y = top; y <= bottom; y++) {
      const dy = Math.abs(y + 0.5 - cy), half = dy <= rad / 2 ? k / 2 : (rad - dy) * S3;
      const from = Math.max(0, Math.ceil(cx - half - 0.5)), to = Math.min(w - 1, Math.ceil(cx + half - 0.5) - 1);
      if (from <= to) data.fill(value, y * w + from, y * w + to + 1);
    }
  }

  /**
   * Makes a canvas a view that can be panned and zoomed. opts:
   *   draw(view)   paints the canvas for view.cam
   *   moving(view) optional: called instead of draw while a slow drawing is being moved as a picture
   *   controls     an element whose buttons carry data-view="in", "out", "fit" or "follow"
   *
   * The view:
   *   cam          the camera
   *   w, h         the canvas in CSS pixels; s is how many canvas pixels one of them is
   *   moved        the user has moved the camera since the drawing was last fitted
   *   follow       the follow button is on
   *   frame(box, refit)   says where the drawing is; fits it if `refit`, or if the user has not moved the camera
   *   fit()        shows the whole drawing
   *   keep(wx, wy) brings a point of the drawing into sight
   *   at(x, y)     the point of the drawing under a point of the window
   *   draw()       paints now
   */
  function attach(canvas, opts) {
    const v = { cam: { k: 1, x: 0, y: 0 }, w: 0, h: 0, s: 1, moved: false, follow: false, frame, fit: fitNow, keep, at, draw };
    let box = null, lim = { min: 1e-6, max: 1e6 }, device = null, queued = false;
    let cost = 0;        // how long the last paint took, in ms
    let painted = null;  // the camera of the last paint
    let picture = null;  // { canvas, cam }: a copy of that paint, made when a gesture needs one
    let settle = 0;

    /** Sizes the canvas to its box on the page, and moves the camera if that box has changed. */
    function measure() {
      const rect = canvas.getBoundingClientRect(), w = rect.width, h = rect.height;
      if (!w || !h) return;
      const dpr = window.devicePixelRatio || 1;
      // the observer's count of device pixels when it has one for this size, since rounding w * dpr can be one
      // out; a browser emulating another screen reports a count that is far off, and that one is ignored
      const exact = device && device.w === w && device.h === h && Math.abs(device.pw - w * dpr) < 1 && Math.abs(device.ph - h * dpr) < 1;
      const pw = exact ? device.pw : Math.round(w * dpr), ph = exact ? device.ph : Math.round(h * dpr);
      if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
      if (w !== v.w || h !== v.h) {
        if (v.w && v.moved) v.cam = resized(v.cam, v.w, v.h, w, h);
        v.w = w; v.h = h;
        if (box) bound();
      }
      v.s = pw / w;
    }

    /** After the box or the canvas changes: the limits for them, and a camera inside the limits. */
    function bound() {
      lim = limits(box, v.w, v.h);
      if (!v.moved) v.cam = fit(box, v.w, v.h);
      else if (v.cam.k < lim.min || v.cam.k > lim.max) v.cam = zoomAbout(v.cam, v.w / 2, v.h / 2, clamp(v.cam.k, lim));
    }

    function frame(b, refit) {
      box = b;
      if (refit) v.moved = false;
      measure();
      if (box && v.w) bound();
    }

    function fitNow() {
      v.moved = false;
      if (box && v.w) bound();
      draw();
    }

    function keep(wx, wy) { v.cam = keepInSight(v.cam, v.w, v.h, wx, wy); }

    function at(x, y) {
      const rect = canvas.getBoundingClientRect();
      return { x: (x - rect.left - v.cam.x) / v.cam.k, y: (y - rect.top - v.cam.y) / v.cam.k };
    }

    function draw() {
      clearTimeout(settle);
      measure();
      if (!v.w) return;
      const t = performance.now();
      opts.draw(v);
      cost = performance.now() - t;
      painted = v.cam;
      picture = null;
    }

    /** Shows the last paint moved and scaled to where the camera is now, and paints properly once the gesture stops. */
    function slide() {
      if (!picture) {
        const copy = document.createElement('canvas');
        copy.width = canvas.width; copy.height = canvas.height;
        copy.getContext('2d').drawImage(canvas, 0, 0);
        picture = { canvas: copy, cam: painted };
      }
      const c = canvas.getContext('2d'), f = v.cam.k / picture.cam.k;
      c.clearRect(0, 0, canvas.width, canvas.height);
      c.drawImage(picture.canvas, (v.cam.x - picture.cam.x * f) * v.s, (v.cam.y - picture.cam.y * f) * v.s, canvas.width * f, canvas.height * f);
      if (opts.moving) opts.moving(v);
      clearTimeout(settle);
      settle = setTimeout(draw, SETTLE);
    }

    function redraw() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        if (cost > SLOW && painted && canvas.width) slide(); else draw();
      });
    }

    /** The user moves the camera. */
    function move(cam) {
      if (cam.k === v.cam.k && cam.x === v.cam.x && cam.y === v.cam.y) return;
      v.cam = cam;
      v.moved = true;
      redraw();
    }

    const zoomBy = (factor, px = v.w / 2, py = v.h / 2) => move(zoomAbout(v.cam, px, py, clamp(v.cam.k * factor, lim)));
    const local = (e) => { const rect = canvas.getBoundingClientRect(); return { x: e.clientX - rect.left, y: e.clientY - rect.top }; };

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const p = local(e);
      zoomBy(wheelFactor(e.deltaY, e.deltaMode, e.ctrlKey), p.x, p.y);
    }, { passive: false });

    // one pointer down drags; two pinch
    const pointers = new Map();
    let held = null;   // the camera and the pointers' places when the last pointer went down or up
    const hold = () => {
      held = { cam: v.cam, at: [...pointers.values()] };
      canvas.classList.toggle('panning', pointers.size > 0);
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      pointers.set(e.pointerId, local(e));
      try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer has already gone */ }
      hold();
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, local(e));
      const now = [...pointers.values()];
      if (now.length !== held.at.length) return;
      if (now.length >= 2) move(pinch(held.cam, held.at[0], held.at[1], now[0], now[1], lim));
      else move({ k: held.cam.k, x: held.cam.x + now[0].x - held.at[0].x, y: held.cam.y + now[0].y - held.at[0].y });
    });
    const up = (e) => { if (pointers.delete(e.pointerId)) hold(); };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);

    canvas.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === '+' || e.key === '=') zoomBy(BUTTON);
      else if (e.key === '-' || e.key === '_') zoomBy(1 / BUTTON);
      else if (e.key === '0') fitNow();
      else return;
      e.preventDefault();
    });

    if (opts.controls) {
      opts.controls.addEventListener('click', (e) => {
        const button = e.target.closest('[data-view]');
        if (!button) return;
        const what = button.dataset.view;
        if (what === 'in') zoomBy(BUTTON);
        else if (what === 'out') zoomBy(1 / BUTTON);
        else if (what === 'fit') fitNow();
        else if (what === 'follow') { v.follow = !v.follow; button.setAttribute('aria-pressed', v.follow); draw(); }
      });
    }

    const watch = new ResizeObserver((entries) => {
      const e = entries[0], d = e.devicePixelContentBoxSize && e.devicePixelContentBoxSize[0], rect = canvas.getBoundingClientRect();
      device = d ? { w: rect.width, h: rect.height, pw: d.inlineSize, ph: d.blockSize } : null;
      draw();
    });
    try { watch.observe(canvas, { box: 'device-pixel-content-box' }); } catch { watch.observe(canvas); }

    return v;
  }

  const api = { PAD, hexX, hexY, hexAt, bounds, fit, limits, clamp, zoomAbout, wheelFactor, pinch, resized, keepInSight, index, pixel, blend, fillHexagon, attach };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.hexview = api;
})(typeof self !== 'undefined' ? self : this);
