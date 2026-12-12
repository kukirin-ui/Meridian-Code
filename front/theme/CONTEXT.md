# Theme

the apps: theme.

- Kind: service · state: planned · after: -

## The family frame

`web/meridian-frame.css` and `web/meridian-frame.js` lay Core's UEFI language (thin lines, a light that runs along them,
mono labels, square corners with brackets) over the four apps' existing pages: header, window (`.win`, `.wintop`,
`.winbody`), tab bar (`nav`), cards and buttons. Nothing on a page is replaced. Each app has an identity: Chat · CONSOLE (a
prompt line, ruled messages), Gaming · HUD (bracketed tiles, a scan line on the title), Parallel · WORKBENCH (blueprint grid
under the work), NullCloud · VAULT (a double rule round the window). The window's tag names it. The frame is on unless the
suite theme carries `frame: "classic"` (Core › Theme › Shape › Window frame); it follows `meridian-theme` events. Its rules
carry three `[data-mframe]` attributes and `!important` so they outweigh the glass layer (mfx-design.js), and they read the
theme's `--th-*` variables so a suite theme's colours and radius still apply. The lights stop under `html.mf-still` (the
app's `data-motion` at reduce/off, or reduced motion asked by the system). NullCloud's Content-Security-Policy now allows
its own stylesheets (`style-src 'self'`), which also lets its `meridian-tw.css` load.
