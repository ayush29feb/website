# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Static personal site for Ayush Saraf — Staff Software Engineer at Meta Reality Labs, tech lead for
Meta Horizon Hyperscape. Plain HTML/CSS/JS, no build step, no dependencies. Deployed to GitHub Pages
on the custom domain in `CNAME` (ayushsaraf.com; GitHub redirects www to it).

The hero renders a real 3D Gaussian splat scene in WebGL2, written for this site.

## File Structure

- `index.html` — the whole page: hero, Hyperscape, Video models, Tiny World Model, Publications, Agents
- `stylesheet.css` — design tokens plus all layout; light-first with a dark theme
- `js/splats.js` — the Gaussian splat renderer (see below)
- `js/site.js` — theme toggle, section menu, kite & wind background, scroll reveals, lazy video playback
- `images/` — photos, publication media (mp4), and `images/posters/` thumbnails
- `images/og-card-2.jpg` — the link preview (`og:image`, `twitter:image`), 1200×630: name, the
  portrait, the Hyperscape room dissolving into splats, a video-model sample, a tiny-world-model
  frame and a kiter with its wake. It is composed by
  `tools/og/card.html` (open it on the dev server, Download PNG, save as JPEG). Give a new card a
  new filename, since apps cache previews by image URL
- `data/` — BibTeX files for publications, and `ayush.splat`, the hero capture
- `tools/ply_to_splat.py` — converts a 3DGS `.ply` capture into the hero's `.splat` (numpy)
- `.claude/serve.py` + `.claude/launch.json` — dev server that sends `Cache-Control: no-store`

## Cache busting

`index.html` loads `stylesheet.css`, `js/splats.js` and `js/site.js` with a `?v=YYYY-MM-DD` query.
**Bump it whenever any of them changes.** GitHub Pages lets browsers cache them for 10 minutes, so
without a new URL a phone can pair fresh HTML with stale CSS: the menu then renders unstyled, inline
in the page.

## Running Locally

```bash
python3 .claude/serve.py 8777
```

Then open `http://localhost:8777`.

Use this rather than `python -m http.server`: the browser aggressively caches `js/*.js` from a plain
http.server, which silently serves stale code after an edit. Opening `index.html` over `file://`
also degrades the hero — the splat portrait reads pixels from a canvas, which `file://` taints, so
the renderer falls back to the procedural island scene.

## The splat renderer (`js/splats.js`)

A dependency-free 3D Gaussian splatting rasterizer. Per frame it:

1. CPU counting-sorts all gaussians back-to-front by view depth (65536 buckets, skipped when the
   camera has not moved)
2. projects each 3D covariance to a 2D screen covariance with the perspective Jacobian
   (`cov2d = J W Σ Wᵀ Jᵀ`), in the vertex shader
3. eigendecomposes that 2×2 covariance for the major/minor axes, and expands one instanced quad per
   gaussian over its 3σ support
4. composites with premultiplied alpha, depth test off

Gaussian data lives in an `RGBA32F` texture, 4 texels per splat (mean + opacity, covariance, reveal
order, colour), indexed by an instanced `uint` attribute holding the sort order.

Scene sources:

- **Capture** — `data/ayush.splat`, a real 607k-gaussian capture of Ayush. It is streamed
  (`startCapture()`): records are stored most-important first, so the first 5% already reads as the
  figure, and later chunks are appended with `growScene()`, which uploads only the new texture rows.
  It is a frontal capture with little depth (about a sixth of its height), so off-axis it shears
  like a cutout: it drifts about ±0.19 rad (two incommensurate orbits, a bob and a ±5% dolly) and
  drags to ±0.26 rad (`FRAMES.capture`), versus ±0.4 and ±0.7 for the photo relief. That is about
  as far as it goes before the face reads as flat.
- **GTA style** — `data/ayush-gta.splat`, a stylised capture of the same pose. A tap on the figure
  toggles between the two (`CAPTURES`, `styles`). The second style streams in quietly 1.2 s after
  the first finishes (not under Save-Data or 2g); until then a tap is just the local burst.
  It is the default for now: at low resolution the real capture's eyes read oddly.
  `?style=real` starts on the real one. The toggle is a crossfade: both scenes are thrown by the same burst
  (`uSwap` throws everything and holds it out a moment), the outgoing one fading out and the new
  one fading in across it (`uOpacity`, two draws). Each scene owns its texture, sort order and
  vertex array (`prepareScene()`), so both can be sorted and drawn in one frame. Under reduced
  motion it is a plain fade.
  A hand-drawn curly arrow (`.tap-hint`, an inline SVG in the hero) nudges visitors to tap. It
  draws on once the figure has landed, and `placeHint()` pins its tip just off the cheek each
  frame by projecting a point beside the face (from the left side by side, mirrored from the right
  when stacked). The first tap removes it for good (`localStorage.tapHintSeen`).

In `portraitMode` the camera always aims at, and orbits, the figure's own centre; the figure is
placed on the page by a screen-space shift (`uShift`) computed in `framing()`. Do not move it by
aiming the camera elsewhere — that slides the figure across the screen as it sways and views it
obliquely.

The canvas lives inside `.hero` (which clips it) and stops at the top of the render-mode toggle
row (`--foot`), so the figure fades out just above the toggle at every size and never spills into
Hyperscape. The hero slides up under the transparent nav (`--nav-h`) so its backdrop runs to the
top of the page. A stray `}` above `.hero` once dropped the whole rule, and the canvas then sized
to the viewport: on a big screen the figure ran down the page.
- **Photo** — `buildPortrait()` turns `images/ayush.png` into splats: one gaussian per sampled
  opaque pixel on a dome + luminance relief, with a sparse darker shell behind. The fallback when
  the capture cannot be fetched, or via `?scene=photo`.
- **Island** — `buildWorld()`, a procedural floating island. Used when the photo cannot be read
  either, or via `?scene=island`.
- **Any other capture** — drop a `.splat` file on the hero, or pass `?splat=<https url>`.
  `parseSplatFile()` reads the standard 32-byte record layout, normalises it, and switches to free
  orbit.

To replace the capture: `python3 tools/ply_to_splat.py new.ply data/ayush.splat`. The script
assumes y up and the figure facing +z (the camera looking down −z), scales it to 1.6 world units
tall, and centres it where the photo portrait sat. For another style of the same figure, add
`--align data/ayush.splat`: it fits scale and offset on the head and neck silhouette, seen from the
front, so the two line up through the toggle (a stylised body may be wider). Keep the `.ply` out of the repo (`*.ply` is
gitignored); only the converted `.splat` ships. The depth sort is re-run only when the view moves a
few tenths of a degree, since at 600k gaussians it is the frame's main CPU cost.

Render resolution is adaptive (`pickDpr()`, `tuneDpr()`): up to 2x, within a 5M-pixel budget, and
stepped down by 20% at a time if the frame rate stays under 40 after the reveal, never below
1.25x. A step that does not help (the CPU sort is the bottleneck) is undone, and tuning stops. Do
not go back to a low fixed cap: at 1.25x on a retina screen or phone the eyes, only a few pixels
across, are upscaled into smears and look wrong.

Render modes (the hero's segmented control): `0` splats, `1` ellipsoid outlines at 1σ, `2` centers.

Two effects live in the vertex shader. The load-in is a storm reveal (`uReveal`, `uAxis`, `uAsh`,
over `REVEAL_MS`): a reversed disintegration. Each gaussian is blown in along a wind from behind and
to the right, on curling turbulence, as a small ash-coloured flake, and takes its own colour as it
lands. Landing order is patchy (low-frequency noise of the final position) and windward first,
staggered by the random reveal order (`d1.w`). Keep the wind pointing away from the camera: dust
that passes near it projects as huge blobs over the headline. Flake size is capped in flight. Flakes land elastically (overshoot along
the wind, spring back, with a small size pop). The press (`uMouse`, `uRipple`,
`uRadius`) agitates the splats under the pointer in place: they shrink a little, so the cloud shows
its grain, and tremble. Nothing is displaced radially, since pushing splats outward reads as the
face swelling. Hover presses lightly, a held mouse button or a finger fully, and each click or touch
sends one ring of agitation outward. A tap on a phone, or a quick still click on desktop, is an
explosion (`uTap`): how far each gaussian is thrown is a wide gaussian of its screen distance from
the tap (strongest right under it), times spatial noise and a per-gaussian random so the burst is
ragged, never a clean disc. In flight each one wanders on a few sines (Brownian-looking), mostly away
from the camera, then eases back in and lands with the reveal's elastic settle. Taps are read from window touch events (short and nearly still) so scrolling
is untouched; a click only stops the camera drift once the mouse actually drags. During the reveal every gaussian keeps a fine tremor until the last flakes
land (`buzz`), so early arrivals do not freeze while the rest blow in. Both move
splats away from where the depth sort put them; that is acceptable for a scattering cloud. Both are
off under `prefers-reduced-motion`.

Framing is computed from the canvas aspect in `framing()`, not from breakpoints — a narrow canvas
has a narrow horizontal field, so the camera must pull back. Wide viewports also push the subject
right of centre to clear space for the headline.

On phones (≤760px) the hero is **stacked**: the canvas is a stage (`--stage`) above the copy, and
the copy rises about 118px into it. A gradient scrim and a `--bg` text-shadow halo keep the
headline readable where it overlaps the figure (in dark mode a light shirt sits behind white text).
The stylesheet sets `--stacked: 1` on `.hero` in that media query and `framing()` reads it to
centre the figure (band 0). Tablets and narrow desktop windows stay side by side. Side by side, the lede is capped so it
clears the figure; check 812×375, 1024×768 and 1440×900 after changing the hero copy.

Note: the wheel only zooms with ctrl/cmd held (that is also what a trackpad pinch sends). Plain
wheel events must keep scrolling the page, since the hero is nearly full height.

## Design

Tokens live in `:root` in `stylesheet.css`, redefined under `:root[data-theme='dark']`. The theme is
set before first paint by an inline script in `<head>` (localStorage, else `prefers-color-scheme`),
and `js/site.js` dispatches a `themechange` event that the renderer listens for to cross-fade the
GL background.

- Light: warm bone `#f7f6f3`, ink `#17191c`, accent `#a65634`
- Dark: `#111214`, ink `#eceae6`, accent `#e2906a`
- One typeface (Inter), weight carries the hierarchy: 200–350 for display and body, 550–600 for
  emphasis. Keep headings thin and let bold words stand out.
- The nav is fully transparent until scrolled, then gains a blurred surface. It must never read as a
  coloured band against the hero.
- Text tokens meet WCAG AA on `--bg` in both themes (`--ink-mute` is the floor, about 4.5:1 light
  and 5.8:1 dark). Don't lighten them; dim decoration with opacity on non-text only.
- The nav holds only the name, the theme toggle and the **menu**, the same at every width. There
  are no inline section links and no side rail. Socials live beside the hero's pills, and in the
  menu's footer.
- The menu (`#menu`, `js/site.js`) is a full-screen index: it blooms out of its button as a
  clip-path circle, titles assemble from scattered letters on the reveal's elastic easing, the
  current section carries an accent dot, and on a pointer device a preview of the section trails
  the cursor behind the titles (touch rows show a thumbnail instead). The first row is About (`00`, back
  to the hero). `m` opens it, `0`–`5` jump,
  arrows move, `esc` closes. Taps on it, and on any control over the hero, never blast the splats
  (`offCloud()` in `js/splats.js`). Adding a section means adding a row there too.
- Behind the page, the **kite & wind** canvas (`.windfield`, `js/site.js`) shows a downwinder from
  above. It must stay out of the content: everything busy lives in the margins.
  - The page is open water. Faint marsh shorelines run through the margins (`bank`), with
    map-style tufts and the odd pool on the land side.
  - Each section number (`.sec-head .label`) sits on a small island: a tinted blob with a shore, a
    dotted shoal and a few tufts. Anchors are measured from layout offsets, not client rects, since
    the headings slide in.
  - Whitecaps: tiny twinkling flecks (`drawSpecks`) plus a sparser layer of breaking crests
    (`drawCaps`), each a short crest across the wind with foam blown off it. Both sit mostly in the
    margins and only rarely over content, so the page reads as water without getting busy.
  - The wind is one constant direction everywhere, from the top left (`WIND`, 0.62 rad off
    straight down). Never vary it by side or over time; gusts all blow that way and fade out before
    the content.
  - A kiteboarder rides a route as you scroll, settling a third of the way down the viewport. The
    route (`measure()`, an SVG path sampled every `STEP` px, looked up with `routeAt`) runs down a
    shore lane in S-turns and crosses to the other lane in the gap between sections. On each
    crossing to the left it carves a full loop around that section's island.
    - Scroll budget: a crossing gets at least `CROSS` px of scroll per px of route, borrowed from
      the lanes either side and paid back within `REC` px, so it is not rushed through the gap.
    - The rider follows loosely, easing after the scroll with a speed cap that grows with the gap.
      Keep it close: a long lag reads as broken.
    - The kite stays in the wind window: down-right in the right lane, parked down-left in the left
      (off the content), leading the rider mid-crossing. It never leaves the screen.
    - Clicking the kiter opens one of three kiting reels on Instagram (`REELS`, picked at random
      on each click): a transparent `.kiter-link` follows the rider and kite,
      clipped to the margin, so it is hidden mid-crossing and never covers content.
    - A foam wake trails behind. A gust passing near the kite shoves and rolls it on a spring.
    - A tight margin (`tight()`, under 78px: phones, small tablets) has no room for a lane: the
      rider hugs the edge, smaller, with a short kite, a thin faint wake and tighter loops, and no
      gusts.
  - Layering: the canvas is fixed at `z-index: 1`, above the hero's opaque GL background, and the
    hero copy, `main` and `.foot` sit at `z-index: 2` over it. Keep any new top-level content
    above it too.
  - Under reduced motion it is static and redrawn on scroll.
- tiny-world-model embeds each game's demo page.
  - On desktop the iframe is cropped to the game card (`data-ha`/`data-hb`: card height = ha ×
    width + hb, measured on the demo pages).
  - Under 620px the demo can't be cropped (its header wraps, and its touch controls sit below the
    screen), so the game opens in a full-screen sheet over the page (`.play-sheet`). Back, Esc or ×
    close it, and closing unloads the model.
  - START GAME (`.play-cta`) is an arcade-style button.
  - The models don't run on phones or tablets, so there nothing loads: `handheld` in
    `js/site.js` (a mobile user agent, an iPad reporting as a Mac, or a touch screen as the main
    pointer) swaps START GAME for a dashed plate, "Laptop only" (`[data-play-off]`), and
    disables the picks. Touchscreen laptops still play. The full-screen sheet now only serves
    narrow desktop windows.
- Layout is a 12-column grid used asymmetrically (section label in columns 1–3, content from 4).
  Avoid uniform card grids; mix spans.

Copy is deliberately short. Prefer one clear sentence to a paragraph.

## Making Changes

### Sections and their layouts

**One screen a section.** From 1000px wide, every section fits one laptop screen (the block at the
end of `stylesheet.css`; check 1280×800, 1440×900 and 1512×982 after changing a section). There:
Hyperscape stacks the note, coverage and both hands-on embeds beside the film, and the film fills
that column's height (cropped, `object-fit: cover`) so both end level; video models puts the text
(columns 1–5) beside AVM's 4×2 clip sheet (6–12); and the gallery is three by three, each paper a
full 16:9 thumbnail with its words below, the Project/Paper links fading in over the thumbnail's
foot. Publications is the one section that still runs past a laptop screen, by about a row. `--span` and `--lift` only shape the gallery below 1000px. Below that, the stacked layouts
stand.

- **Research — the gallery (`.gallery`).** Every paper is visible and readable at once: an irregular
  12-column grid of bare thumbnails with varied `--span` widths and a `--lift` stagger off the
  baseline, so it reads as a composition rather than a table. Each paper is styled exactly like a
  personal agent: no panel, frame or shadow; meta, title and authors always in the flow, and only the
  Project/Paper links fade in on hover, into space they already hold (always shown under
  `@media (hover: none)`).
- **Personal agents — plain items (`.agents`, `.agent`).** Not cards: no frame, tilt or shadow. A
  12-column grid (5 + 5 with a gap at >=1000px). Mark, meta, title and one-line blurb always show;
  the Live/GitHub links fade in on hover (always shown under `@media (hover: none)`) and keep their
  space, so nothing moves.

An earlier version of Research was a scroll-driven constellation (a sticky full-bleed stage that
pulled one paper into focus at a time). It was dropped on purpose: it cost ~4.5 screens of scroll,
could not be skimmed, broke find-in-page because non-focused titles were `display: none`, allowed no
deep links, and needed hand-tuned coordinates for every new paper. Keep titles in the flow and
visible.

### Adding a publication

Add an `<article class="paper up">` inside `.gallery` with `style="--span: N; --lift: N"`. `--span`
is its width in grid columns at >=1000px and `--lift` its vertical offset in px; keep each row's
spans adding to 12 and vary them so no two rows match. Inside: a `.paper-shot` media link, then
`.paper-info` with `.work-meta` (year + venue), an `h3` link, and a `.paper-more` block holding
`.authors` and `.work-links`.

### Images

Always let images keep their aspect ratio. A `height` attribute together with `width: 100%` and no
`height: auto` stretches them — `img { height: auto }` in the stylesheet guards this.
