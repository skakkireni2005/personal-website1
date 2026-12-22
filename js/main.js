/*
 * The graph: layout, camera, rendering, interaction and the side panel.
 * Plain script (no modules, no build step) so index.html also works from disk.
 *
 * Layout is radial and deterministic, so nothing overlaps and no lines cross:
 *   - You are at the center. Each branch owns a wedge of the circle, sized by how many
 *     entries it holds, and each depth sits on its own ring.
 *   - A line from a node to its child stays inside that node's wedge, and the rings are spaced
 *     so a line never dips back inside its parent's ring. Wedges don't overlap, so lines can't cross.
 *   - Labels are placed afterwards, each at the first spot that touches no circle, line or other
 *     label. If one can't fit, the whole graph is spaced out a little and laid out again.
 * Skills are not drawn: they live in the panel, and opening one highlights where it's used.
 *
 * There are two graphs, both built from js/data.js:
 *   - 2D: the tree above, flat, no crossings.
 *   - 3D (build3D): the same nodes, filled in with extra lines until every region is a triangle
 *     and closed up across the back, drawn on an abstract closed surface (one lobe per category).
 *     Every node connects to its neighbours all the way round; V - E + F = 2.
 */
(function () {
  "use strict";

  const FONT = '"IBM Plex Sans", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const graphCanvas = document.getElementById("graph");
  const ctx = graphCanvas.getContext("2d");
  const field = window.DotField(document.getElementById("field"));
  const panel = document.getElementById("panel");
  const outlineEl = document.getElementById("outline");

  // ------------------------------------------------------------------ data
  const byId = new Map();
  function make(src, extra) {
    const n = Object.assign({}, src, extra, {
      parentNode: null, children: [], depth: 0, level: "item", side: null,
      skillList: [], usedBy: [],
      x: 0, y: 0, ang: 0, dx: 0, dy: 0, ox: 0, oy: 0, ovx: 0, ovy: 0, w: 0, label0: null,
      appear: reduceMotion ? 1 : 0, focus: 1, hover: 0, mark: 0, delay: 0,
    });
    byId.set(n.id, n);
    return n;
  }
  const nodes = window.GRAPH.nodes.map((s) => make(s));
  const skills = (window.GRAPH.skills || []).map((s) => make(s, { isSkill: true }));
  const root = nodes[0];

  for (const n of nodes) {
    if (n === root) continue;
    const p = byId.get(n.parent);
    if (!p || p.isSkill) { console.warn("Unknown parent for", n.id); continue; }
    n.parentNode = p; p.children.push(n);
  }
  (function setDepth(n, d, side) {
    n.depth = d; n.side = side;
    n.level = d === 0 ? "root" : d === 1 ? "hub" : n.children.length ? "category" : "item";
    n.children.forEach((c) => setDepth(c, d + 1, d === 0 ? c.id : side));
  })(root, 0, null);
  for (const n of nodes) {
    (n.skills || []).forEach((id) => {
      const s = byId.get(id);
      if (s && s.isSkill) { n.skillList.push(s); s.usedBy.push(n); }
    });
  }
  const edges = nodes.filter((n) => n.parentNode).map((n) => [n.parentNode, n]);
  const leafCount = (n) => (n.children.length ? n.children.reduce((a, c) => a + leafCount(c), 0) : 1);

  // ------------------------------------------------------------------ styles
  const STYLE = {
    root:     { r: 26,  size: 18, weight: 600, ink: 1 },
    hub:      { r: 16,  size: 15, weight: 600, ink: 0.94 },
    category: { r: 11,  size: 13, weight: 500, ink: 0.66 },
    item:     { r: 8,   size: 13, weight: 400, ink: 0.86 },
  };
  const st = (n) => STYLE[n.level];
  const fontOf = (n) => `${st(n).weight} ${st(n).size}px ${FONT}`;

  // ------------------------------------------------------------------ layout
  let orient = "";            // "landscape" | "portrait": which way the two halves face
  const COMPRESS = 0.65;      // pulls categories toward their hub's direction

  function placeAngles() {
    const portrait = orient === "portrait";
    const hubs = root.children;
    const weights = hubs.map((h) => Math.sqrt(leafCount(h)));
    const total = weights.reduce((a, b) => a + b, 0) || 1;
    let a = (portrait ? -Math.PI / 2 : 0) - (weights[0] / total) * Math.PI;   // first hub faces right (or up)
    hubs.forEach((h, i) => { const span = (weights[i] / total) * Math.PI * 2; assign(h, a, a + span); a += span; });

    function assign(n, a0, a1) {
      const c = (a0 + a1) / 2;
      n.ang = n.depth === 1 || !n.children.length ? c : n.parentNode.ang + (c - n.parentNode.ang) * COMPRESS;
      // list children top-to-bottom (or left-to-right) whichever side of the circle they're on
      const kids = n.children.slice();
      if (portrait ? Math.sin(c) > 0.01 : Math.cos(c) < -0.01) kids.reverse();
      const L = leafCount(n);
      let b = a0;
      kids.forEach((k) => { const span = ((a1 - a0) * leafCount(k)) / L; assign(k, b, b + span); b += span; });
    }
  }

  function placeRings(s) {
    const D = Math.max(...nodes.map((n) => n.depth));
    // largest angle between a parent and its children, per parent depth
    const off = new Array(D + 1).fill(0);
    for (const [p, c] of edges) if (p !== root) off[p.depth] = Math.max(off[p.depth], Math.abs(c.ang - p.ang));
    const ring = new Array(D + 1).fill(0);
    ring[D] = 380 * s;
    for (let d = D - 1; d >= 1; d--) {
      // a line from ring d to ring d+1 stays outside ring d when cos(angle) >= ring[d] / ring[d+1]
      ring[d] = Math.min(ring[d + 1] - (d === 1 ? 70 : 110) * s, ring[d + 1] * Math.cos(Math.min(off[d], 1.45)) * 0.95);
    }
    const [ax, ay] = orient === "portrait" ? [0.78, 1] : [1, 0.78];
    for (const n of nodes) {
      n.x = ring[n.depth] * Math.cos(n.ang) * ax;
      n.y = ring[n.depth] * Math.sin(n.ang) * ay;
    }
  }

  // ---- geometry helpers
  function labelRect(n, kind, x, y) {
    const r = st(n).r, w = n.w, h = st(n).size * 1.3, g = 7, d = r * 0.75 + 4;
    switch (kind) {
      case "below":      return { x0: x - w / 2, x1: x + w / 2, y0: y + r + g - 2, y1: y + r + g - 2 + h, align: "center" };
      case "above":      return { x0: x - w / 2, x1: x + w / 2, y1: y - r - g + 2, y0: y - r - g + 2 - h, align: "center" };
      case "right":      return { x0: x + r + g, x1: x + r + g + w, y0: y - h / 2, y1: y + h / 2, align: "left" };
      case "left":       return { x1: x - r - g, x0: x - r - g - w, y0: y - h / 2, y1: y + h / 2, align: "right" };
      case "belowRight": return { x0: x + d - 2, x1: x + d - 2 + w, y0: y + d, y1: y + d + h, align: "left" };
      case "belowLeft":  return { x1: x - d + 2, x0: x - d + 2 - w, y0: y + d, y1: y + d + h, align: "right" };
      case "aboveRight": return { x0: x + d - 2, x1: x + d - 2 + w, y1: y - d, y0: y - d - h, align: "left" };
      case "aboveLeft":  return { x1: x - d + 2, x0: x - d + 2 - w, y1: y - d, y0: y - d - h, align: "right" };
    }
  }
  function outward(n) {
    if (!n.parentNode) return "below";
    const ux = n.x - n.parentNode.x, uy = n.y - n.parentNode.y, len = Math.hypot(ux, uy) || 1;
    return Math.abs(ux / len) >= 0.38 ? (ux > 0 ? "right" : "left") : uy > 0 ? "below" : "above";
  }
  const ALL = ["below", "above", "belowLeft", "belowRight", "aboveLeft", "aboveRight", "right", "left"];

  const rectsOverlap = (a, b, pad) => a.x0 - pad < b.x1 && b.x0 - pad < a.x1 && a.y0 - pad < b.y1 && b.y0 - pad < a.y1;
  function rectCircle(r, cx, cy, rad) {
    const px = Math.max(r.x0, Math.min(cx, r.x1)), py = Math.max(r.y0, Math.min(cy, r.y1));
    return Math.hypot(px - cx, py - cy) < rad;
  }
  function segRect(x1, y1, x2, y2, r) {           // Liang-Barsky clip test
    let t0 = 0, t1 = 1;
    const dx = x2 - x1, dy = y2 - y1;
    const p = [-dx, dx, -dy, dy], q = [x1 - r.x0, r.x1 - x1, y1 - r.y0, r.y1 - y1];
    for (let i = 0; i < 4; i++) {
      if (p[i] === 0) { if (q[i] < 0) return false; continue; }
      const t = q[i] / p[i];
      if (p[i] < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
      else { if (t < t0) return false; if (t < t1) t1 = t; }
    }
    return true;
  }
  function distPointSeg(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }
  function segsCross(a, b) {
    const o = (ax, ay, bx, by, cx, cy) => Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
    return o(a[0], a[1], a[2], a[3], b[0], b[1]) * o(a[0], a[1], a[2], a[3], b[2], b[3]) < 0 &&
           o(b[0], b[1], b[2], b[3], a[0], a[1]) * o(b[0], b[1], b[2], b[3], a[2], a[3]) < 0;
  }

  // check circles and lines, then give every label a free spot; false if anything collides
  function validate() {
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i], b = nodes[j];
      if (Math.hypot(a.x - b.x, a.y - b.y) < st(a).r + st(b).r + 16) return false;
    }
    const segs = edges.map(([p, c]) => [p.x, p.y, c.x, c.y, p, c]);
    for (const n of nodes) for (const s of segs) {
      if (s[4] === n || s[5] === n) continue;
      if (distPointSeg(n.x, n.y, s[0], s[1], s[2], s[3]) < st(n).r + 8) return false;
    }
    for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
      const a = segs[i], b = segs[j];
      if (a[4] === b[4] || a[4] === b[5] || a[5] === b[4] || a[5] === b[5]) continue;
      if (segsCross(a, b)) return false;
    }
    const placed = [];
    const order = nodes.slice().sort((a, b) => a.depth - b.depth);
    for (const n of order) {
      const first = n.level === "item" ? [outward(n)] : n === root ? ["below"] : [];
      const tries = first.concat(ALL.filter((k) => !first.includes(k)));
      let ok = null;
      for (const kind of tries) {
        const r = labelRect(n, kind, n.x, n.y);
        if (placed.some((q) => rectsOverlap(r, q, 6))) continue;
        if (nodes.some((m) => rectCircle(r, m.x, m.y, st(m).r + 4))) continue;
        const pr = { x0: r.x0 - 3, x1: r.x1 + 3, y0: r.y0 - 2, y1: r.y1 + 2 };
        if (segs.some((s) => segRect(s[0], s[1], s[2], s[3], pr))) continue;
        ok = { kind, r }; break;
      }
      if (!ok) return false;
      n.labelKind = ok.kind;
      placed.push(ok.r);
    }
    return true;
  }

  function measure() {
    for (const n of nodes) { ctx.font = fontOf(n); n.w = ctx.measureText(n.label).width; }
  }

  function layout() {
    measure();
    placeAngles();
    let s = 1, ok = false;
    for (let i = 0; i < 40 && !ok; i++) { placeRings(s); ok = validate(); if (!ok) s *= 1.06; }
    if (!ok) console.warn("Graph layout: could not place every label without touching something.");
    model = null; if (mode3) build3D();
    // intro: unfold ring by ring, sweeping around each ring
    const order = nodes.slice().sort((a, b) => a.depth - b.depth || a.ang - b.ang);
    order.forEach((n, i) => (n.delay = n.depth * 0.22 + i * 0.012));
    buildOutline();
  }

  // ------------------------------------------------------------------ 3D: the graph on a Klein bottle
  // (mockup) A Klein bottle is a square whose left and right edges are glued straight across and
  // whose top and bottom edges are glued with a flip. The flat drawing is stretched onto that square
  // and filled in with lines that cross nothing (a line may run off one edge and come back in at the
  // edge glued to it). Then the square is rolled up into the bottle. The bottle has no inside or
  // outside, and in 3D it has to pass through itself: lines only look like they cross there.
  // On the surface itself nothing crosses, and V - E + F = 0.
  let mode3 = false, t3 = 0, model = null;
  // which way the bottle faces is a quaternion, so it can tumble freely about any axis
  const qmul = (a, b) => [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
  const qaxis = (ax, ang) => { const s = Math.sin(ang / 2); return [Math.cos(ang / 2), ax[0] * s, ax[1] * s, ax[2] * s]; };
  const qnorm = (q) => { const l = Math.hypot(...q) || 1; return q.map((x) => x / l); };
  const qdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  function qslerp(a, b, t) {
    let d = qdot(a, b);
    if (d < 0) { b = b.map((x) => -x); d = -d; }
    if (d > 0.9995) return qnorm(a.map((x, i) => x + (b[i] - x) * t));
    const th = Math.acos(d), s = Math.sin(th), wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
    return a.map((x, i) => x * wa + b[i] * wb);
  }
  const turnBy = (w, dt) => {                       // turn by an angular velocity w (about the screen's axes)
    const l = Math.hypot(w[0], w[1], w[2]);
    if (l > 1e-9) rot.q = qnorm(qmul(qaxis([w[0] / l, w[1] / l, w[2] / l], l * dt), rot.q));
  };
  const rot = { q: [1, 0, 0, 0], w: [0, 0, 0] };
  let rotAim = null, rotating = false;
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  // The bottle, built in three pieces that join end to end (t runs 0..1 along it, v around it):
  // 1. the round bulb, from the lip of the mouth down to where it narrows into the neck;
  // 2. the neck, a thin tube that drops out of the bulb, loops round underneath and comes back in
  //    through the bulb's side;
  // 3. the neck again, rising up the middle of the bulb to the mouth.
  // There it meets the lip turned over, so the end circle joins the start circle mirrored:
  // K(1, v) = K(0, π - v). That flip is what makes it a Klein bottle and not a torus.
  const catmull = (pts, n) => {                    // a smooth curve through pts (first and last only steer)
    const out = [];
    for (let k = 1; k < pts.length - 2; k++) {
      const p0 = pts[k - 1], p1 = pts[k], p2 = pts[k + 1], p3 = pts[k + 2];
      for (let i = 0; i < n; i++) {
        const t = i / n, t2 = t * t, t3 = t2 * t;
        out.push([0, 1].map((j) => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3)));
      }
    }
    out.push(pts[pts.length - 2].slice());
    return out;
  };
  const KLEIN = (() => {
    const RN = 0.2;                                 // the neck's radius
    // 1. the bulb's outline (radius, height): up out of the mouth, over the lip, round and down
    const bulb = catmull([[0.24, 1.7], [0.24, 1.95], [0.3, 2.12], [0.45, 2.2], [0.62, 2.12], [0.88, 1.88], [1.1, 1.45],
      [1.18, 0.95], [1.08, 0.42], [0.8, -0.06], [0.48, -0.45], [0.27, -0.82], [RN, -1.1], [RN, -1.4]], 24);
    // 2. the neck's centre line: down, round the bottom, up the right, in through the side, up the middle
    const neck = catmull([[0, -0.8], [0, -1.1], [0.04, -1.6], [0.28, -2.05], [0.72, -2.22], [1.12, -1.95], [1.34, -1.45],
      [1.36, -0.85], [1.16, -0.38], [0.74, -0.04], [0.3, 0.28], [0.02, 0.62], [0, 0.9], [0, 1.2]], 24);
    const S = [];
    const len = (pts) => pts.slice(1).reduce((a, q, i) => a + Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]), 0);
    // each section is a circle: centre (cx, cy), unit direction (nx, ny) in the page plane, radius r
    bulb.forEach(([r, y]) => S.push({ cx: 0, cy: y, nx: 1, ny: 0, r }));
    const nb = S.length;
    neck.forEach((q, i) => {
      const a = neck[Math.max(0, i - 1)], b = neck[Math.min(neck.length - 1, i + 1)], tl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      S.push({ cx: q[0], cy: q[1], nx: -(b[1] - a[1]) / tl, ny: (b[0] - a[0]) / tl, r: RN });
    });
    S[nb].nx = 1; S[nb].ny = 0; S[S.length - 1].nx = -1; S[S.length - 1].ny = 0;
    const yTop = 1.95, y0 = S[S.length - 1].cy;
    for (let i = 1; i <= 24; i++) { const k = i / 24; S.push({ cx: 0, cy: y0 + (yTop - y0) * k, nx: -1, ny: 0, r: RN + (0.24 - RN) * k }); }
    // place the sections by distance along the bottle
    const at = [0];
    for (let i = 1; i < S.length; i++) {
      const a = S[i - 1], b = S[i];
      at.push(at[i - 1] + Math.hypot(b.cx + b.nx * b.r - a.cx - a.nx * a.r, b.cy + b.ny * b.r - a.cy - a.ny * a.r) + Math.hypot(b.cx - a.cx, b.cy - a.cy) * 0.5 + 1e-6);
    }
    const total = at[at.length - 1];
    let wide = 0;
    S.forEach((q, i) => { if (i < nb && q.r > S[wide].r) wide = i; });
    return { S, at: at.map((x) => x / total), wide: at[wide] / total };
  })();
  function klein(t, v) {
    const { S, at } = KLEIN;
    let lo = 0, hi = at.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (at[m] <= t) lo = m; else hi = m; }
    const a = S[lo], b = S[hi], k = Math.max(0, Math.min(1, (t - at[lo]) / (at[hi] - at[lo] || 1)));
    const cx = a.cx + (b.cx - a.cx) * k, cy = a.cy + (b.cy - a.cy) * k, r = a.r + (b.r - a.r) * k;
    let nx = a.nx + (b.nx - a.nx) * k, ny = a.ny + (b.ny - a.ny) * k; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
    const c = Math.cos(v) * r;
    return [cx + c * nx, cy + c * ny, Math.sin(v) * r];
  }
  // The square's copies tile the plane. A move g = [n, m] goes n squares up (flipping x when n is
  // odd) and m across: (x, y) -> (±x + m, y + n).
  const flipOf = (g) => (g[0] & 1 ? -1 : 1);
  const lift = (g, p) => [flipOf(g) * p[0] + g[1], p[1] + g[0]];
  const compose = (h, g) => [h[0] + g[0], flipOf(h) * g[1] + h[1]];
  const inverse = (g) => [-g[0], -flipOf(g) * g[1]];
  const sameMove = (a, b) => a[0] === b[0] && a[1] === b[1];
  const reduce = (p) => { const n = Math.floor(p[1]); let x = n & 1 ? -p[0] : p[0]; x -= Math.floor(x); return [x, p[1] - n]; };
  const crosses = (a, b) => {                      // two segments cross at a point inside both
    const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    const e = 1e-12;
    const d1 = o(b[0], b[1], a[0]), d2 = o(b[0], b[1], a[1]), d3 = o(a[0], a[1], b[0]), d4 = o(a[0], a[1], b[1]);
    return ((d1 > e && d2 < -e) || (d1 < -e && d2 > e)) && ((d3 > e && d4 < -e) || (d3 < -e && d4 > e));
  };
  const nearSeg = (p, a, b) => distPointSeg(p[0], p[1], a[0], a[1], b[0], b[1]);

  function build3D() {
    const N = nodes.length, id = new Map(nodes.map((n, i) => [n, i]));
    const key = (a, b) => (a < b ? a + "," + b : b + "," + a);
    const ID = [0, 0], MOVES = [];
    for (let n = -2; n <= 2; n++) for (let m = -2; m <= 2; m++) MOVES.push([n, m]);
    const E = edges.map(([p, c]) => ({ a: id.get(p), b: id.get(c), g: ID }));
    // 1. the flat drawing, stretched to fill the square, with the crowded middle opened up a little
    // (kept only if your own lines still cross nothing)
    const square = (gam) => {
      const P = nodes.map((n) => { const r = Math.hypot(n.x, n.y), k = r > 0 ? r ** (gam - 1) : 0; return [n.x * k, n.y * k]; });
      const xs = P.map((q) => q[0]), ys = P.map((q) => q[1]), PAD = 0.05;
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      return P.map((q) => [PAD + (1 - 2 * PAD) * (q[0] - x0) / (x1 - x0), PAD + (1 - 2 * PAD) * (q[1] - y0) / (y1 - y0)]);
    };
    let Q;
    for (const gam of [0.75, 0.85, 1]) {
      Q = square(gam);
      const seg = (e) => [Q[e.a], Q[e.b]];
      if (!E.some((e, i) => E.some((f, j) => j > i && crosses(seg(e), seg(f))))) break;
    }
    const ends = (e, h) => [lift(h, Q[e.a]), lift(compose(h, e.g), Q[e.b])];
    const pair = new Set(E.map((e) => key(e.a, e.b)));
    // 2. fill in: shortest lines first, each only if it crosses nothing and passes no circle
    const cand = [];
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) for (const g of MOVES) {
      if (Math.abs(g[0]) > 1 || Math.abs(g[1]) > 1) continue;
      const B = lift(g, Q[j]), len = Math.hypot(B[0] - Q[i][0], B[1] - Q[i][1]);
      if (len < 0.62) cand.push({ a: i, b: j, g, len });
    }
    cand.sort((p, q) => p.len - q.len);
    const CLR = 0.022;
    for (const c of cand) {
      if (pair.has(key(c.a, c.b))) continue;
      const s = ends(c, ID);
      let ok = true;
      for (let k = 0; k < N && ok; k++) for (const h of MOVES) {
        const p = lift(h, Q[k]);
        if (Math.hypot(p[0] - s[0][0], p[1] - s[0][1]) < 1e-9 || Math.hypot(p[0] - s[1][0], p[1] - s[1][1]) < 1e-9) continue;
        if (nearSeg(p, s[0], s[1]) < CLR) { ok = false; break; }
      }
      for (const e of E) { if (!ok) break; for (const h of MOVES) if (crosses(s, ends(e, h))) { ok = false; break; } }
      if (ok) { E.push(c); pair.add(key(c.a, c.b)); }
    }
    // 3. faces, traced in the tiled plane (moving through a flipped copy reverses the turning order)
    const darts = [];
    E.forEach((e) => {
      const [A, B] = ends(e, ID), gi = inverse(e.g), A2 = lift(gi, Q[e.a]);
      darts.push({ from: e.a, to: e.b, g: e.g, ang: Math.atan2(B[1] - A[1], B[0] - A[0]) });
      darts.push({ from: e.b, to: e.a, g: gi, ang: Math.atan2(A2[1] - Q[e.b][1], A2[0] - Q[e.b][0]) });
    });
    const around = nodes.map(() => []), pos = new Array(darts.length);
    darts.forEach((d, k) => around[d.from].push(k));
    around.forEach((list) => { list.sort((x, y) => darts[x].ang - darts[y].ang); list.forEach((d, k) => (pos[d] = k)); });
    const faces = [], seenKey = new Set();
    for (let d0 = 0; d0 < darts.length; d0++) for (const h0 of [ID, [1, 0]]) {
      const poly = [lift(h0, Q[darts[d0].from])], es = [];
      let d = d0, h = h0, ok = false;
      for (let step = 0; step < 80; step++) {
        const D = darts[d], H = compose(h, D.g);
        es.push(d >> 1);
        const list = around[D.to], L = list.length, k = pos[d ^ 1];
        const nd = list[(k - flipOf(H) + L) % L];
        if (nd === d0 && sameMove(H, h0)) { ok = true; break; }
        poly.push(lift(H, Q[D.to]));
        d = nd; h = H;
      }
      if (!ok) continue;
      const fk = es.slice().sort((x, y) => x - y).join(",");
      if (seenKey.has(fk)) continue;
      seenKey.add(fk);
      faces.push(poly);
    }
    const F = faces.length;

    // 4. roll the square up into the bottle. Along the bottle, space it out by area, so the thin neck
    // gets as much room per circle as the wide body.
    const NU = 240, NV = 48, dens = [], cum = [0];
    for (let i = 0; i < NU; i++) {
      const u = (i + 0.5) / NU, du = 1e-4;
      let a = 0;
      for (let j = 0; j < NV; j++) {
        const v = (2 * Math.PI * j) / NV, p = klein(u, v);
        a += Math.hypot(...cross3(sub3(klein(u + du, v), p), sub3(klein(u, v + du), p)));
      }
      dens.push(a); cum.push(cum[i] + a);
    }
    const along = (y) => {
      const t = y * cum[NU];
      let i = 0; while (i < NU - 1 && cum[i + 1] < t) i++;
      return 0.65 * (i + (t - cum[i]) / (cum[i + 1] - cum[i] || 1)) / NU + 0.35 * y;   // mostly by area, partly by length, so the neck isn't starved
    };
    // slide the drawing along the bottle (that moves every point the same way, so nothing changes on
    // the surface) until the name sits in the middle of the wide body, facing you
    const ui = Math.round(KLEIN.wide * NU), OFF = cum[ui] / cum[NU] - Q[id.get(root)][1];
    const raw = (p) => { const [x, y] = reduce([p[0], p[1] + OFF]); return klein(along(y), (3 * Math.PI) / 2 - 2 * Math.PI * x); };   // the middle of the square faces you
    // the classic stance: round bulb and open mouth on top, the neck looping round underneath and
    // back in through the side. Seen side-on, so the loop shows; centred and sized to the flat drawing.
    const pts = [];
    for (let i = 0; i <= 30; i++) for (let j = 0; j < 24; j++) pts.push(raw([j / 24, i / 30]));
    const lo = [0, 1, 2].map((k) => Math.min(...pts.map((p) => p[k]))), hi = [0, 1, 2].map((k) => Math.max(...pts.map((p) => p[k])));
    const mid = lo.map((v, k) => (v + hi[k]) / 2);
    const ext = Math.max(...nodes.map((n) => Math.hypot(n.x, n.y)));
    const S = (ext * 1.85) / Math.max(hi[1] - lo[1], hi[0] - lo[0]);
    const place = (p) => [(p[0] - mid[0]) * S, (p[1] - mid[1]) * S, (p[2] - mid[2]) * S];   // the page's y points down, so the bulb sits at the bottom
    const smooth = (p) => place(raw(p));
    // the skin is cut into flat facets on a grid (even in area, so the thin neck is cut as finely as
    // the body); circles and lines sit exactly on the facets, so the cut stays crisp
    const GX = 20, GY = 64, grid = [];
    for (let i = 0; i <= GX; i++) { grid.push([]); for (let j = 0; j <= GY; j++) grid[i].push(smooth([i / GX, j / GY])); }
    const surf = (p) => {
      const [x, y] = reduce(p), i = Math.min(GX - 1, Math.floor(x * GX)), j = Math.min(GY - 1, Math.floor(y * GY));
      const fx = x * GX - i, fy = y * GY - j, c00 = grid[i][j], c10 = grid[i + 1][j], c01 = grid[i][j + 1], c11 = grid[i + 1][j + 1];
      return fx + fy < 1
        ? [0, 1, 2].map((k) => c00[k] + (c10[k] - c00[k]) * fx + (c01[k] - c00[k]) * fy)
        : [0, 1, 2].map((k) => c11[k] + (c01[k] - c11[k]) * (1 - fx) + (c10[k] - c11[k]) * (1 - fy));
    };
    nodes.forEach((n, i) => { n.q2 = Q[i]; n.p3 = surf(Q[i]); });

    const pts0 = [];
    for (let i = 0; i <= 30; i++) for (let j = 0; j < 24; j++) pts0.push(place(raw([j / 24, i / 30])));
    const size = Math.max(...pts0.map((p) => Math.hypot(...p)));
    const len3 = (A, B) => {                        // length on the surface of a straight piece of the square
      let l = 0, q = surf(A);
      for (let i = 1; i <= 16; i++) { const r = surf([A[0] + (B[0] - A[0]) * (i / 16), A[1] + (B[1] - A[1]) * (i / 16)]); l += Math.hypot(...sub3(r, q)); q = r; }
      return l;
    };
    // lines as short straight pieces along the surface (more where the surface bends sharply)
    const L3 = E.map((e, k) => {
      const [A, B] = ends(e, ID), SEG = Math.max(8, Math.min(48, Math.ceil(len3(A, B) / (size * 0.018))));
      return { a: nodes[e.a], b: nodes[e.b], tree: k < edges.length,
        list: Array.from({ length: SEG + 1 }, (_, i) => surf([A[0] + (B[0] - A[0]) * (i / SEG), A[1] + (B[1] - A[1]) * (i / SEG)])) };
    });
    const tris = [], mesh = [];
    for (let i = 0; i < GX; i++) for (let j = 0; j < GY; j++) {
      const c = (a, b) => grid[a][b];
      tris.push([c(i, j), c(i + 1, j), c(i, j + 1)], [c(i + 1, j), c(i + 1, j + 1), c(i, j + 1)]);
      mesh.push([c(i, j), c(i + 1, j)], [c(i, j), c(i, j + 1)]);   // the faint grid that makes it read as a bottle
    }
    const tip = size;
    model = { tip, lines: L3, tris, mesh, extra: L3.filter((L) => !L.tree), V: N, E: E.length, F };
  }

  function rot3(v) {
    const [w, x, y, z] = rot.q;
    const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
    return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
  }
  function proj(p) {
    const r = rot3(p), f = model.tip * 2.8, s = f / (f - r[2]);
    return [r[0] * s, r[1] * s, r[2], s];
  }
  // turn so a circle comes round to the front
  // (mostly round the up-down axis, with only a little tilt, so the bottle stays upright)
  function faceAim(n) {
    const r = rot3(n.p3), yaw = Math.atan2(-r[0], r[2]);
    const z = -r[0] * Math.sin(yaw) + r[2] * Math.cos(yaw), pitch = Math.max(-0.4, Math.min(0.4, 0.35 * Math.atan2(r[1], z)));
    return qnorm(qmul(qaxis([1, 0, 0], pitch), qmul(qaxis([0, 1, 0], yaw), rot.q)));
  }

  const hintEl = document.querySelector(".hint");
  const hint2D = hintEl ? hintEl.textContent : "";
  function setMode3(on) {
    if (on === mode3) return;
    mode3 = on;
    if (on && !model) build3D();
    focusKey = undefined;                         // the closing lines change what's related
    document.body.classList.toggle("mode3", on);
    document.querySelectorAll("[data-dim]").forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.dim === "3d") === on)));
    if (hintEl) hintEl.textContent = on
      ? `Drag to turn it. Your graph on a Klein bottle, a closed surface with no inside or outside: ${model.V} vertices − ${model.E} edges + ${model.F} faces = ${model.V - model.E + model.F}. Where the bottle passes through itself, lines only look like they cross.`
      : hint2D;
    rotAim = on ? (selected && !selected.isSkill ? faceAim(selected) : null)
                : [1, 0, 0, 0];
    if (on && !selected) { rot.q = [1, 0, 0, 0]; rotAim = qmul(qaxis([1, 0, 0], -0.36), qaxis([0, 1, 0], -0.35)); }   // a little from above and to the side, like a bottle on a table
    userMoved = false;
    fitView();
  }
  document.querySelectorAll("[data-dim]").forEach((b) => b.addEventListener("click", () => setMode3(b.dataset.dim === "3d")));

  // ------------------------------------------------------------------ lock
  let unlocked = false, unlockAt = 0;
  root.appear = 1;
  let rootR = 34;                       // the center circle is bigger before the graph opens

  function unlock() {
    if (unlocked) return;
    unlocked = true;
    unlockAt = clock();
    userMoved = false;
    document.body.classList.add("unlocked");
  }

  // The summary page (landing.js) sits on top until someone opens the graph. It calls these.
  let landing = document.body.classList.contains("landing");
  outlineEl.inert = landing;
  window.SiteGraph = {
    open(id) {
      if (unlocked && !reduceMotion) {          // unfold again every time the graph opens
        for (const n of nodes) if (n !== root) n.appear = 0;
        unlockAt = clock();
      }
      landing = false; outlineEl.inert = false;
      unlock();
      userMoved = false;
      select(byId.get(id) || null, true);
      if (!selected) fitView();
    },
    close() {
      select(null, true);
      landing = true; outlineEl.inert = true;
      hovered = null; kbdNode = null;
    },
  };

  // ------------------------------------------------------------------ camera
  const cam = { x: 0, y: 0, z: 1 };
  const target = { x: 0, y: 0, z: 1 };
  const panVel = { x: 0, y: 0 };
  let W = 1, H = 1, dpr = 1;
  let userMoved = false;

  const phone = () => W < 760;
  const toScreen = (x, y) => [(x - cam.x) * cam.z + W / 2, (y - cam.y) * cam.z + H / 2];
  const toWorld = (sx, sy) => [(sx - W / 2) / cam.z + cam.x, (sy - H / 2) / cam.z + cam.y];
  const clampZoom = (z) => Math.min(2.6, Math.max(0.25, z));
  const panelOpen = () => !!selected;

  function freeArea() {
    if (phone()) return { l: 12, r: W - 12, t: 70, b: panelOpen() ? H * 0.42 - 8 : H - 16 };
    return { l: 48, r: W - 48 - (panelOpen() ? Math.min(400, W - 24) + 24 : 0), t: 84, b: H - 56 };
  }
  function nodeBox(n) {
    const r = labelRect(n, n.labelKind || "below", n.x, n.y), rad = st(n).r;
    return { x0: Math.min(r.x0, n.x - rad), x1: Math.max(r.x1, n.x + rad), y0: Math.min(r.y0, n.y - rad), y1: Math.max(r.y1, n.y + rad) };
  }
  function bounds(list) {
    const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const n of list || nodes) {
      const q = nodeBox(n);
      b.x0 = Math.min(b.x0, q.x0); b.x1 = Math.max(b.x1, q.x1); b.y0 = Math.min(b.y0, q.y0); b.y1 = Math.max(b.y1, q.y1);
    }
    return b;
  }
  function frame_(b, a, zMax) {            // camera that fits box b into screen area a
    const z = clampZoom(Math.min((a.r - a.l) / (b.x1 - b.x0), (a.b - a.t) / (b.y1 - b.y0), zMax));
    return { z, x: (b.x0 + b.x1) / 2 - ((a.l + a.r) / 2 - W / 2) / z, y: (b.y0 + b.y1) / 2 - ((a.t + a.b) / 2 - H / 2) / z };
  }

  function fitView() {
    if (!unlocked) {
      const b = nodeBox(root);
      target.z = phone() ? 1 : 1.15;
      target.x = (b.x0 + b.x1) / 2; target.y = (b.y0 + b.y1) / 2 + 14;
      return;
    }
    const full = { l: phone() ? 12 : 48, r: W - (phone() ? 12 : 48), t: phone() ? 70 : 84, b: H - (phone() ? 16 : 56) };
    if (mode3 && model) {
      const m = model.tip * 1.08, b = { x0: -m, x1: m, y0: -m, y1: m };
      let f = frame_(b, freeArea(), 1.3);
      if (selected && f.z < 0.6) f = frame_(b, full, 1.3);
      Object.assign(target, f);
      return;
    }
    let f = frame_(bounds(), freeArea(), 1.3);
    // with the panel open, squeeze the graph beside it only while text stays readable
    if (selected && f.z < 0.7) f = frame_(bounds(), full, 1.3);
    Object.assign(target, f);
  }

  // fit; then if the selection would sit under the panel, bring its branch into the clear
  function refit() {
    fitView();
    if (!selected || !unlocked) return;
    if (mode3) { if (!selected.isSkill) rotAim = faceAim(selected); return; }
    const a = freeArea(), b = bounds();
    const fits = (b.x1 - target.x) * target.z + W / 2 <= a.r + 1 && (b.y1 - target.y) * target.z + H / 2 <= a.b + 1;
    if (fits) return;
    const focusList = selected.isSkill ? selected.usedBy : [selected].concat(selected.children, selected.parentNode && !selected.children.length ? [selected.parentNode] : []);
    if (!focusList.length) return;
    const c = bounds(focusList);
    // phones zoom in so the branch is readable above the sheet; desktops keep the zoom and pan
    if (phone()) target.z = Math.max(frame_(c, a, 1.2).z, 0.9);
    target.x = (c.x0 + c.x1) / 2 - ((a.l + a.r) / 2 - W / 2) / target.z;
    target.y = (c.y0 + c.y1) / 2 - ((a.t + a.b) / 2 - H / 2) / target.z;
  }

  // pan just enough to bring a node into the free area
  function ensureVisible(n) {
    if (n.isSkill) return;
    if (mode3) { rotAim = faceAim(n); return; }
    const a = freeArea(), z = target.z;
    const sx = (n.x - target.x) * z + W / 2, sy = (n.y - target.y) * z + H / 2;
    if (sx < a.l + 40 || sx > a.r - 40 || sy < a.t + 30 || sy > a.b - 30) {
      target.x = n.x - ((a.l + a.r) / 2 - W / 2) / z;
      target.y = n.y - ((a.t + a.b) / 2 - H / 2) / z;
    }
  }

  function clampPan() {
    if (mode3) return;
    const b = bounds(), mx = (W / 2 / target.z) * 0.85, my = (H / 2 / target.z) * 0.85;
    target.x = Math.min(b.x1 + mx, Math.max(b.x0 - mx, target.x));
    target.y = Math.min(b.y1 + my, Math.max(b.y0 - my, target.y));
  }

  // ------------------------------------------------------------------ pointer
  const pointer = { x: -9999, y: -9999, inside: false };
  const pointers = new Map();
  let downNode = null, dragging = null, grab = null, panning = false, moved = false, downAt = null, pinchStart = null;
  let hovered = null, selected = null, kbdNode = null;
  const lens = { x: 0, y: 0, vx: 0, vy: 0, s: 0 };
  // over the summary page the canvas gets no pointer events, so follow the cursor here instead
  window.addEventListener("pointermove", (e) => { if (landing) { pointer.x = e.clientX; pointer.y = e.clientY; pointer.inside = true; } });

  function hit(sx, sy) {
    const [wx, wy] = toWorld(sx, sy);
    let best = null, bestD = Infinity;
    for (const n of nodes) {
      if (n.appear < 0.5 || n.vis < 0.5) continue;
      const r = (n === root ? rootR : st(n).r) * (n.scale || 1) + 8 / cam.z;
      const d = Math.hypot(wx - n.dx, wy - n.dy);
      const lr = labelRect(n, kindOf(n), n.dx, n.dy);
      const onLabel = labelAlpha(n) > 0.5 && wx > lr.x0 - 3 && wx < lr.x1 + 3 && wy > lr.y0 - 3 && wy < lr.y1 + 3;
      if ((d < r || onLabel) && d < bestD) { best = n; bestD = d; }
    }
    return best;
  }

  graphCanvas.addEventListener("pointerdown", (e) => {
    graphCanvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    pointer.x = e.clientX; pointer.y = e.clientY; pointer.inside = true;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchStart = { d: Math.hypot(a.x - b.x, a.y - b.y), z: target.z };
      downNode = null; dragging = null; panning = false;
      return;
    }
    moved = false;
    downAt = { x: e.clientX, y: e.clientY };
    downNode = hit(e.clientX, e.clientY);
    panning = !downNode; panVel.x = panVel.y = 0;
  });

  graphCanvas.addEventListener("pointermove", (e) => {
    const prev = pointers.get(e.pointerId);
    pointer.x = e.clientX; pointer.y = e.clientY; pointer.inside = true;
    if (prev) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinchStart && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      userMoved = true;
      zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, clampZoom(pinchStart.z * (Math.hypot(a.x - b.x, a.y - b.y) / pinchStart.d)));
      if (mode3) {                                  // a two-finger twist rolls it
        const ang = Math.atan2(b.y - a.y, b.x - a.x);
        if (pinchStart.ang !== undefined) { turnBy([0, 0, -wrapPi(ang - pinchStart.ang)], 1); rotAim = null; }
        pinchStart.ang = ang;
      }
      return;
    }
    if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 5) moved = true;
    if (!prev) {
      hovered = hit(e.clientX, e.clientY);
      if (!unlocked && hovered !== root) hovered = null;
      graphCanvas.style.cursor = hovered ? "pointer" : unlocked ? "grab" : "default";
      return;
    }
    if (!moved || !unlocked) return;
    if (mode3) {
      // drag turns it about the screen's axes, so it tumbles any way; shift-drag rolls it
      const k = 0.007, dx = (e.clientX - prev.x) * k, dy = (e.clientY - prev.y) * k;
      rot.w = e.shiftKey ? [0, 0, dx * 60] : [-dy * 60, dx * 60, 0];
      turnBy(rot.w, 1 / 60);
      rotAim = null; rotating = true; userMoved = true;
      return;
    }
    if (downNode) {
      // pull a node around; it springs back when let go
      const [wx, wy] = toWorld(e.clientX, e.clientY);
      if (!dragging) { dragging = downNode; grab = [wx - dragging.x - dragging.ox, wy - dragging.y - dragging.oy]; }
      dragging.ox = wx - dragging.x - grab[0]; dragging.oy = wy - dragging.y - grab[1];
      dragging.ovx = dragging.ovy = 0;
    } else if (panning) {
      userMoved = true;
      const dx = (e.clientX - prev.x) / cam.z, dy = (e.clientY - prev.y) / cam.z;
      target.x -= dx; target.y -= dy; cam.x -= dx; cam.y -= dy;   // 1:1 under the finger
      panVel.x = -dx; panVel.y = -dy;
    }
  });

  function endPointer(e) {
    pointers.delete(e.pointerId);
    if (pinchStart) { if (pointers.size < 2) pinchStart = null; return; }
    if (!moved) {
      if (downNode === root && !unlocked) unlock();
      else if (downNode && unlocked) select(downNode);
      else if (!downNode && unlocked) select(null);
    }
    dragging = null; panning = false; downNode = null; downAt = null; rotating = false;
    if (e.pointerType !== "mouse") { pointer.inside = false; hovered = null; }
  }
  graphCanvas.addEventListener("pointerup", endPointer);
  graphCanvas.addEventListener("pointercancel", endPointer);
  graphCanvas.addEventListener("pointerleave", (e) => {
    if (e.pointerType === "mouse" && !pointers.size) { pointer.inside = false; hovered = null; }
  });

  function zoomAt(sx, sy, z) {
    const wx = (sx - W / 2) / target.z + target.x, wy = (sy - H / 2) / target.z + target.y;
    target.z = z;
    target.x = wx - (sx - W / 2) / z;
    target.y = wy - (sy - H / 2) / z;
  }
  graphCanvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    if (!unlocked) return;
    userMoved = true;
    zoomAt(e.clientX, e.clientY, clampZoom(target.z * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015))));
  }, { passive: false });

  // ------------------------------------------------------------------ selection + panel
  const here = () => location.href.split("#")[0];
  function select(n, fromHash) {
    selected = n;
    if (!n) {
      panel.classList.remove("open");
      // closing the panel stays in graph mode (#graph), so a reload doesn't drop back to the summary
      if (!fromHash && location.hash !== "#graph") history.pushState(null, "", here() + "#graph");
      if (!userMoved) fitView();
      return;
    }
    renderPanel(n);
    panel.classList.add("open");
    if (!fromHash && location.hash !== "#" + n.id) history.pushState(null, "", here() + "#" + n.id);
    if (!userMoved) refit(); else ensureVisible(n);
  }

  function el(tag, cls, text) {
    const x = document.createElement(tag);
    if (cls) x.className = cls;
    if (text) x.textContent = text;
    return x;
  }
  function linkTo(m, cls) {
    const b = el("button", cls, "");
    b.type = "button";
    b.addEventListener("click", () => select(m));
    b.addEventListener("mouseenter", () => (hovered = m));
    b.addEventListener("mouseleave", () => (hovered = null));
    return b;
  }
  function rows(list) {
    const ul = el("ul", "rows");
    list.forEach((m) => {
      const li = el("li");
      const b = linkTo(m, "row" + (m.side === "personal" ? " personal" : ""));
      b.append(el("span", "row-title", m.label));
      const sub = [m.meta, m.when].filter(Boolean).join(", ");
      if (sub) b.append(el("span", "row-sub", sub));
      li.append(b); ul.append(li);
    });
    return ul;
  }
  function chips(list) {
    const div = el("div", "chips");
    list.forEach((m) => {
      const b = linkTo(m, "chip" + (m.side === "personal" ? " personal" : ""));
      b.textContent = m.label;
      div.append(b);
    });
    return div;
  }

  function renderPanel(n) {
    const body = panel.querySelector(".panel-body");
    body.replaceChildren();
    const path = [];
    for (let p = n.parentNode; p && p !== root; p = p.parentNode) path.unshift(p);
    if (path.length) {
      const nav = el("nav", "crumbs");
      nav.setAttribute("aria-label", "Location");
      path.forEach((p, i) => {
        if (i) nav.append(el("span", "sep", "›"));
        const b = linkTo(p, "crumb"); b.textContent = p.label; nav.append(b);
      });
      body.append(nav);
    } else if (n.isSkill) {
      body.append(el("div", "crumbs", "Skill"));
    }
    body.append(el("h2", "", n.label));
    if (n.meta) body.append(el("div", "meta", n.meta));
    if (n.when) body.append(el("div", "when", n.when));
    (n.body || []).forEach((p) => body.append(el("p", "", p)));

    if (n.children.length) {
      body.append(el("h3", "", n === root ? "Where to start" : "Inside"));
      body.append(rows(n.children));
    }
    if (n === root && skills.length) {
      body.append(el("h3", "", "Skills"));
      body.append(chips(skills));
    }
    if (n.isSkill) {
      body.append(el("h3", "", "Where it shows up"));
      body.append(rows(n.usedBy));
    } else if (n.skillList.length) {
      body.append(el("h3", "", "Skills used"));
      body.append(chips(n.skillList));
    }
    const also = (n.also || []).map((id) => byId.get(id)).filter(Boolean);
    if (also.length) {
      body.append(el("h3", "", "See also"));
      body.append(chips(also));
    }
    panel.querySelector(".panel-scroll").scrollTop = 0;
  }

  panel.querySelector(".close").addEventListener("click", () => select(null));
  document.getElementById("reset").addEventListener("click", () => { userMoved = false; select(null); fitView(); });
  window.addEventListener("keydown", (e) => { if (e.key === "Escape") select(null); });

  function fromHash() {
    const id = decodeURIComponent(location.hash.slice(1));
    const n = byId.get(id);
    if (n || id === "graph") { landing = false; outlineEl.inert = false; if (!unlocked) unlock(); }
    select(n || null, true);
  }
  window.addEventListener("popstate", fromHash);

  // keyboard and screen readers: a hidden list of every node and skill, in reading order
  function buildOutline() {
    outlineEl.replaceChildren();
    const order = nodes.slice().sort((a, b) => a.depth - b.depth || a.y - b.y).concat(skills);
    for (const n of order) {
      const b = el("button", "", n.label);
      b.type = "button";
      const sub = [n.isSkill ? "Skill" : "", n.meta, n.when].filter(Boolean).join(", ");
      if (sub) b.setAttribute("aria-description", sub);
      b.addEventListener("focus", () => { if (!unlocked) unlock(); kbdNode = n; ensureVisible(n); });
      b.addEventListener("blur", () => { if (kbdNode === n) kbdNode = null; });
      b.addEventListener("click", () => select(n));
      outlineEl.append(b);
    }
  }

  // ------------------------------------------------------------------ focus
  // Hovering or selecting keeps a node, its path to the center and its branch bright.
  // A skill keeps every entry that uses it (and their paths) bright.
  let focusKey = null, related = null;
  function relatedTo(f) {
    const s = new Set();
    const up = (n) => { for (let p = n; p; p = p.parentNode) s.add(p); };
    if (f.isSkill) { f.usedBy.forEach(up); return s; }
    up(f);
    if (mode3 && model) for (const L of model.extra) { if (L.a === f) s.add(L.b); if (L.b === f) s.add(L.a); }
    (function down(n) { n.children.forEach((c) => { s.add(c); down(c); }); })(f);
    return s;
  }

  // in 3D a label sits on the outer side of its circle, as seen from the front
  const kindOf = (n) => (t3 > 0.5 && n !== root ? n.kind3 || (n.dx >= 0 ? "right" : "left") : n.labelKind || "below");

  // labels of small nodes fade out when zoomed too far out to read
  function labelAlpha(n) {
    if (n.level === "root" || n.level === "hub") return 1;
    const px = st(n).size * cam.z;
    return Math.max(0, Math.min(1, (px - 6.5) / 2.5));
  }

  // ------------------------------------------------------------------ loop
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    graphCanvas.width = Math.round(W * dpr); graphCanvas.height = Math.round(H * dpr);
    field.resize();
    const o = W / H < 0.9 ? "portrait" : "landscape";
    if (o !== orient) { orient = o; layout(); userMoved = false; }
    if (!userMoved) refit(); else if (selected) ensureVisible(selected);
  }
  window.addEventListener("resize", resize);

  const ease = (cur, to, rate, dt) => cur + (to - cur) * (1 - Math.exp(-rate * dt));
  const t0 = performance.now();
  const clock = () => (performance.now() - t0) / 1000;
  let last = t0;

  function frame(now) {
    // the first frame's timestamp can be earlier than performance.now() at load; never step backwards
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = Math.max(last, now);
    const t = clock();

    if (!userMoved && !selected && (!unlocked || t - unlockAt < 3)) fitView();
    if (unlocked && !pinchStart) clampPan();
    if (!panning && !pinchStart) {
      target.x += panVel.x; target.y += panVel.y;
      panVel.x *= Math.exp(-dt * 7); panVel.y *= Math.exp(-dt * 7);
    }
    const camRate = reduceMotion ? 40 : 6;
    cam.x = ease(cam.x, target.x, camRate, dt);
    cam.y = ease(cam.y, target.y, camRate, dt);
    cam.z = ease(cam.z, target.z, camRate, dt);
    rootR = ease(rootR, unlocked ? STYLE.root.r : 34, 5, dt);
    t3 = reduceMotion ? (mode3 ? 1 : 0) : ease(t3, mode3 ? 1 : 0, 2.6, dt);
    if (model && t3 > 0.001) {
      if (rotAim) {
        const k = reduceMotion ? 1 : 1 - Math.exp(-4 * dt);
        rot.q = qslerp(rot.q, rotAim, k); rot.w = [0, 0, 0];
        if (Math.abs(qdot(rot.q, rotAim)) > 0.999999) { rot.q = rotAim; rotAim = null; }
      } else if (!rotating) {
        turnBy(rot.w, dt);
        rot.w = rot.w.map((x) => x * Math.exp(-dt * 2.5));
        if (!reduceMotion && mode3 && !hovered && !selected && !kbdNode) turnBy([0, 0.12 * Math.min(1, t3 * 1.5), 0], dt);   // a slow turn, so it reads as 3D
      }
    }

    const f = unlocked ? (hovered || kbdNode || selected) : null;
    if (f !== focusKey) { focusKey = f; related = f ? relatedTo(f) : null; }

    for (const n of nodes) {
      if (n !== root) {
        const shown = unlocked && t - unlockAt > n.delay;
        n.appear = reduceMotion ? (shown ? 1 : 0) : ease(n.appear, shown ? 1 : 0, 5.5, dt);
      }
      n.focus = ease(n.focus, !related || related.has(n) ? 1 : 0.2, 10, dt);
      n.hover = ease(n.hover, n === hovered || n === selected || n === kbdNode ? 1 : 0, 14, dt);
      n.mark = ease(n.mark, f && f.isSkill && f.usedBy.includes(n) ? 1 : 0, 10, dt);
      // springy pull when dragged, settles back to its place
      if (n !== dragging) {
        if (reduceMotion) { n.ox = n.oy = 0; }
        else {
          const K = 140, D = 13;
          n.ovx += (-K * n.ox - D * n.ovx) * dt; n.ovy += (-K * n.oy - D * n.ovy) * dt;
          n.ox += n.ovx * dt; n.oy += n.ovy * dt;
        }
      }
      const p = n.parentNode;
      const fx = p ? p.dx : n.x, fy = p ? p.dy : n.y;
      n.dx = fx + (n.x + n.ox - fx) * n.appear;
      n.dy = fy + (n.y + n.oy - fy) * n.appear;
      n.d2x = n.dx; n.d2y = n.dy;
      if (model && t3 > 0.001) {
        const [X, Y, Z, s] = proj(n.p3);
        n.dx += (X - n.dx) * t3; n.dy += (Y - n.dy) * t3;
        n.scale = 1 + (s - 1) * 0.5 * t3; n.zd = Z;
      } else { n.vis = 1; n.scale = 1; n.zd = 0; }
    }

    // lens: follows the cursor, pulled into the nearest node
    let lx = pointer.x, ly = pointer.y, ls = pointer.inside ? 0.45 : 0;
    if (pointer.inside && !landing) {
      let best = null, bestD = 160;
      for (const n of nodes) {
        if (n.appear < 0.5) continue;
        const [x, y] = toScreen(n.dx, n.dy);
        const d = Math.hypot(x - pointer.x, y - pointer.y);
        if (d < bestD) { best = [x, y]; bestD = d; }
      }
      if (best) {
        const p = 1 - bestD / 160, pull = p * p * (3 - 2 * p);
        lx += (best[0] - lx) * pull * 0.75; ly += (best[1] - ly) * pull * 0.75;
        ls += pull * 0.5;
      }
    } else if (selected && !selected.isSkill) {
      [lx, ly] = toScreen(selected.dx, selected.dy);
      ls = 0.5;
    }
    if (reduceMotion) ls *= 0.4;
    const K = 160, D = 2 * Math.sqrt(K);
    if (lens.s < 0.01 && ls > 0) { lens.x = lx; lens.y = ly; }
    lens.vx += (K * (lx - lens.x) - D * lens.vx) * dt;
    lens.vy += (K * (ly - lens.y) - D * lens.vy) * dt;
    lens.x += lens.vx * dt; lens.y += lens.vy * dt;
    lens.s = ease(lens.s, ls, 6, dt);

    field.render({ lensX: lens.x, lensY: lens.y, strength: lens.s, panX: -cam.x * cam.z * 0.35, panY: -cam.y * cam.z * 0.35 });
    draw(t);
    requestAnimationFrame(frame);
  }

  // ------------------------------------------------------------------ draw
  function drawNode(n, rad, hair) {
    if (n.appear < 0.01) return;
    const a = n.focus * n.appear * n.vis, r = rad(n) * n.scale;
    if (a < 0.01) return;
    if (n.hover > 0.01) {
      ctx.fillStyle = `rgba(0,0,0,${0.07 * n.hover * a})`;
      ctx.beginPath(); ctx.arc(n.dx, n.dy, r + 4.5, 0, Math.PI * 2); ctx.fill();
    }
    if (n.mark > 0.01) {                         // entries that use the open skill
      ctx.strokeStyle = `rgba(0,0,0,${0.8 * n.mark * a})`; ctx.lineWidth = hair * 1.3;
      ctx.beginPath(); ctx.arc(n.dx, n.dy, r + 2.5 + 1.5 * n.mark, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.fillStyle = `rgba(0,0,0,${a})`;
    ctx.beginPath(); ctx.arc(n.dx, n.dy, r, 0, Math.PI * 2); ctx.fill();
  }

  // 3D: the bottle as faceted, see-through glass. Facets are lit on both sides (it has no outside),
  // and facets, lines and circles are painted back to front, so the near wall veils the far one.
  const LIGHT = norm3([-0.55, -0.7, 0.45]);
  function draw3D(hair, rad, segs3) {
    const M = model, f = M.tip * 2.8;
    const P = (p) => { const r = rot3(p), s = f / (f - r[2]); return [r[0] * s, r[1] * s, r[2], r]; };
    const eps = M.tip * 0.012;
    const front = (z) => { const k = Math.max(0, Math.min(1, (z / M.tip + 0.35) / 0.6)); return k * k * (3 - 2 * k); };
    const items = [], scr = [];
    const fill = Math.min(1, t3 * 1.1) ** 3;
    if (fill > 0.004) for (const tri of M.tris) {
      const a = P(tri[0]), b = P(tri[1]), c = P(tri[2]);
      scr.push([a, b, c]);
      const nn = norm3(cross3(sub3(b[3], a[3]), sub3(c[3], a[3])));
      const lam = Math.abs(dot3(nn, LIGHT)), g = Math.round(112 + 140 * lam * lam);   // hard light: facets read
      const al = fill * (0.4 + 0.36 * (1 - Math.abs(nn[2])));    // walls seen edge-on look denser, like glass
      items.push({ z: (a[2] + b[2] + c[2]) / 3, draw: () => {
        ctx.fillStyle = `rgba(${g},${g},${g},${al})`;
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.closePath(); ctx.fill();
      } });
    }
    if (fill > 0.004) for (const [p0, p1] of M.mesh) {
      const a = P(p0), b = P(p1);
      items.push({ z: (a[2] + b[2]) / 2 + eps * 0.5, draw: () => {
        ctx.strokeStyle = `rgba(0,0,0,${0.07 * fill})`; ctx.lineWidth = 0.7 * hair;
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      } });
    }
    M.lines.forEach((L) => {
      if (L.a.appear < 0.5 && !L.tree) return;
      if (L.tree && L.b.appear < 0.01) return;
      const lit = related && related.has(L.a) && related.has(L.b);
      const n = L.list.length - 1, upto = L.tree ? n : Math.max(1, Math.round(n * Math.min(1, t3 * 1.2)));
      const pts = L.list.map((q, i) => {
        const [X, Y, Z] = P(q);
        if (!L.tree) return [X, Y, Z];
        const t = i / n, lx = L.a.d2x + (L.b.d2x - L.a.d2x) * t, ly = L.a.d2y + (L.b.d2y - L.a.d2y) * t;
        return [lx + (X - lx) * t3, ly + (Y - ly) * t3, Z];
      });
      for (let i = 1; i <= upto; i++) {
        const p0 = pts[i - 1], p1 = pts[i], z = (p0[2] + p1[2]) / 2, v = 1 - t3 * (1 - (0.55 + 0.45 * front(z)));
        const base = (L.tree ? (lit ? 0.9 : 0.6) * L.b.appear : (lit ? 0.7 : 0.34) * t3) * Math.min(L.a.focus, L.b.focus) * v;
        if (v > 0.75) segs3.push([p0[0], p0[1], p1[0], p1[1]]);
        items.push({ z: z + eps, draw: () => {
          ctx.strokeStyle = `rgba(0,0,0,${base})`; ctx.lineWidth = (lit ? 1.6 : L.tree ? 1.2 : 0.9) * hair;
          ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke();
        } });
      }
    });
    // a circle dims with every wall of glass in front of it
    const inTri = (x, y, [a, b, c]) => {
      const s1 = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]), s2 = (c[0] - b[0]) * (y - b[1]) - (c[1] - b[1]) * (x - b[0]), s3 = (a[0] - c[0]) * (y - c[1]) - (a[1] - c[1]) * (x - c[0]);
      return (s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0);
    };
    for (const n of nodes) {
      let walls = 0;
      for (const T of scr) if (T[0][2] > n.zd + eps && T[1][2] > n.zd + eps && T[2][2] > n.zd + eps && inTri(n.dx, n.dy, T)) walls++;
      n.vis = 1 - t3 * (1 - [1, 0.62, 0.36][Math.min(2, walls)]);
      n.walls = walls;
      if (walls) items.push({ z: n.zd + eps * 3, draw: () => drawNode(n, rad, hair) });
    }
    // a soft shadow under the whole bottle, so it lifts off the page
    if (fill > 0.01) {
      ctx.save();
      ctx.shadowColor = `rgba(0,0,0,${0.14 * fill})`;
      ctx.shadowBlur = 40 * dpr; ctx.shadowOffsetY = 20 * dpr; ctx.shadowOffsetX = 6 * dpr;
      ctx.fillStyle = `rgba(250,250,250,${fill})`;
      ctx.beginPath();
      for (const tri of M.tris) {
        const a = P(tri[0]), b = P(tri[1]), c = P(tri[2]);
        const cw = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0;   // all one way round, so they add up
        ctx.moveTo(a[0], a[1]); if (cw) { ctx.lineTo(c[0], c[1]); ctx.lineTo(b[0], b[1]); } else { ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); }
        ctx.closePath();
      }
      ctx.fill();
      ctx.restore();
    }
    items.sort((p, q) => p.z - q.z).forEach((it) => it.draw());
    // circles with nothing in front of them go on top, whole
    nodes.filter((n) => !n.walls).sort((p, q) => p.zd - q.zd).forEach((n) => drawNode(n, rad, hair));
  }

  function draw(t) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, graphCanvas.width, graphCanvas.height);
    const z = cam.z;
    ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * (W / 2 - cam.x * z), dpr * (H / 2 - cam.y * z));
    const hair = 1 / z;
    ctx.lineCap = "round";
    const rad = (n) => (n === root ? rootR : st(n).r) * (0.35 + 0.65 * n.appear) * (1 + n.hover * 0.25);

    const segs3 = [];
    const solid = model && t3 > 0.001;
    if (solid) draw3D(hair, rad, segs3);

    // edges: straight hairlines between circle rims
    if (!solid) for (const [p, c] of edges) {
      if (c.appear < 0.01) continue;
      const lit = related && related.has(p) && related.has(c);
      const a = (lit ? 0.7 : 0.3) * Math.min(p.focus, c.focus) * c.appear;
      const vx = c.dx - p.dx, vy = c.dy - p.dy, len = Math.hypot(vx, vy);
      const rp = rad(p) + 3, rc = rad(c) + 3;
      if (len <= rp + rc) continue;
      const ux = vx / len, uy = vy / len;
      ctx.strokeStyle = `rgba(0,0,0,${a})`;
      ctx.lineWidth = lit ? hair * 1.4 : hair;
      ctx.beginPath(); ctx.moveTo(p.dx + ux * rp, p.dy + uy * rp); ctx.lineTo(c.dx - ux * rc, c.dy - uy * rc); ctx.stroke();
    }

    // circles (in 3D they're drawn inside draw3D, in depth order with the faces)
    if (!solid) for (const n of nodes) drawNode(n, rad, hair);

    // in 3D, each label keeps its side of the circle unless a line or circle runs into it
    if (model && t3 > 0.5) {
      const free = (n, kind) => {
        const r = labelRect(n, kind, n.dx, n.dy), pr = { x0: r.x0 - 3, x1: r.x1 + 3, y0: r.y0 - 2, y1: r.y1 + 2 };
        if (segs3.some((q) => segRect(q[0], q[1], q[2], q[3], pr))) return false;
        return !nodes.some((m) => m.vis > 0.3 && rectCircle(r, m.dx, m.dy, st(m).r * m.scale + 3));
      };
      const taken = [labelRect(root, "below", root.dx, root.dy)];
      const clearOf = (n, kind) => { const r = labelRect(n, kind, n.dx, n.dy); return !taken.some((q) => rectsOverlap(r, q, 4)); };
      for (const n of nodes.slice().sort((p, q) => p.depth - q.depth)) {
        if (n === root || n.vis < 0.55) continue;
        const side = n.dx >= 0 ? "right" : "left";
        const prefs = [side, n.dy >= 0 ? "below" : "above", side === "right" ? "left" : "right", n.dy >= 0 ? "above" : "below",
          "belowRight", "belowLeft", "aboveRight", "aboveLeft"];
        if (!(n.kind3 && free(n, n.kind3) && clearOf(n, n.kind3)))
          n.kind3 = prefs.find((k) => free(n, k) && clearOf(n, k)) || prefs.find((k) => clearOf(n, k)) || n.kind3 || side;
        taken.push(labelRect(n, n.kind3, n.dx, n.dy));
      }
    }

    // labels
    ctx.textBaseline = "middle";
    for (const n of nodes) {
      if (n.appear < 0.05) continue;
      const la = labelAlpha(n) * Math.max(0, Math.min(1, (n.vis - 0.45) / 0.45));   // only the near side of the glass
      if (la < 0.02) continue;
      const s = st(n);
      const shift = n === root ? rootR - s.r : 0;    // the center circle is bigger before opening
      const r = labelRect(n, kindOf(n), n.dx, n.dy + shift);
      ctx.font = fontOf(n);
      ctx.textAlign = r.align;
      ctx.fillStyle = `rgba(0,0,0,${Math.min(1, s.ink + n.hover * 0.3) * n.focus * n.appear * la})`;
      const x = r.align === "left" ? r.x0 : r.align === "right" ? r.x1 : (r.x0 + r.x1) / 2;
      if (t3 > 0.01) {                             // in 3D, a soft outline so labels read over the mesh
        ctx.lineJoin = "round"; ctx.lineWidth = 4 / cam.z;
        ctx.strokeStyle = `rgba(250,250,250,${0.92 * t3 * n.focus * n.appear * la})`;
        ctx.strokeText(n.label, x, (r.y0 + r.y1) / 2 + 0.5);
      }
      ctx.fillText(n.label, x, (r.y0 + r.y1) / 2 + 0.5);
    }

    // before opening: two slow ripples and a prompt under the name
    if (!unlocked) {
      for (const off of [0, 0.5]) {
        const k = (t / 2.4 + off) % 1;
        ctx.strokeStyle = `rgba(0,0,0,${0.45 * (1 - k) * (1 - k)})`; ctx.lineWidth = hair * 1.2;
        ctx.beginPath(); ctx.arc(root.dx, root.dy, rootR + 4 + k * 44, 0, Math.PI * 2); ctx.stroke();
      }
      const r = labelRect(root, "below", root.dx, root.dy + rootR - STYLE.root.r);
      ctx.font = `400 13px ${FONT}`; ctx.textAlign = "center";
      ctx.fillStyle = `rgba(0,0,0,${0.45 + 0.2 * Math.sin(t * 2)})`;
      ctx.fillText("Click to explore", root.dx, r.y1 + 14);
    }

    // keyboard focus ring around the circle and its label
    if (kbdNode && !kbdNode.isSkill && kbdNode.appear > 0.5) {
      const r = labelRect(kbdNode, kindOf(kbdNode), kbdNode.dx, kbdNode.dy), cr = rad(kbdNode);
      const x0 = Math.min(r.x0, kbdNode.dx - cr) - 6, x1 = Math.max(r.x1, kbdNode.dx + cr) + 6;
      const y0 = Math.min(r.y0, kbdNode.dy - cr) - 6, y1 = Math.max(r.y1, kbdNode.dy + cr) + 6;
      ctx.strokeStyle = "rgba(0,0,0,0.9)"; ctx.lineWidth = 2 * hair;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x0, y0, x1 - x0, y1 - y0, 8); else ctx.rect(x0, y0, x1 - x0, y1 - y0);
      ctx.stroke();
    }
  }

  // ------------------------------------------------------------------ boot
  resize();
  cam.x = target.x; cam.y = target.y; cam.z = target.z * 0.9;
  for (const n of nodes) { n.dx = n.x; n.dy = n.y; }
  // labels are measured, so lay out again once the web font has arrived
  if (document.fonts && document.fonts.load) {
    Promise.all(["400", "500", "600"].map((w) => document.fonts.load(`${w} 14px "IBM Plex Sans"`)))
      .then(() => { layout(); if (!userMoved) refit(); }).catch(() => {});
  }
  if (location.hash) setTimeout(fromHash, reduceMotion ? 0 : 900);
  requestAnimationFrame(frame);
})();
