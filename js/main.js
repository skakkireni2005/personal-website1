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

  // ------------------------------------------------------------------ 3D: the closed graph
  // The flat drawing lives in the plane, and the plane is a sphere missing one point. In 3D the
  // graph is filled in until every region is a triangle (only lines that cross nothing are added)
  // and wrapped onto a ball: you at the front, the outermost entries in a ring behind, joined
  // across the back. Every entry then connects to its neighbours all the way round, and the
  // result is a triangulated sphere: V - E + F = 2.
  let mode3 = false, t3 = 0, model = null;
  const rot = { yaw: 0, pitch: 0, vy: 0, vp: 0 };
  let rotAim = null, rotating = false;
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const arc = (A, B, steps) => Array.from({ length: steps + 1 }, (_, i) => norm3([0, 1, 2].map((j) => A[j] * (1 - i / steps) + B[j] * (i / steps))));
  function arcsCross(A, B, C, D) {                // do two great-circle arcs cross (not at an end)?
    const n1 = cross3(A, B), n2 = cross3(C, D), p0 = norm3(cross3(n1, n2));
    for (const p of [p0, p0.map((x) => -x)]) {
      const on = (X, Y, n) => dot3(cross3(X, p), n) > 1e-9 && dot3(cross3(p, Y), n) > 1e-9;
      if (on(A, B, n1) && on(C, D, n2)) return true;
    }
    return false;
  }

  function build3D() {
    const P = nodes.map((n) => [n.x, n.y]), N = P.length;
    const id = new Map(nodes.map((n, i) => [n, i]));
    const key = (a, b) => (a < b ? a + "," + b : b + "," + a);
    const all = edges.map(([p, c]) => [id.get(p), id.get(c)]), has = new Set(all.map(([a, b]) => key(a, b)));
    const seg = (a, b) => [P[a][0], P[a][1], P[b][0], P[b][1]];
    // 1. fill in the flat drawing: shortest lines first, only if they cross nothing and touch no circle
    const pairs = [];
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) if (!has.has(key(i, j))) pairs.push([i, j, Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1])]);
    pairs.sort((x, y) => x[2] - y[2]);
    for (const [i, j] of pairs) {
      const sg = seg(i, j);
      let ok = true;
      for (let k = 0; k < N && ok; k++) if (k !== i && k !== j && distPointSeg(P[k][0], P[k][1], sg[0], sg[1], sg[2], sg[3]) < st(nodes[k]).r + 4) ok = false;
      for (const [c, d] of all) { if (!ok) break; if (c !== i && c !== j && d !== i && d !== j && segsCross(sg, seg(c, d))) ok = false; }
      if (ok) { all.push([i, j]); has.add(key(i, j)); }
    }
    // 2. the outermost entries (the convex hull) form a ring; join it across the back, zigzag
    const order = P.map((_, i) => i).sort((a, b) => P[a][0] - P[b][0] || P[a][1] - P[b][1]);
    const turn = (o, a, b) => (P[a][0] - P[o][0]) * (P[b][1] - P[o][1]) - (P[a][1] - P[o][1]) * (P[b][0] - P[o][0]);
    const lo = [], hi = [];
    for (const i of order) { while (lo.length > 1 && turn(lo[lo.length - 2], lo[lo.length - 1], i) <= 0) lo.pop(); lo.push(i); }
    for (const i of order.slice().reverse()) { while (hi.length > 1 && turn(hi[hi.length - 2], hi[hi.length - 1], i) <= 0) hi.pop(); hi.push(i); }
    const hull = lo.slice(0, -1).concat(hi.slice(0, -1)), h = hull.length;
    const back = [];
    for (let a = 1, b = h - 1, t = 0; b - a >= 2; t ^= 1) {
      if (!has.has(key(hull[a], hull[b]))) { back.push([hull[a], hull[b]]); has.add(key(hull[a], hull[b])); }
      if (t) a++; else b--;
    }
    // 3. onto a ball: same direction as in the flat drawing, and the further out a circle is there,
    // the further round the ball it sits (you at the front, entries just past the side)
    const PSI = [0, 34, 66, 98].map((d) => (d * Math.PI) / 180);
    const U = nodes.map((n) => {
      const psi = PSI[Math.min(n.depth, PSI.length - 1)];
      return [Math.cos(n.ang) * Math.sin(psi), Math.sin(n.ang) * Math.sin(psi), Math.cos(psi)];
    });
    const ext = Math.max(...nodes.map((n) => Math.hypot(n.x, n.y)));
    // the surface: a sphere pulled out into one pointed arm per category (toward its entries) and
    // flattened front to back, like a star. Pulling a sphere never tears it, so lines that don't
    // cross on the sphere don't cross on this either.
    const FLAT = 0.62;
    const arms = nodes.filter((n) => n.level === "category").map((c) => {
      const kids = c.children.map((k) => U[id.get(k)]);
      const axis = norm3([0, 1, 2].map((j) => kids.reduce((a, u) => a + u[j], 0)));
      const spread = Math.max(0.12, ...kids.map((u) => Math.acos(Math.max(-1, Math.min(1, dot3(u, axis))))));
      return { axis, w: spread * 1.15 + 0.36 };
    });
    const shape = (u) => {
      let k = 0.66;                               // cone-shaped arms: straight sides, a sharp point
      for (const a of arms) { const al = Math.acos(Math.max(-1, Math.min(1, dot3(u, a.axis)))); k += 1.7 * Math.max(0, 1 - al / a.w) ** 1.45; }
      return k;
    };
    const R = ext * 0.42;
    const surf = (u) => { const k = shape(u) * R; return [u[0] * k, u[1] * k, u[2] * k * FLAT]; };
    nodes.forEach((n, i) => { n.u3 = U[i]; n.p3 = surf(U[i]); });
    // keep only added lines that cross nothing on the ball
    const lines = all.slice(0, edges.length);
    for (const [a, b] of all.slice(edges.length).concat(back)) {
      if (lines.some(([c2, d]) => c2 !== a && c2 !== b && d !== a && d !== b && arcsCross(U[a], U[b], U[c2], U[d]))) continue;
      lines.push([a, b]);
    }
    // faces, traced from the order of lines around each circle on the ball
    const darts = [];
    lines.forEach(([a, b]) => { darts.push([a, b], [b, a]); });
    const around = new Map();
    darts.forEach(([a, b], k) => {
      const A = U[a], t = U[b].map((x, j) => x - dot3(A, U[b]) * A[j]);
      const e1 = norm3(cross3(A, Math.abs(A[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), e2 = cross3(A, e1);
      darts[k].ang = Math.atan2(dot3(t, e2), dot3(t, e1));
      if (!around.has(a)) around.set(a, []);
      around.get(a).push(k);
    });
    const next = new Array(darts.length);
    for (const list of around.values()) { list.sort((x, y) => darts[x].ang - darts[y].ang); list.forEach((d, k) => (next[d] = list[(k + 1) % list.length])); }
    const seen = new Array(darts.length).fill(false), faceDarts = [];
    for (let s0 = 0; s0 < darts.length; s0++) {
      if (seen[s0]) continue;
      const fd = []; let d = s0;
      do { seen[d] = true; fd.push(d); d = next[d ^ 1]; } while (d !== s0);
      faceDarts.push(fd);
    }
    const F = faceDarts.length;

    // every line as a few straight pieces along the surface (few, so faces stay flat and sharp)
    const SEG = 7;
    const L3 = lines.map(([a, b], e) => ({
      a: nodes[a], b: nodes[b], tree: e < edges.length,
      list: arc(U[a], U[b], SEG).map((u) => ({ u, p: surf(u) })), faces: [],
    }));
    // faces: the regions between lines, each a flat-shaded patch; which way is "out" is fixed here
    const newell = (P) => {
      let x = 0, y = 0, z = 0;
      for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; x += (a[1] - b[1]) * (a[2] + b[2]); y += (a[2] - b[2]) * (a[0] + b[0]); z += (a[0] - b[0]) * (a[1] + b[1]); }
      return [x, y, z];
    };
    const nodeFaces = nodes.map(() => []);
    const faces = faceDarts.map((fd, fi) => {
      const ds = fd.map((d) => ({ e: d >> 1, rev: (d & 1) === 1 }));
      ds.forEach(({ e }) => { L3[e].faces.push(fi); });
      fd.forEach((d) => nodeFaces[darts[d][0]].push(fi));
      const P = [];
      for (const { e, rev } of ds) { const seq = rev ? L3[e].list.slice().reverse() : L3[e].list; for (let i = 0; i < seq.length - 1; i++) P.push(seq[i].p); }
      const nrm = newell(P), c = [0, 1, 2].map((j) => P.reduce((acc, q) => acc + q[j], 0) / P.length);
      return { ds, sign: dot3(nrm, c) >= 0 ? 1 : -1 };
    });
    nodes.forEach((n, i) => (n.faces3 = nodeFaces[i]));
    const extra = L3.filter((L) => !L.tree);
    const tip = Math.max(...L3.flatMap((L) => L.list).map((q) => Math.hypot(q.p[0], q.p[1], q.p[2])));
    model = { tip, flat: FLAT, lines: L3, faces, extra, V: N, E: lines.length, F };
  }

  function rot3(v) {
    const cy = Math.cos(rot.yaw), sy = Math.sin(rot.yaw), cp = Math.cos(rot.pitch), sp = Math.sin(rot.pitch);
    const x = v[0] * cy + v[2] * sy, z1 = -v[0] * sy + v[2] * cy;
    return [x, v[1] * cp - z1 * sp, v[1] * sp + z1 * cp];
  }
  function proj(p) {
    const r = rot3(p), f = model.tip * 2.8, s = f / (f - r[2]);
    return [r[0] * s, r[1] * s, r[2], s];
  }
  // how much a point on the skin faces you (1) or faces away (0)
  // (the skin is flattened front to back, so its outward normal tilts toward the viewer more than u does)
  const normal = (u) => norm3([u[0], u[1], u[2] / model.flat]);
  const facing = (u) => { const z = rot3(normal(u))[2]; const k = Math.max(0, Math.min(1, (z + 0.25) / 0.45)); return k * k * (3 - 2 * k); };
  // turn toward a circle, but only partway from the nearer broad face (front or back), so the shape
  // stays readable instead of going edge-on
  function faceAim(n) {
    const [x, y, z] = normal(n.u3);
    const face = z >= 0 ? 0 : Math.PI;
    const full = Math.atan2(-x, z), pitch = Math.atan2(y, Math.hypot(x, z));
    const yaw = face + 0.45 * wrapPi(full - face);
    return { yaw: rot.yaw + wrapPi(yaw - rot.yaw), pitch: Math.max(-0.6, Math.min(0.6, 0.45 * pitch)) };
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
      ? `Drag to turn it. Filled in and closed up, your graph wraps a closed surface: ${model.V} vertices − ${model.E} edges + ${model.F} faces = ${model.V - model.E + model.F}.`
      : hint2D;
    rotAim = on ? (selected && !selected.isSkill ? faceAim(selected) : null)
                : { yaw: Math.round(rot.yaw / (2 * Math.PI)) * 2 * Math.PI, pitch: 0 };
    if (on && !selected) { rot.yaw = 0; rot.pitch = 0; rotAim = { yaw: -0.38, pitch: 0.28 }; }   // turn a little so it reads as a ball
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
      const k = 0.007;
      rot.yaw += (e.clientX - prev.x) * k; rot.pitch -= (e.clientY - prev.y) * k;
      rot.pitch = Math.max(-1.35, Math.min(1.35, rot.pitch));
      rot.vy = (e.clientX - prev.x) * k * 60; rot.vp = -(e.clientY - prev.y) * k * 60;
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
        rot.yaw += (rotAim.yaw - rot.yaw) * k; rot.pitch += (rotAim.pitch - rot.pitch) * k;
        rot.vy = rot.vp = 0;
      } else if (!rotating) {
        rot.yaw += rot.vy * dt; rot.pitch = Math.max(-1.35, Math.min(1.35, rot.pitch + rot.vp * dt));
        rot.vy *= Math.exp(-dt * 2.5); rot.vp *= Math.exp(-dt * 2.5);
        if (!reduceMotion && mode3 && !hovered && !selected && !kbdNode) rot.yaw += 0.12 * dt * Math.min(1, t3 * 1.5);   // a slow turn, so it reads as 3D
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
        n.vis = 1 + (facing(n.u3) - 1) * t3; n.scale = 1 + (s - 1) * 0.5 * t3; n.zd = Z;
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

  // 3D: a solid, faceted star. Faces are flat-shaded by a light from the upper left; only the side
  // facing you is drawn, and faces, lines and circles are painted back to front, so the near side
  // covers the far side the way a real object does.
  const LIGHT = norm3([-0.72, -0.62, 0.32]);       // low, from the upper left, so facets read clearly
  function draw3D(hair, rad, segs3) {
    const M = model, eps = M.tip * 0.025;
    // every line's points: on screen (morphing from the flat drawing for your own lines) and in depth
    const LP = M.lines.map((L) => {
      const n = L.list.length - 1;
      return L.list.map((q, i) => {
        const r = rot3(q.p), [X, Y] = proj(q.p);
        let x = X, y = Y;
        if (L.tree) {
          const t = i / n, lx = L.a.d2x + (L.b.d2x - L.a.d2x) * t, ly = L.a.d2y + (L.b.d2y - L.a.d2y) * t;
          x = lx + (X - lx) * t3; y = ly + (Y - ly) * t3;
        }
        return [x, y, r];
      });
    });
    const items = [], front = [];
    const fill = Math.min(1, t3 * 1.15) ** 2;
    for (const f of M.faces) {
      const pts = [];
      for (const { e, rev } of f.ds) { const seq = rev ? LP[e].slice().reverse() : LP[e]; for (let i = 0; i < seq.length - 1; i++) pts.push(seq[i]); }
      let x = 0, y = 0, z = 0, depth = 0;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i][2], b = pts[(i + 1) % pts.length][2];
        x += (a[1] - b[1]) * (a[2] + b[2]); y += (a[2] - b[2]) * (a[0] + b[0]); z += (a[0] - b[0]) * (a[1] + b[1]);
        depth += a[2];
      }
      const nn = norm3([x * f.sign, y * f.sign, z * f.sign]);
      f.nz = nn[2];
      if (f.nz > 0 && fill > 0.004) {
        const lam = 0.5 + 0.5 * dot3(nn, LIGHT), g = Math.round(192 + 62 * lam * lam); // soft wrap light: no flat dark sides
        front.push(pts);
        items.push({ z: depth / pts.length, draw: () => {
          ctx.fillStyle = `rgba(${g},${g},${g},${fill})`;
          ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); ctx.fill();
        } });
      }
    }
    const seenBy = (list) => { const m = Math.max(...list.map((fi) => M.faces[fi].nz)); const k = Math.max(0, Math.min(1, (m + 0.02) / 0.14)); return k * k * (3 - 2 * k); };
    // lines: your own darker, the closing ones lighter; hidden where the star turns away
    M.lines.forEach((L, e) => {
      if (L.a.appear < 0.5 && !L.tree) return;
      if (L.tree && L.b.appear < 0.01) return;
      const v = 1 - t3 * (1 - seenBy(L.faces));
      if (v < 0.01) return;
      const lit = related && related.has(L.a) && related.has(L.b);
      const base = (L.tree ? (lit ? 0.85 : 0.5) * L.b.appear : (lit ? 0.6 : 0.24) * t3) * Math.min(L.a.focus, L.b.focus) * v;
      const P = LP[e], n = P.length - 1, upto = L.tree ? n : Math.max(1, Math.round(n * Math.min(1, t3 * 1.2)));
      for (let i = 1; i <= upto; i++) {
        const p0 = P[i - 1], p1 = P[i];
        if (v > 0.5) segs3.push([p0[0], p0[1], p1[0], p1[1]]);
        items.push({ z: (p0[2][2] + p1[2][2]) / 2 + eps, draw: () => {
          ctx.strokeStyle = `rgba(0,0,0,${base})`; ctx.lineWidth = (lit ? 1.5 : L.tree ? 1.1 : 0.9) * hair;
          ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke();
        } });
      }
    });
    // a soft shadow under the whole star, so it lifts off the page
    if (front.length && fill > 0.01) {
      ctx.save();
      ctx.shadowColor = `rgba(0,0,0,${0.16 * fill})`;
      ctx.shadowBlur = 38 * dpr; ctx.shadowOffsetY = 18 * dpr; ctx.shadowOffsetX = 6 * dpr;
      ctx.fillStyle = `rgba(250,250,250,${fill})`;
      ctx.beginPath();
      for (const pts of front) { pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); }
      ctx.fill();
      ctx.restore();
    }
    items.sort((p, q) => p.z - q.z).forEach((it) => it.draw());
    // circles go on top: shown where one of their faces looks at you, far ones first
    for (const n of nodes) n.vis = 1 - t3 * (1 - seenBy(n.faces3));
    nodes.slice().sort((p, q) => p.zd - q.zd).forEach((n) => drawNode(n, rad, hair));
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
        if (n === root || n.vis < 0.35) continue;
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
      const la = labelAlpha(n) * Math.max(0, (n.vis - 0.35) / 0.65);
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
