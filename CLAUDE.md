# Personal website — skakkireni.com

Saisujith Kakkireni's personal site. Used on résumés and job applications; holds both
professional and personal information.

The owner describes **what** he wants; how it's built is up to Claude. Keep it working,
keep it simple, and explain changes in plain terms.

## Concept

The whole site is **one explorable graph** (think Obsidian's graph view).

- The page opens on the root node alone (Saisujith, with a pulsing ring and "Click to explore").
  Clicking it unlocks the graph, which unfolds outward from it. Two big hubs hang off the root:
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
- Landscape screens put Professional on the right and Personal on the left; portrait (phones)
  puts Professional on top. Nodes can be tugged and spring back.
- Clicking a node opens its content in a side panel (bottom sheet on phones); the URL hash
  (`#spacex`) deep-links to a node and the back button works.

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
.nojekyll                tells GitHub Pages to serve files as-is
```

### Adding content

Add a node to `window.GRAPH.nodes` in `js/data.js` with `id`, `parent`, `label`, and optionally
`meta`, `when`, `body`, `skills` (ids from `window.GRAPH.skills`) and `also` (related ids, shown
as "See also" in the panel). Entries go three levels down (hub → category → entry). Order in the
file is the order around the graph (top to bottom on each side). Layout is automatic.

## Deploy

GitHub Pages serves the repo root of `main` directly (Settings → Pages → Source: Deploy from a
branch → `main` / `/ (root)`). Every push to `main` goes live in about a minute. No build step.

## Privacy

Don't put the phone number or home address on the site. A public `resume.pdf` should be a
version without the phone number.

## Status / roadmap

- [x] v1 skeleton: graph, dot field, panel, deep links, Pages deploy from `main`
- [x] Landing: name node that unlocks the graph on click
- [x] Clean layout: radial graph with no overlaps or crossings; skills in panels
- [ ] Put a photo inside the landing node
- [ ] Full write-ups per node (projects with diagrams, roles, research)
- [ ] Personal side content
- [ ] Public résumé PDF (no phone number) at `resume.pdf`
- [ ] Custom domain `skakkireni.com` (Cloudflare Registrar → `CNAME` file + DNS records)
