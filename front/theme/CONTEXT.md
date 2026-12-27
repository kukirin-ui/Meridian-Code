# Theme

the apps: theme.

- Kind: service · state: built · after: - · web after: bus/ports, care/health, chat-kit, kernel/clock, kernel/page, phone/net-switch

## The family frame

`web/meridian-frame.css` and `web/meridian-frame.js` lay Core's UEFI language (thin lines, a light that runs along them,
mono labels, square corners with brackets) over the four apps' existing pages: header, window (`.win`, `.wintop`,
`.winbody`), tab bar (`nav`), cards and buttons. Nothing on a page is replaced. Each app has an identity: Chat · CONSOLE (a
prompt line, ruled messages), Gaming · HUD (bracketed tiles, a scan line on the title), Parallel · WORKBENCH (blueprint grid
under the work), NullCloud · VAULT (a double rule round the window). The window's tag names it. The frame is on unless the
suite theme carries `frame: "classic"` (Core › Theme › Shape › Window frame); it follows `meridian-theme` events. Its rules
carry three `[data-mframe]` attributes and `!important` so they outweigh the glass layer (mfx-design.js), and they read the
theme's `--th-*` variables so a suite theme's colours and radius still apply. The lights stop under `html.mf-still` (the
app's `data-motion` at reduce/off, or reduced motion asked by the system) and with Light off. They are moved, turned and
faded only (`transform`, `opacity`; meridian-nav.css says how), so the browser's compositor runs them and the page rests; their
own `opacity` is the one declaration without `!important`, which would beat the animation. NullCloud's Content-Security-Policy now allows
its own stylesheets (`style-src 'self'`), which also lets its `meridian-tw.css` load.

## Each app's own mark

The top-left corner of Chat, Parallel, Gaming and NullCloud shows that app's own icon, drawn by one function,
`MeridianFrame.mark(app, cls)` in `meridian-frame.js`, from `img/apps/<app>.webp`. `tools/gen/art.py` makes those icons from
each app's launcher art (the middle 72 dp a launcher shows, rounded, 256 px so the corner stays sharp); `--check` runs in
`tools/check/check.py`. The owner chose on 2026-12-13 to keep today's (blue) icons, so the older art in `docs/brand/originals`
is not their source. Core's header has no brand mark (its UEFI look); the About screens keep `meridian-logo.webp`.
`img/meridian-emblem.webp` is no longer drawn by any app.

## Bottom menu (N, 2026-12-13)
meridian-nav.css is the one bottom menu of all five apps (`nav.mf-nav`). Parallel, Gaming and NullCloud use it as a fixed row (a rail on a wide or sideways screen); Chat as a fixed row (`.mf-row`) with its page and sheets ending above it; Core as part of its own column under the footer (`.mf-flow`, sizes divided by `--z`). Parallel keeps four tabs and a More quick pick (`.mf-more`). The frame layer (meridian-frame.css) and the design layer (mfx-design.js Q mode) give the current tab the same dark ground and left glowing line, never a top line.
