/*
 * The summary page that opens the site, and its hand-off to the graph.
 *
 *  - Cards are built from js/data.js (Experience = children of "experience"; Projects = the ids in
 *    #landing's data-projects), so content lives in one place.
 *  - The name "decrypts": letters flicker through logic symbols and settle left to right, on load,
 *    on hover and every so often.
 *  - Clicking the name (or a card) pulls the page into the top-left corner like a vacuum while the
 *    graph unfolds behind it. "Summary" (or the small name) brings it back.
 */
(function () {
  "use strict";

  const G = window.GRAPH, SG = window.SiteGraph;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const body = document.body;
  const landing = document.getElementById("landing");
  const nameBtn = landing.querySelector(".hero-name");
  const sheet = landing.querySelector(".sheet");
  const card0 = { backgroundColor: "rgba(255, 255, 255, 0.88)", borderColor: "rgba(0, 0, 0, 0.12)" };
  const card1 = { backgroundColor: "rgba(255, 255, 255, 0)", borderColor: "rgba(0, 0, 0, 0)" };
  const miniName = document.querySelector(".mini-name");
  const byId = (id) => G.nodes.find((n) => n.id === id);

  function el(tag, cls, text) {
    const x = document.createElement(tag);
    if (cls) x.className = cls;
    if (text) x.textContent = text;
    return x;
  }

  // ------------------------------------------------------------------ links
  const ICON = {
    linkedin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-4 0v7h-4v-7a6 6 0 0 1 6-6z"/><rect x="2" y="9" width="4" height="12"/><circle cx="4" cy="4" r="2"/></svg>',
    github: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.4 5.4 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65S8.93 17.38 9 18v4"/><path d="M9 18c-4.51 2-5-2-7-2"/></svg>',
    resume: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M16 13H8M16 17H8M10 9H8"/></svg>',
  };
  const NAME = { linkedin: "LinkedIn", github: "GitHub", resume: "Résumé" };
  document.querySelectorAll(".links").forEach((nav) => {
    ["linkedin", "github", "resume"].forEach((k) => {
      const url = (G.links || {})[k];
      const a = el("a", "icon-link");
      a.innerHTML = ICON[k];
      a.setAttribute("aria-label", NAME[k]);
      a.title = NAME[k];
      if (url) { a.href = url; a.target = "_blank"; a.rel = "noopener"; }
      else { a.setAttribute("aria-disabled", "true"); a.title = NAME[k] + " (link coming soon)"; }
      nav.append(a);
    });
  });

  // ------------------------------------------------------------------ cards
  function card(n, sub, foot) {
    const a = el("a", "card");
    a.dataset.suck = "";
    const title = el("span", "card-title", n.label);
    a.append(title);
    if (sub) a.append(el("span", "card-sub", sub));
    if (foot) a.append(el("span", "card-foot", foot));
    if (n.url) {                                   // a card with a url opens that page instead of the graph
      a.href = n.url; a.target = "_blank"; a.rel = "noopener";
      a.classList.add("external");
      title.insertAdjacentHTML("beforeend", ' <svg class="ext" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>');
      a.setAttribute("aria-label", n.label + " (opens in a new tab)");
    } else {
      a.href = "#" + n.id;
      a.addEventListener("click", (e) => { e.preventDefault(); explore(n.id); });
    }
    return a;
  }
  const expList = landing.querySelector('[data-list="experience"]');
  G.nodes.filter((n) => n.parent === "experience").forEach((n) => expList.append(card(n, n.meta, n.when)));
  const projList = landing.querySelector('[data-list="projects"]');
  (landing.dataset.projects || "").split(",").map((id) => byId(id.trim())).filter(Boolean)
    .forEach((n) => projList.append(card(n, n.short || n.meta, [n.meta, n.when].filter(Boolean).join(", "))));

  // ------------------------------------------------------------------ name decrypt
  const GLYPHS = "01<>/\\|=+*#~^&";
  const letters = [];
  const vis = el("span", "hero-letters");
  vis.setAttribute("aria-hidden", "true");
  nameBtn.dataset.text.split(" ").forEach((word, i) => {
    if (i) vis.append(" ");
    const w = el("span", "word");
    [...word].forEach((c) => { const s = el("span", "ch", c); s.dataset.c = c; letters.push(s); w.append(s); });
    vis.append(w);
  });
  nameBtn.append(vis);

  // each letter keeps its real width while it flickers, so the name never jiggles
  function lockWidths() {
    letters.forEach((s) => { s.style.width = ""; s.textContent = s.dataset.c; s.classList.remove("scr"); });
    letters.forEach((s) => (s.style.width = s.getBoundingClientRect().width + "px"));
  }
  lockWidths();
  if (document.fonts) document.fonts.ready.then(lockWidths);
  let resizeT = 0;
  window.addEventListener("resize", () => { clearTimeout(resizeT); resizeT = setTimeout(() => { stopDecrypt(); lockWidths(); }, 150); });

  let timer = 0;
  function stopDecrypt() { clearInterval(timer); timer = 0; }
  function decrypt() {
    if (reduce || timer || landing.hidden) return;
    let f = 0;
    const settle = (i) => 6 + i * 1.5;            // frame at which letter i lands
    timer = setInterval(() => {
      f++;
      letters.forEach((s, i) => {
        if (f >= settle(i)) {
          if (s.classList.contains("scr")) { s.textContent = s.dataset.c; s.classList.remove("scr"); }
        } else {
          s.textContent = GLYPHS[(Math.random() * GLYPHS.length) | 0];
          s.classList.add("scr");
        }
      });
      if (f > settle(letters.length)) stopDecrypt();
    }, 42);
  }
  nameBtn.addEventListener("mouseenter", decrypt);
  nameBtn.addEventListener("focus", decrypt);
  setTimeout(decrypt, 350);
  setInterval(() => { if (!document.hidden) decrypt(); }, 12000);

  // ------------------------------------------------------------------ hand-off
  const here = () => location.href.split("#")[0];
  let busy = false;
  const shown = () => !landing.hidden;
  const blocks = () => [...landing.querySelectorAll("[data-suck]")];
  const fontPx = (e) => parseFloat(getComputedStyle(e).fontSize);

  // where the big name sits relative to the small one in the corner
  function nameDelta() {
    const a = nameBtn.getBoundingClientRect(), b = miniName.getBoundingClientRect();
    const k = fontPx(miniName) / fontPx(nameBtn);
    return { k, dx: b.left - a.left, dy: b.top + (b.height - a.height * k) / 2 - a.top, tx: b.left + 10, ty: b.top + b.height / 2 };
  }
  function collapsed(b, d) {                       // a block shrunk into the corner
    const r = b.getBoundingClientRect();
    return { transform: `translate(${d.tx - (r.left + r.width / 2)}px, ${d.ty - (r.top + r.height / 2)}px) scale(0.05)`, opacity: 0, filter: "blur(4px)" };
  }
  const open = { transform: "none", opacity: 1, filter: "blur(0px)" };

  // run when every animation has ended, or after `ms` in case the browser stalls them
  function whenDone(anims, ms, fn) {
    let done = false;
    const end = () => { if (!done) { done = true; fn(); } };
    Promise.all(anims.map((a) => a.finished)).then(end, end);
    setTimeout(end, ms);
  }

  function explore(id) {
    if (busy || !shown()) return;
    stopDecrypt(); lockWidths();
    history.pushState(null, "", here() + "#" + (id || "graph"));
    if (reduce) {                                  // no motion: just switch
      landing.hidden = true; body.classList.remove("landing"); SG.open(id);
      return;
    }
    busy = true;
    const d = nameDelta(), dur = 640;
    miniName.style.opacity = "0";                  // the big name becomes this one when it lands
    const anims = [
      sheet.animate([card0, card1], { duration: dur, delay: 120, easing: "ease-in", fill: "forwards" }),
      nameBtn.animate([{ transform: "none" }, { transform: `translate(${d.dx}px, ${d.dy}px) scale(${d.k})` }],
        { duration: dur + 60, easing: "cubic-bezier(0.65, 0, 0.35, 1)", fill: "forwards" }),
    ];
    blocks().forEach((b, i) => anims.push(b.animate([open, collapsed(b, d)],
      { duration: dur, delay: i * 26, easing: "cubic-bezier(0.6, 0, 0.85, 0.25)", fill: "forwards" })));
    // start the graph while the page is still being pulled in, so it reads as one motion
    setTimeout(() => { body.classList.remove("landing"); SG.open(id); }, 360);
    whenDone(anims, dur + 900, () => {
      landing.hidden = true;
      miniName.style.opacity = "";
      anims.forEach((a) => a.cancel());
      busy = false;
    });
  }

  function back(push) {
    if (busy || shown()) return;
    if (push) history.pushState(null, "", here());
    SG.close();
    if (reduce) {
      body.classList.add("landing"); landing.hidden = false; landing.scrollTop = 0;
      return;
    }
    busy = true;
    const from = nameDelta();                      // the corner, measured while it is still laid out
    miniName.style.opacity = "0";
    body.classList.add("landing");
    landing.hidden = false;
    landing.scrollTop = 0;
    const d = nameDelta(), dur = 620;
    d.tx = from.tx; d.ty = from.ty;
    const anims = [
      sheet.animate([card1, card0], { duration: dur, easing: "ease-out", fill: "backwards" }),
      nameBtn.animate([{ transform: `translate(${d.dx}px, ${d.dy}px) scale(${d.k})` }, { transform: "none" }],
        { duration: dur, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "backwards" }),
    ];
    blocks().forEach((b, i) => anims.push(b.animate([collapsed(b, d), open],
      { duration: dur, delay: 80 + i * 22, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "backwards" })));
    whenDone(anims, dur + 1200, () => { miniName.style.opacity = ""; busy = false; decrypt(); });
  }

  nameBtn.addEventListener("click", () => explore(null));
  landing.querySelector(".hand").addEventListener("click", () => explore(null));
  miniName.addEventListener("click", () => back(true));
  document.getElementById("back").addEventListener("click", () => back(true));

  // back/forward buttons: an empty hash means the summary page
  window.addEventListener("popstate", () => {
    if (location.hash.length > 1) {
      if (shown()) { landing.hidden = true; body.classList.remove("landing"); }
    } else if (!shown()) back(false);
  });
})();
