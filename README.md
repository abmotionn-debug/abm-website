# abMotion — portfolio site

Static site. No build step, no dependencies. Four files plus assets.

```
index.html      structure and all copy
styles.css      all styling
background.js   the animated WebGL background
site.js         ident, scroll reveals, timecode rail, video playback
assets/         videos and poster frames
```

## Preview locally

The site must be served over HTTP — opening `index.html` directly from Finder
will block the videos. From this folder:

```bash
python3 -m http.server 4321
```

Then open <http://127.0.0.1:4321>.

## Deploy

Drag the whole folder into Netlify, Vercel, or Cloudflare Pages — there is
nothing to build. Point `abmotion.site` at it and you're done.

## Editing the things you'll actually want to change

**Copy** — all of it is in `index.html`, in plain text. Nothing is generated.

**Adding a project** — copy one `<article class="card">` block in the work
section and change: `data-video`, `data-title`, the `<video>` `src` and
`poster`, the `<h3>` title, and the `<p>` description. `data-video` is what the
fullscreen player loads, so keep it in sync with the `src`. Generate a poster
frame with:

```bash
ffmpeg -i assets/yourclip.mp4 -vf "select='eq(n\,60)',scale=540:-2" -frames:v 1 -q:v 4 assets/yourclip-poster.jpg
```

Thumbnails are cropped to 9:16 — vertical clips fit best, landscape ones get
centre-cropped in the tile but play in their real framing in the player. Add
`card--wide` to the `<article>` for a landscape piece.

**Clicking any piece** opens it fullscreen with sound. On desktop the poster
itself is the control and hovering still gives a muted preview; on phones the
posters are hidden and each piece is a description row with its own Play
button. Keep audio in the exported MP4s — the player unmutes on open.

**Background colour and intensity** — `background.js`, in the `compose`
section of the shader. Each light is one line:

```glsl
col += vec3(0.95, 0.975, 1.00) * bloom * 2.75 * occl;   // the white glow
col += vec3(0.10, 0.52, 0.80) * steel * 1.42 * ...;     // the blue mass
```

The `vec3` is the colour, the number after it is brightness. `pow(col, 1.40)`
further down controls contrast — raise it for a darker, harder image, lower it
for a softer one. Grain strength is the `0.175` near the bottom.

The highlight rolloff just above the vignette has to stay. Additive lights push
green and blue past full before red catches up, which clips the bloom core to
cyan; the rolloff pulls hot areas to neutral first. If you raise the bloom gain
a lot and the glow starts going cyan again, widen the `smoothstep(0.78, 1.85,
hl)` range rather than removing it.

**How much the background follows the cursor** — the `u_mouse` multipliers in
`background.js`. `p += u_mouse * 0.15` shifts the noise; the three `+ u_mouse *
0.115 / 0.072 / 0.045` terms move the white, blue and deep-blue lights at
different rates, which is what makes it feel layered. Raise them together for
more travel.

**Thumbnails** rest tinted, dimmed and blurred (`.card__media video` filter
plus the `.card__tint` overlay in `styles.css`) and clear on hover as the muted
preview plays. The small label at the top of each tile is the `.card__label`
span in `index.html`.

**The hero mark** (`assets/hero-mark.mp4`) sits above the headline with
`mix-blend-mode: screen`, so only the white artwork shows and the black frame
drops out. It carries the "abMotion · portfolio" lockup, which is why it is
sized larger than the bare mark was — shrink it and that line stops being
legible. The file is
cropped to the exact bounds of its artwork, which is what makes it sit flush
with the headline below — if you re-export it with padding around the logo, it
will look misaligned, so crop it tight rather than adding a CSS offset.

**The work marquee** (`assets/work-line.mp4`) runs full-bleed across the top of
the work section, screen-blended like the other logo animations. Its wrapper
uses `aspect-ratio: 1920 / 248` to match the encoded file exactly — do not swap
that for a fixed height, because `object-fit: cover` then slices the top and
bottom off the logos on wide screens. If you re-encode it at a different size,
update the `aspect-ratio` to match. Its fade is a
`mask-image` on the video.

**The capabilities backdrop** (`assets/caps-mark.mp4`) is the stroke animation
sitting behind the four category rows. It lives in `.caps-wrap` before `.caps`
in the DOM; both are positioned with `z-index: auto`, so paint order comes from
DOM order and the rows land on top.

**The left rail** shows progress as a glowing line (`.rail__fill`, height driven
by scroll in `site.js`) with the section keyframes beside it. There is no
travelling dot.

**The intro ident** plays once per browser session. To see it again, open a
private window, or clear the `abm-ident` key from sessionStorage.

## Notes

- `logo-mark.png` is your logomark, lifted straight out of the first frame of
  `2d_abm_logo_an_3.mp4` as white artwork on transparency. It's used in the nav,
  the portfolio card, the about section and the favicon. If you have the logo as
  a vector, drop it in and point those four `<img>` tags at it — it will scale
  more cleanly at small sizes.
- **How the logo clips get transparent backgrounds.** The four clips
  (`hero-mark`, `work-line`, `caps-mark`, `logo-anim`) are white artwork on
  solid black. Each is tagged `data-lumakey="<max width>"` in `index.html`; the
  luma-key block in `site.js` hides the `<video>`, puts a `<canvas>` in its
  place inheriting the same CSS classes, and each frame copies the pixel
  brightness into the alpha channel. Black becomes genuinely transparent.
- Two CSS approaches were tried first and both failed in Safari:
  `mix-blend-mode: screen` (Safari does not apply blend modes to `<video>`) and
  an SVG `filter: url(#lumakey)`. The canvas approach uses only canvas 2D, which
  every browser supports, so it does not depend on either feature.
- Cost is kept low: the canvas renders at the capped resolution from
  `data-lumakey`, only runs while on screen, and holds to ~30fps. Raise the cap
  for a sharper clip, lower it if you ever see jank.
- The intro ident was removed — the page now shows immediately on load.
- `contact-anim.mp4` is no longer referenced — the contact backdrop now uses
  `logo-anim.mp4`. Left in place in case you want it back.
- If a visitor's browser has no WebGL, the background falls back to CSS
  gradients with an SVG grain overlay. It looks close.
- `prefers-reduced-motion` freezes the background and disables the reveals.
