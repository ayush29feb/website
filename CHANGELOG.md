# Changelog

## 2026-12-02 - Kiteboarding, and one menu

- The hero opens on the GTA-style figure for now; a tap still switches to the real capture.
- The hero figure renders sharper on retina screens and phones, so the eyes no longer smear. A
  device that can't keep up steps back down to the old resolution.
- The kiteboarding link has a quiet grey underline instead of a dotted orange one that read as a
  spelling mistake in dark mode.
- On a big screen the portrait stays in the hero and ends just above the render toggle, instead of running down the page.
- On a laptop the sections are tighter. Hyperscape puts the hands-on videos beside the film, which
  now ends level with them; the video models section sets its text beside AVM's clips;
  publications become three by three, with the links appearing over each thumbnail.
- Tap the hero figure and it bursts apart and comes back in a GTA-style rendering; tap again to go
  back. The two styles crossfade through the burst. The camera drifts a little further, so the
  figure turns enough to read as 3D. A small curly arrow by the face invites the first tap.
- tiny-world-model no longer offers to load on phones and tablets, where the models don't run:
  START GAME becomes a "Laptop only" plate.
- Link previews show a new card instead of an old paper thumbnail: name and portrait, the
  Hyperscape room dissolving into splats, a video model sample, tiny-world-model, and a kiter.
- A quiet aside under the bio: when not training neural networks, out kiteboarding, chasing wind
  instead of gradients (linked to Instagram).
- The nav is now just the name, the theme toggle and Menu, at every width. The inline section links
  and the side rail are gone, so navigation lives in one place.
- The menu opens with About (`00`), which goes back to the top. Keys `0`–`5` jump.
- On the web the figure sits beside the name again; only phones stack the hero. On phones the copy
  overlaps the figure a little, with a scrim and a soft halo for contrast.
- tiny-world-model: four games now. The new Dungeon model (116 MB) has its own button, and the
  run-and-gun loads the new, smaller model: 31 MB instead of 116.
- New background: a downwinder, seen from above.
  - Faint marsh shorelines run through the margins, each section number sits on a small island,
    and whitecaps twinkle on the water.
  - A kiteboarder carves S-turns down the shore as you scroll, crossing to the other side in the
    gaps between sections (unhurried) and looping around the islands. The wind blows one way, from
    the top left; the kite stays downwind and a foam wake trails behind. Gusts drift through the
    margins and nudge the kite. Clicking the kiter opens Instagram.
  - Whitecaps break here and there on the water, mostly in the margins.
  - Only the crossings pass over the page, and only between sections. On phones the kiter rides
    small along the edge.
- tiny-world-model plays on phones now: the game opens full screen inside the site instead of
  leaving for the demo site. The play button is a chunky arcade START GAME.

## 2026-12-01 - Responsive pass and a section menu

- Dark mode on phones: the hero copy no longer lies over the capture (white text on a light shirt
  was unreadable). Phones and portrait tablets stack the figure on its own stage above the copy,
  fading into it; the renderer centres the figure there.
- Landscape phones and small laptops cap the lede so it clears the figure; the nav links no longer
  wrap, and the secondary ones step out as the nav narrows.
- Contrast: muted text is darker in light mode and lighter in dark mode, and the light accent is a
  touch deeper, so labels, dates and links all meet WCAG AA.
- The side rail only appears where it clears the page (1480 px and up).
- A full-screen section menu, from a Menu button in the nav: it blooms out of the button, titles
  assemble from scattered letters, the current section is marked, and a preview of each section
  trails the cursor (thumbnails on touch). Keyboard: `m` to open, `1`–`6` to jump, `esc` to close.
- Socials moved from the nav to sit beside the hero's pills, and into the menu's footer.
- Taps on the nav, the menu or any button or link over the hero no longer blast the splats.
- The Hello section is gone: the page ends on Agents. The email stays in the footer and the menu;
  the reviewer and program-committee list went with it.
- CSS and JS are loaded with a version query, so a phone can no longer pair the new page with a
  cached old stylesheet (which showed the menu unstyled, inline in the page).
- Removed Jon Barron's leftover template files (his photos, CVPR 2012 figures, font demo images and
  the CVF logo); none were used by the page.

## 2026-12-01 - A real capture in the hero

- The hero now shows a real 3D Gaussian splat capture of me (607k gaussians, `data/ayush.splat`)
  instead of the splat portrait generated from a photo. The photo portrait and the island remain
  as fallbacks (`?scene=photo`, `?scene=island`).
- The capture streams in: the largest gaussians are stored first, so the figure appears after the
  first ~1 MB and fills in as the rest of the 19 MB arrives.
- `tools/ply_to_splat.py` converts a 3DGS `.ply` into the hero format; it can also merge gaussians
  per voxel (`--voxel`) when a lighter file is wanted.
- Framing tuned per breakpoint for a half-body figure, clear of the nav, HUD and headline.
- The depth sort runs a few times a second during the sway rather than every frame.
- The camera orbits the figure itself and a screen-space shift places it on the page, so it no
  longer slides across the hero or gets viewed at an angle. Sway cut from ±23° to ±6°, drag to ±11°,
  since the capture is shallow and shears when seen far off-axis.
- The load-in reveal is slower and softer: 3.6 s with an eased fade per gaussian, instead of 1.4 s.
- Camera-conditioned section: the pull quote now says what the model does (multiple images in,
  multiple images or videos out, i.e. multi-perspective), the body explains that composing inputs
  and outputs gives the tasks (one image to many views, image to video, image to a 360° turn), and
  it is described as the base model for AVM, which Jensen Zhou's team made autoregressive.
- The AVM strip gains a second row of AVM's space-and-time results: moving scenes (juggling,
  cooking, shadow puppets, balloons) from one video or a few synchronized cameras, re-rendered along
  new camera paths. Trimmed to 5-8 s, 640 px, under 200 KB each.
- The hero responds to the pointer like a cloud of particles: splats under it shrink a little and
  tremble in place (no outward push, which made the face look swollen); a click or a finger presses
  harder and sends one ring of it outward. Off under reduced motion.
- Tapping the hero (or a quick click on desktop) explodes it: how far each splat flies falls off as
  a wide gaussian from the tap, with noise so the burst is ragged, and each wanders while out before
  coming straight back and landing elastically, about 1 s in all. Scrolling does not trigger it, and a click no longer stops the camera drift.
- While the storm reveal runs, every gaussian shimmers with a fine static tremor until the last
  flakes land, so early arrivals do not sit frozen.
- Removed the About paragraph describing the old photo-based splat portrait.
- "Playable" in the nav and side rail is now "Tiny World Model" (anchor `#tiny-world-model`).
- The Research section is now "Publications" (heading, nav and rail), without the subtitle.
- Hero gains focus tags under the bio: World Models, Video Diffusion, Gaussian Splatting, 3D;
  also a keywords meta tag.
- The hero load-in is now a storm: the figure assembles from ash-coloured dust blown in from the
  right on curling turbulence, landing in patches and taking on its colour (a reversed
  disintegration), over 3.4 s, replacing the random fade. Each flake lands elastically: it carries
  through its spot, springs back and pops slightly in size.
- The hero camera drifts: a quicker, layered orbit within the same limits, a slight bob and a
  gentle push in and out, so the capture reads as 3D.
- Personal agents are plain, well-spaced items instead of tilted cards: title and description
  always visible, links fade in on hover. The scroll-driven "front sheet" script is gone. Subtitle:
  "Apps I built to make my personal agents more effective."
- Publications get the same treatment: no hanging panel or shadow over the next paper; authors are
  always shown and the links fade in on hover.
- The Google Scholar link moves from the end of the grid to under the Publications heading; the last
  row of papers becomes 6 + 6.
- Twitter/X, Instagram and LinkedIn icons in the top bar (and as text in the footer). On phones the
  bar drops About to make room.
- The primary domain is now ayushsaraf.com (www redirects to it), so the bare domain gets its own
  HTTPS certificate. Canonical and Open Graph URLs follow.

## 2026-11-30 - Copy audit

- Bio: "I work on spatial intelligence - giving machines the ability to see,
  reconstruct, generate and reason about the physical world." Meta and
  Open Graph descriptions follow it.
- Removed claims I could not source: "a dozen" view-synthesis problems,
  "minutes later" for a Hyperscape capture, and "for a decade" in the bio.
- Hyperscape now says "I have been its tech lead" rather than "I led it".
- The camera-conditioned model no longer borrows AVM's task list to describe
  itself, and no longer repeats the section's own subtitle.
- Restored two links lost in the gallery rebuild: the Dynamic View Synthesis
  paper and the AMICO project page.
- Section labels are numbers only; nav, side rail and headings now agree
  (Making -> Agents, plus the two missing nav entries).

## 2026-11-30 - Rebuild: splat hero, light-first design

### Overview
Full rebuild of the site around a live 3D Gaussian splatting hero, with a light-first palette, a
dark theme, and a much shorter page.

### Added
- `js/splats.js` - dependency-free WebGL2 3D Gaussian splatting renderer: CPU depth sort,
  perspective-Jacobian covariance projection, eigendecomposed 2D axes, instanced 3-sigma quads,
  premultiplied-alpha compositing. Splat data packed into an RGBA32F texture.
- Splat portrait built from `images/ayush.png` - one gaussian per opaque pixel on a depth relief,
  with a shell behind for volume. Procedural island scene as fallback (`?scene=island`).
- `.splat` support: drop a file on the hero, or `?splat=<url>`.
- Render-mode control: splats / ellipsoid outlines at 1 sigma / centers.
- Dark theme with a toggle, set before first paint; the GL background cross-fades with it.
- `images/posters/` - poster frames for every publication video (176KB total).
- `.claude/serve.py` - dev server with `Cache-Control: no-store`.

### Changed
- Layout moved from nested `<table>` elements to a 12-column CSS grid used asymmetrically.
- Research is an irregular gallery: all nine papers visible at once with varied widths and a
  staggered baseline, details unfolding on hover without reflowing the grid (always open where there
  is no hover). Replaced a scroll-driven constellation that looked good but could not be skimmed,
  broke find-in-page, and supported no deep links.
- Added Multi-Perspective Generative Model (Meta Reality Labs, with Ethan Weber) as section 02.
- Side projects use the same paper-scatter treatment, and now include tiny-world-model (thumbnail is
  a real 96x64 frame generated by the model, upscaled 8x with nearest neighbour).
- Typography: one family (Inter), thin display weights, bold only for emphasis. Copy cut throughout.
- Header is transparent until scrolled instead of a coloured bar.
- Videos are `preload="none"` and play only while on screen; no video playback on phones.

### Fixed
- Wheel over the hero scrolled the page instead of hijacking into zoom (zoom is now ctrl/cmd+wheel).
- Portrait framing is derived from canvas aspect, so the subject is not cut off on narrow screens.
- `img { height: auto }` - `height` attributes were stretching the About portrait.

## 2025-10-20 - Major Website Redesign

### Overview
Complete redesign of personal academic website to better showcase visual/video content and make efficient use of screen space.

### Major Changes

#### 1. Layout & Width
- **Increased site width**: 800px → 1200px (50% wider)
- Implemented responsive design with breakpoints:
  - Desktop (>1025px): 1200px max-width
  - Tablet (769-1024px): 95% width
  - Mobile (<768px): 100% width with padding

#### 2. Bio Section
- Made profile photo more compact (40% → 25% width)
- Added circular border-radius to profile photo (max-width: 150px)
- Expanded bio text area (63% → 75% width)
- Updated bio to mention Hyperscape and current work on 3D world generation

#### 3. Hyperscape Featured Section
- Moved Hyperscape to prominent hero section at top of page
- Enlarged video to full 1200px width (from 800px)
- Added side-by-side layout: 60% video, 40% description on desktop
- Embedded 2 YouTube review videos in responsive grid
- Added press coverage links (TechCrunch, CNET, UploadVR, The Ghost Howls, Gizmodo)
- Highlighted with yellow background (#ffffd0)
- Updated launch date: September 2025 at Meta Connect
- Downloaded and embedded 20MB Hyperscape demo video from Twitter

#### 4. Publications Grid Redesign
- **Converted from table-based layout to CSS Grid**
- **Grid configuration**:
  - 3 columns on desktop (>1025px)
  - 2 columns on tablets (769-1024px)
  - 1 column on mobile (<768px)
  - 30px gap between cards
- **Video-first card design**:
  - Large autoplay videos at top (16:9 aspect ratio)
  - Compact title, authors, venue below
  - Venue displayed as styled badge
  - Links row at bottom
  - Hover effect: cards lift up with enhanced shadow
  - All cards uniform size (no featured/highlighted variations)

#### 5. Publication Media Updates
- **Increased video/image sizes**: 160px × 160px → 300px × 300px
- **Added new publications**:
  - Textured Gaussians for Enhanced 3D Scene Appearance Modeling (CVPR 2025)
  - LTM: Lightweight Textured Mesh Extraction and Refinement (CVPR 2024)
- **Fixed broken images**: Converted to use direct video URLs from project pages
- **Updated Hyperscape video**: Replaced static image with autoplay video

#### 6. CSS Enhancements
- Added modern card-based styling with rounded corners (8px border-radius)
- Box shadows for depth (0 2px 8px on normal, 0 4px 16px on hover)
- Smooth transitions for hover effects (transform, box-shadow)
- Responsive video sizing with media queries
- Venue badges styled with primary color (#1772d0)
- Author names in smaller, lighter font (#666)

#### 7. Technical Improvements
- Added `.gitignore` for macOS system files (.DS_Store)
- Created Python script to automate publication conversion
- Maintained all existing links and metadata
- Preserved Jon Barron template credit

### Files Modified
- `index.html` - Complete restructure of publications section, updated bio, added Hyperscape hero
- `stylesheet.css` - Added grid system, card styles, responsive breakpoints
- `.gitignore` - Added macOS file exclusions

### Files Added
- `images/hyperscape.mp4` (20MB) - Hero video for Hyperscape section
- `CHANGELOG.md` - This file

### Media Assets
- All publication videos now use direct URLs or local files
- Video sizes: 300×300px (responsive to 200×200px on mobile)
- Hyperscape hero video: Full width (1200px max)

### Publication Count
Total: 9 publications displayed in grid
- 2025: 1 (Textured Gaussians - CVPR)
- 2024: 1 (LTM - CVPR)
- 2023: 2 (OmnimatteRF - ICCV, RoDyNeRF - CVPR)
- 2022: 1 (Boosting - CVPR)
- 2021: 2 (DynDyn - ICCV, AMICO - BMVC)
- 2020: 2 (FGVC - ECCV, 3D Photos - SIGGRAPH)

### Design Goals Achieved
✅ Eliminated wasted whitespace
✅ Made video content prominent and engaging
✅ Created clean, modern visual presentation
✅ Improved mobile/tablet experience
✅ Maintained professional academic aesthetic
✅ Increased information density without clutter
✅ Fast loading with optimized layout
✅ Cross-platform compatibility

### Browser Compatibility
Tested on modern browsers with CSS Grid support:
- Chrome/Edge (latest)
- Firefox (latest)
- Safari (latest)
- Mobile browsers (iOS Safari, Chrome Mobile)
