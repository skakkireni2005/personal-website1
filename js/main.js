/*
 * The graph: force simulation, camera, rendering and interaction.
 * Plain script (no modules, no build step) so index.html also works when opened
 * straight from disk.
 */
(function () {
  "use strict";

  const FONT = 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const graphCanvas = document.getElementById("graph");
  const ctx = graphCanvas.getContext("2d");
  const field = window.DotField(document.getElementById("field"));
  const panel = document.getElementById("panel");

  // ------------------------------------------------------------------ data
  const byId = new Map();
  const nodes = window.GRAPH.nodes.map((n) => {
    const node = Object.assign({}, n, {
      x: (Math.random() - 0.5) * 4, y: (Math.random() - 0.5) * 4, vx: 0, vy: 0,
      neighbors: new Set(), degree: 0, depth: Infinity,
      appear: reduceMotion ? 1 : 0,   // 0 -> 1 intro scale
      focus: 1,                       // eased opacity (dimmed when something else is hovered)
      hover: 0,                       // eased hover amount
      fixed: false,
    });
    byId.set(n.id, node);
    return node;
  });
  const edges = window.GRAPH.edges
    .filter(([a, b]) => byId.has(a) && byId.has(b))
    .map(([a, b]) => {
      const s = byId.get(a), t = byId.get(b);
      s.neighbors.add(t); t.neighbors.add(s); s.degree++; t.degree++;
      const bridge = (s.group === "personal") !== (t.group === "personal") &&
                     s.group !== "root" && t.group !== "root" &&
                     (s.group === "personal" || t.group === "personal");
      return { s, t, focus: 1, bridge };
    });

  // BFS depth from the root drives the intro cascade
  const root = byId.get("me");
  root.depth = 0;
  const queue = [root];
  while (queue.length) {
    const n = queue.shift();
    n.neighbors.forEach((m) => { if (m.depth === Infinity) { m.depth = n.depth + 1; queue.push(m); } });
  }

  const isHub = (n) => n.id === "professional" || n.id === "personal";
  function radius(n) {
    if (n.group === "root") return unlocked ? 14 : 26;
    if (isHub(n)) return 20;
    if (n.group === "skill") return 3 + Math.sqrt(n.degree) * 0.8;
    return 4 + Math.sqrt(n.degree) * 0.9;
  }

  // Each half of the graph gets its own side of the space.
  const SIDE = { root: 0, professional: 320, skill: 260, personal: -320 };

  // ------------------------------------------------------------------ lock
  // The page opens on the root node alone. Clicking it "unlocks" the graph.
  let unlocked = false;
  let unlockAt = 0;           // seconds since load when the graph was unlocked
  root.appear = 1;
  root.label0 = root.label;
  const hintEl = document.querySelector(".hint");

  let unlock = function () {
    if (unlocked) return;
    unlocked = true;
    unlockAt = (performance.now() - t0) / 1000;
    for (const n of nodes) if (n !== root) { n.x = root.x + (Math.random() - 0.5) * 4; n.y = root.y + (Math.random() - 0.5) * 4; }
    alpha = 1;
    userMoved = false;
    document.body.classList.add("unlocked");
    hintEl.textContent = "Drag to move · scroll to zoom · click a node";
  };

  // ------------------------------------------------------------------ simulation
  let alpha = 1;              // "temperature": high = moving, cools toward 0
  const ALPHA_DECAY = 0.012;

  function step() {
    if (!unlocked || alpha < 0.002) return;
    const n = nodes.length;
    // repulsion
    for (let i = 0; i < n; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < n; j++) {
        const b = nodes[j];
        let dx = b.x - a.x, dy = b.y - a.y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 1) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; d2 = 1; }
        if (d2 > 640000) continue;
        const f = (7000 * alpha) / d2;
        const d = Math.sqrt(d2);
        const fx = (dx / d) * f, fy = (dy / d) * f;
        a.vx -= fx; a.vy -= fy; b.vx += fx; b.vy += fy;
      }
    }
    // springs
    for (const e of edges) {
      const { s, t } = e;
      const dx = t.x - s.x, dy = t.y - s.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const rest = e.bridge ? 200 : (s.group === "root" || t.group === "root") ? 190 : isHub(s) || isHub(t) ? 130 : 95;
      const k = (e.bridge ? 0.012 : 0.05) * alpha;
      const f = (d - rest) * k;
      const fx = (dx / d) * f, fy = (dy / d) * f;
      s.vx += fx; s.vy += fy; t.vx -= fx; t.vy -= fy;
    }
    // side bias + gentle centering
    for (const a of nodes) {
      const sx = a.id === "professional" ? 220 : a.id === "personal" ? -240 : SIDE[a.group];
      a.vx += (sx - a.x) * 0.006 * alpha;
      a.vy += (0 - a.y) * 0.004 * alpha;
    }
    // integrate
    for (const a of nodes) {
      if (a.fixed) { a.vx = a.vy = 0; continue; }
      a.vx *= 0.82; a.vy *= 0.82;
      a.x += a.vx; a.y += a.vy;
    }
    alpha = Math.max(0, alpha - ALPHA_DECAY * alpha);
  }
  function reheat(to) { alpha = Math.max(alpha, to); }

  // ------------------------------------------------------------------ camera
  const cam = { x: 0, y: 0, z: 1 };
  const target = { x: 0, y: 0, z: 1 };
  const panVel = { x: 0, y: 0 };
  let W = 1, H = 1, dpr = 1;

  function toScreen(x, y) { return [(x - cam.x) * cam.z + W / 2, (y - cam.y) * cam.z + H / 2]; }
  function toWorld(sx, sy) { return [(sx - W / 2) / cam.z + cam.x, (sy - H / 2) / cam.z + cam.y]; }
  function clampZoom(z) { return Math.min(3.5, Math.max(0.35, z)); }

  let userMoved = false;   // once the user pans/zooms, stop auto-fitting
  function fitView() {
    if (!unlocked) { target.x = root.x; target.y = root.y; target.z = 1; return; }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of nodes) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); }
    const padX = W < 760 ? 60 : 160, padY = 140;
    const z = clampZoom(Math.min((W - padX * 2) / Math.max(1, x1 - x0), (H - padY * 2) / Math.max(1, y1 - y0), 1.15));
    target.x = (x0 + x1) / 2; target.y = (y0 + y1) / 2; target.z = z;
  }

  // ------------------------------------------------------------------ pointer state
  const pointer = { x: -9999, y: -9999, inside: false };
  const pointers = new Map();     // active pointers for pan / pinch
  let dragNode = null, panning = false, moved = false, downAt = null;
  let pinchStart = null;
  let hovered = null, selected = null;
  const lens = { x: 0, y: 0, vx: 0, vy: 0, s: 0 };

  function hit(sx, sy) {
    let best = null, bestD = Infinity;
    for (const n of nodes) {
      if (n.appear < 0.5) continue;
      const [x, y] = toScreen(n.x, n.y);
      const r = radius(n) * Math.max(cam.z, 0.7) + 8;
      const d = Math.hypot(x - sx, y - sy);
      if (d < r && d < bestD) { best = n; bestD = d; }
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
      dragNode = null; panning = false;
      return;
    }
    moved = false;
    downAt = { x: e.clientX, y: e.clientY };
    const n = hit(e.clientX, e.clientY);
    if (n) { dragNode = n; n.fixed = true; userMoved = true; }
    else { panning = true; panVel.x = panVel.y = 0; }
  });

  graphCanvas.addEventListener("pointermove", (e) => {
    const prev = pointers.get(e.pointerId);
    pointer.x = e.clientX; pointer.y = e.clientY; pointer.inside = true;
    if (prev) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pinchStart && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      userMoved = true;
      zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, clampZoom(pinchStart.z * (d / pinchStart.d)));
      return;
    }
    if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 4) moved = true;

    if (dragNode && moved) {
      const [wx, wy] = toWorld(e.clientX, e.clientY);
      dragNode.x = wx; dragNode.y = wy;
      reheat(0.25);
    } else if (panning && prev) {
      userMoved = true;
      const dx = (e.clientX - prev.x) / cam.z, dy = (e.clientY - prev.y) / cam.z;
      target.x -= dx; target.y -= dy;
      cam.x -= dx; cam.y -= dy;         // pan is 1:1 under the finger
      panVel.x = -dx; panVel.y = -dy;
    } else if (!prev) {
      hovered = hit(e.clientX, e.clientY);
      graphCanvas.style.cursor = hovered ? "pointer" : "grab";
    }
  });

  function endPointer(e) {
    pointers.delete(e.pointerId);
    if (pinchStart) { if (pointers.size < 2) pinchStart = null; return; }
    if (dragNode) {
      dragNode.fixed = false;
      if (!moved) { if (!unlocked && dragNode === root) unlock(); else select(dragNode); }
      dragNode = null;
    } else if (panning) {
      panning = false;
      if (!moved) select(null);
    }
    downAt = null;
    if (e.pointerType !== "mouse") pointer.inside = false;
  }
  graphCanvas.addEventListener("pointerup", endPointer);
  graphCanvas.addEventListener("pointercancel", endPointer);
  graphCanvas.addEventListener("pointerleave", (e) => {
    if (e.pointerType === "mouse" && !pointers.size) { pointer.inside = false; hovered = null; }
  });

  function zoomAt(sx, sy, z) {
    // keep the world point under (sx, sy) fixed while zooming
    const [wx, wy] = [(sx - W / 2) / target.z + target.x, (sy - H / 2) / target.z + target.y];
    target.z = z;
    target.x = wx - (sx - W / 2) / z;
    target.y = wy - (sy - H / 2) / z;
  }
  graphCanvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    userMoved = true;
    const k = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
    zoomAt(e.clientX, e.clientY, clampZoom(target.z * k));
  }, { passive: false });

  // ------------------------------------------------------------------ selection + panel
  function panelOffset() { return W > 760 ? 200 : 0; }   // keep selected node clear of the panel

  function select(n, fromHash) {
    selected = n;
    if (!n) {
      panel.classList.remove("open");
      if (!fromHash && location.hash) history.pushState(null, "", location.pathname + location.search);
      return;
    }
    target.z = Math.max(target.z, 1.25);
    target.x = n.x + panelOffset() / target.z;
    target.y = n.y + (W > 760 ? 0 : 120 / target.z);
    renderPanel(n);
    panel.classList.add("open");
    if (!fromHash && location.hash !== "#" + n.id) history.pushState(null, "", "#" + n.id);
  }

  function renderPanel(n) {
    const el = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text) x.textContent = text; return x; };
    const body = panel.querySelector(".panel-body");
    body.replaceChildren();
    body.append(el("div", "kicker", n.kind || ""), el("h2", "", n.label));
    if (n.meta) body.append(el("div", "meta", n.meta));
    (n.body || []).forEach((p) => body.append(el("p", "", p)));
    const links = [...n.neighbors].sort((a, b) => a.label.localeCompare(b.label));
    if (links.length) {
      body.append(el("div", "kicker connected", "Connected"));
      const list = el("div", "chips");
      links.forEach((m) => {
        const b = el("button", "chip" + (m.group === "personal" ? " personal" : ""), m.label);
        b.addEventListener("click", () => select(m));
        b.addEventListener("mouseenter", () => (hovered = m));
        b.addEventListener("mouseleave", () => (hovered = null));
        list.append(b);
      });
      body.append(list);
    }
    panel.querySelector(".panel-scroll").scrollTop = 0;
  }

  panel.querySelector(".close").addEventListener("click", () => select(null));
  document.getElementById("reset").addEventListener("click", () => { select(null); fitView(); });
  window.addEventListener("keydown", (e) => { if (e.key === "Escape") select(null); });

  function fromHash() {
    const id = decodeURIComponent(location.hash.slice(1));
    if (id && !unlocked) unlock();
    select(byId.get(id) || null, true);
  }
  window.addEventListener("popstate", fromHash);

  // ------------------------------------------------------------------ render
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    graphCanvas.width = Math.round(W * dpr); graphCanvas.height = Math.round(H * dpr);
    field.resize();
  }
  window.addEventListener("resize", resize);

  const ease = (cur, to, rate, dt) => cur + (to - cur) * (1 - Math.exp(-rate * dt));
  let last = performance.now(), t0 = last;

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const elapsed = (now - t0) / 1000;

    step();
    if (!userMoved && !selected && (!unlocked || elapsed - unlockAt < 6)) fitView();

    // pan inertia, then camera spring toward target
    if (!panning && !pinchStart) {
      target.x += panVel.x; target.y += panVel.y;
      panVel.x *= Math.exp(-dt * 6); panVel.y *= Math.exp(-dt * 6);
    }
    cam.x = ease(cam.x, target.x, 9, dt);
    cam.y = ease(cam.y, target.y, 9, dt);
    cam.z = ease(cam.z, target.z, 9, dt);

    // focus: hovered node (or selected node) and its neighborhood stay bright
    const focusNode = hovered || selected;
    for (const n of nodes) {
      const on = !focusNode || n === focusNode || focusNode.neighbors.has(n);
      n.focus = ease(n.focus, on ? 1 : 0.16, 10, dt);
      n.hover = ease(n.hover, n === hovered || n === selected ? 1 : 0, 14, dt);
      if (n !== root) {
        const shown = unlocked && (reduceMotion || elapsed - unlockAt > (n.depth - 1) * 0.2 + 0.05);
        n.appear = reduceMotion ? (shown ? 1 : 0) : ease(n.appear, shown ? 1 : 0, 7, dt);
      }
    }
    for (const e of edges) {
      const on = !focusNode || e.s === focusNode || e.t === focusNode;
      e.focus = ease(e.focus, on ? 1 : 0.12, 10, dt);
    }

    // lens: follows the cursor, pulled into nearby nodes
    let lx = pointer.x, ly = pointer.y, ls = pointer.inside ? 0.45 : 0;
    if (pointer.inside) {
      let best = null, bestD = 170;
      for (const n of nodes) {
        const [x, y] = toScreen(n.x, n.y);
        const d = Math.hypot(x - pointer.x, y - pointer.y);
        if (d < bestD) { best = [x, y]; bestD = d; }
      }
      if (best) {
        const p = 1 - bestD / 170, pull = p * p * (3 - 2 * p);
        lx += (best[0] - lx) * pull * 0.75;
        ly += (best[1] - ly) * pull * 0.75;
        ls += pull * 0.55;
      }
    } else if (selected) {
      [lx, ly] = toScreen(selected.x, selected.y);
      ls = 0.55;
    }
    if (reduceMotion) ls *= 0.4;
    // critically-damped-ish spring: slight lag, no overshoot
    const K = 160, D = 2 * Math.sqrt(K);
    if (lens.s < 0.01 && ls > 0) { lens.x = lx; lens.y = ly; }
    lens.vx += (K * (lx - lens.x) - D * lens.vx) * dt;
    lens.vy += (K * (ly - lens.y) - D * lens.vy) * dt;
    lens.x += lens.vx * dt; lens.y += lens.vy * dt;
    lens.s = ease(lens.s, ls, 6, dt);

    field.render({ lensX: lens.x, lensY: lens.y, strength: lens.s, panX: -cam.x * cam.z * 0.35, panY: -cam.y * cam.z * 0.35 });
    draw();
    requestAnimationFrame(frame);
  }

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // edges: hairline black
    ctx.lineCap = "round";
    for (const e of edges) {
      const ap = Math.min(e.s.appear, e.t.appear);
      if (ap < 0.01) continue;
      const [x1, y1] = toScreen(e.s.x, e.s.y), [x2, y2] = toScreen(e.t.x, e.t.y);
      const highlighted = e.focus > 0.5 && (hovered || selected);
      ctx.strokeStyle = `rgba(0,0,0,${(highlighted ? 0.55 : 0.16) * e.focus * ap})`;
      ctx.lineWidth = highlighted ? 1.1 : 0.8;
      if (e.bridge) ctx.setLineDash([3, 4]); else ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    }
    ctx.setLineDash([]);

    // nodes
    const zs = Math.max(0.75, Math.min(cam.z, 1.6));
    for (const n of nodes) {
      if (n.appear < 0.01) continue;
      const [x, y] = toScreen(n.x, n.y);
      const r = radius(n) * zs * n.appear * (1 + n.hover * 0.35);
      const a = n.focus * n.appear;
      if (n.hover > 0.01) {
        ctx.fillStyle = `rgba(0,0,0,${0.06 * n.hover})`;
        ctx.beginPath(); ctx.arc(x, y, r + 7 * n.hover, 0, Math.PI * 2); ctx.fill();
      }
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
      if (n.group === "skill") {
        ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.fill();
        ctx.strokeStyle = `rgba(0,0,0,${0.75 * a})`; ctx.lineWidth = 1; ctx.stroke();
      } else {
        ctx.fillStyle = `rgba(17,17,17,${a})`; ctx.fill();
      }
    }

    // locked: pulsing ring + prompt under the name
    if (!unlocked) {
      const [x, y] = toScreen(root.x, root.y);
      const r = radius(root) * zs;
      for (const off of [0, 0.5]) {               // two staggered ripples
        const t = ((performance.now() / 1000) / 2.4 + off) % 1;
        ctx.strokeStyle = `rgba(0,0,0,${0.5 * (1 - t) * (1 - t)})`; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(x, y, r + 4 + t * 44, 0, Math.PI * 2); ctx.stroke();
      }
      const pulse = 0.45 + 0.25 * Math.sin(performance.now() / 500);
      ctx.textAlign = "center"; ctx.textBaseline = "top";
      ctx.font = `450 13px ${FONT}`;
      ctx.fillStyle = `rgba(0,0,0,${pulse})`;
      ctx.fillText("Click to explore", x, y + r + 42);
    }

    // labels: hubs always; others fade in with zoom or when in focus
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    for (const n of nodes) {
      if (n.appear < 0.05) continue;
      const big = n.group === "root" || isHub(n);
      const zoomVis = Math.min(1, Math.max(0, (cam.z - 0.55) / 0.35));
      const vis = big ? 1 : Math.max(zoomVis, n.hover, (hovered || selected) && n.focus > 0.5 ? 1 : 0);
      const a = vis * n.focus * n.appear;
      if (a < 0.02) continue;
      const [x, y] = toScreen(n.x, n.y);
      const r = radius(n) * zs * (1 + n.hover * 0.35);
      const size = n.group === "root" ? (unlocked ? 15 : 20) : isHub(n) ? 17 : 12;
      ctx.font = `${big ? 600 : 450} ${size}px ${FONT}`;
      ctx.fillStyle = `rgba(0,0,0,${(big ? 0.9 : 0.62 + n.hover * 0.33) * a})`;
      ctx.fillText(n.label, x, y + r + 6);
    }
  }

  // ------------------------------------------------------------------ boot
  resize();
  fitView();
  cam.x = target.x; cam.y = target.y; cam.z = target.z * 0.85;
  if (reduceMotion) {
    const u = unlock;
    unlock = function () { u(); for (let i = 0; i < 300; i++) step(); };
  }
  if (location.hash) setTimeout(fromHash, reduceMotion ? 0 : 1200);
  requestAnimationFrame(frame);
})();
