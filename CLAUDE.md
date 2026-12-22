# Personal website — skakkireni.com

Saisujith Kakkireni's personal site. Used on résumés and job applications; holds both
professional and personal information.

The owner describes **what** he wants; how it's built is up to Claude. Keep it working,
keep it simple, and explain changes in plain terms.

## Concept

The site opens on a compact **summary page** (inspired by the top of nickchanng.com, more compact):
name, links (LinkedIn, GitHub, résumé), "ECE @ Cornell University, B.S. & M.Eng.", interests,
Experience cards and two Project cards. The name "decrypts" (letters flicker through logic symbols
and settle) on load, on hover and every ~12 s. A handwritten (Caveat) "click here to learn more"
points at the name. Clicking the name or a card **vacuums** the page into the top-left corner (the
name becomes the small corner name, everything else shrinks into it) while the graph unfolds behind.
In graph mode the corner shows the name + link icons; the name or "Summary" goes back. All of this
is `js/landing.js`; cards are built from `data.js` (`short` is the one-line card description).

Behind it, the whole site is **one explorable graph** (think Obsidian's graph view).

- Opening the graph unfolds it outward from the root node. Two big hubs hang off the root:
  **Professional** and **Personal**. Recruiters must instantly know what to click.
- It must look like a **graph: circles joined by straight lines**, radiating from the center
  node, not a left-to-right tree or an outline (owner rejected both).
- Professional → Experience (General Atomics, SpaceX, Amazon, NVIDIA), Projects (Single-Core CPU
  vs. Accelerator, Multi-Core System, Optimized Matrix Multiply), Education (Oxford Academy,
  Cornell B.S. ECE, Cornell M.Eng. ECE). Structure chosen by the owner.
- Personal side: interests, places, hobbies.
- **Skills are not circles on the graph.** They're listed in each entry's panel; opening a skill
  highlights (and rings) every entry that uses it.
- **Nothing overlaps and no lines cross** (owner's explicit requirement). So the layout is radial
  and deterministic, not a force simulation: each branch owns a wedge, rings are spaced so lines
  stay in their wedge, and `validate()` in main.js checks circles, lines and labels and spreads
  the graph out until everything fits. Don't add cross links between branches; they would cross.
- **Two graphs, 2D and Klein** (owner's decision; a "2D / Klein" switch at the bottom left of graph mode).
  - **2D** is the radial tree described here: flat, no crossings. This is the default.
  - **Klein** is the same graph embedded on a Klein bottle (the `data-dim="3d"` mode in code).
    The entries are placed on the bottle's fundamental square, then extra lines are added
    (shortest first, only ones that cross nothing on the surface) until every region is a
    triangle: V − E + F = 0 (currently 22 − 66 + 44). It is drawn like a glass bottle standing
    on a table: round bulb at the bottom with the root at its widest point, neck arching over
    the top and back down into the bulb, see-through grey facets, nodes dimmed by how many glass
    walls are in front of them. Where the bottle passes through itself lines only look like they
    cross; that's accepted here (owner: crossings only matter in 2D). Drag tumbles it on any axis,
    shift-drag or a two-finger twist rolls it, it spins slowly on its own, and selecting an entry
    turns the bottle to it while keeping it upright. It replaced an earlier closed "star" (sphere
    with one arm per category, V − E + F = 2), commit 4a48d25. The owner rejected a plain ball,
    a mesh skin with extra dots, and a torus.
  - **Both must stay in step.** Any new node or edge must show up correctly in both views. Both
    are built from `data.js`, so adding content updates both, but after any content or layout
    change check both: 2D still has no overlaps or crossings, and Klein still triangulates with
    V − E + F = 0 (its hint shows the live count).
- Landscape screens put Professional on the right and Personal on the left; portrait (phones)
  puts Professional on top. Nodes can be tugged and spring back.
- Clicking a node opens its content in a side panel (bottom sheet on phones); the URL hash
  (`#spacex`) deep-links to a node and skips the summary, `#graph` opens the bare graph, no hash is
  the summary page, and the back button works between all of them.

## Design rules

- **White theme, lightweight black edges.** Background `#fafafa`, hairline black edges at low
  opacity, solid black circles sized by level. No color accents unless asked.
- Type: IBM Plex Sans (400/500/600), one family. Sentence case; no all-caps labels.
- **Extremely fluid UI.** Everything eases: camera, hover focus, panel, intro. No jumps. Honor
  `prefers-reduced-motion`.
- **Background dot field** (WebGL): a dot grid with a lens that magnifies/darkens dots. The lens
  follows the cursor and is pulled into nearby nodes, so nodes "warp space". Inspired by
  nickchanng.com's effect, but our own code; don't copy his.
- Must work on phones (touch drag, pinch zoom, bottom-sheet panel).

## Structure

No build step and no dependencies: plain scripts (not ES modules) so `index.html` also works
when double-clicked from disk.

```
index.html               page shell
css/style.css            all styles
js/data.js               ← CONTENT: nodes (tree) + skills. Most edits happen here.
js/field.js              WebGL dot-field background
js/main.js               radial layout + overlap check, camera, rendering, interaction, panel
js/landing.js            summary page: cards, name effect, vacuum transition to/from the graph
.nojekyll                tells GitHub Pages to serve files as-is
```

### Adding content

Add a node to `window.GRAPH.nodes` in `js/data.js` with `id`, `parent`, `label`, and optionally
`meta`, `when`, `short` (one line for summary-page cards), `url` (summary card opens this page in a new tab
instead of the graph), `body`, `skills` (ids from `window.GRAPH.skills`) and `also` (related ids, shown
as "See also" in the panel). Entries go three levels down (hub → category → entry). Order in the
file is the order around the graph (top to bottom on each side). Layout is automatic.
The summary page lists every child of `experience`, and the projects named in `data-projects` on
`#landing` in `index.html`. Link URLs live in `window.GRAPH.links`.

## Deploy

GitHub Pages lets browsers keep files for 10 minutes. `index.html` links its CSS and JS with a
version tag (`css/style.css?v=2`); **bump the number on every push that changes CSS or JS**, or
visitors can get a new page with an old stylesheet or script.


GitHub Pages serves the repo root of `main` directly (Settings → Pages → Source: Deploy from a
branch → `main` / `/ (root)`). Every push to `main` goes live in about a minute. No build step.

## Privacy

Don't put the phone number or home address on the site. A public `resume.pdf` should be a
version without the phone number.

## Status / roadmap

- [x] v1 skeleton: graph, dot field, panel, deep links, Pages deploy from `main`
- [x] Graph intro: root node unfolds the graph
- [x] Clean layout: radial graph with no overlaps or crossings; skills in panels
- [x] Summary landing page with vacuum transition into the graph
- [ ] Put a photo inside the landing node
- [ ] Full write-ups per node (projects with diagrams, roles, research)
- [ ] Personal side content
- [x] Public résumé PDF (no phone number) at `resume.pdf`; when the résumé changes, replace it
      with a copy that has the phone number removed
- [ ] Custom domain `skakkireni.com` (Cloudflare Registrar → `CNAME` file + DNS records)
