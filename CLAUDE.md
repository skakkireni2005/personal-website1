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
- Professional side: education, experience, research, projects, and skill nodes.
- Personal side: interests, places, hobbies.
- **Bridge edges** connect the two halves (e.g. Aviation ↔ SpaceX). They are drawn dashed and
  are the point of using one graph instead of two.
- Clicking a node opens its content in a side panel (bottom sheet on phones); the URL hash
  (`#spacex`) deep-links to a node and the back button works.

## Design rules

- **White theme, lightweight black edges.** Background `#fafafa`, hairline black edges at low
  opacity, solid black nodes, skill nodes are hollow circles. No color accents unless asked.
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
js/data.js               ← CONTENT: nodes + edges. Most edits happen here.
js/field.js              WebGL dot-field background
js/main.js               force simulation, camera, rendering, interaction, panel
.nojekyll                tells GitHub Pages to serve files as-is
```

### Adding content

Add a node to `window.GRAPH.nodes` in `js/data.js` (`id`, `label`, `group`, `kind`, `meta`,
`body`), then connect it with edges in `window.GRAPH.edges`. Groups: `root`, `professional`,
`personal`, `skill`. Layout is automatic.

## Deploy

GitHub Pages serves the repo root of `main` directly (Settings → Pages → Source: Deploy from a
branch → `main` / `/ (root)`). Every push to `main` goes live in about a minute. No build step.

## Privacy

Don't put the phone number or home address on the site. A public `resume.pdf` should be a
version without the phone number.

## Status / roadmap

- [x] v1 skeleton: graph, dot field, panel, deep links, Pages deploy from `main`
- [x] Landing: name node that unlocks the graph on click
- [ ] Put a photo inside the landing node
- [ ] Full write-ups per node (projects with diagrams, roles, research)
- [ ] Personal side content
- [ ] Public résumé PDF (no phone number) at `resume.pdf`
- [ ] Custom domain `skakkireni.com` (Cloudflare Registrar → `CNAME` file + DNS records)
