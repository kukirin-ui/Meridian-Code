# Theme: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: this station's tests.
4. When it dies it is restarted by its rule; past its limit it stays stopped and the stop is recorded.  
   Checked by: os/supervisor (built; wired at the end).

## Its own

1. The Tweaks scheme escapes every text it is given  
   Checked by: node tools/check/test_stations.js front/theme (themetest.js)
2. The suite's theme takes only known values; only Core's page publishes it; a published theme is kept, a reset keeps nothing  
   Checked by: node tools/check/test_stations.js front/theme (themetest.js)
3. Each app hands in what the theme loads (sound, background) and only that  
   Checked by: node tools/check/test_stations.js front/theme (themetest.js)
4. The family frame (meridian-frame.css/.js) gives Chat, Gaming, Parallel and NullCloud each its own frame (console, HUD, workbench, vault) and Core none; the suite theme's frame "classic" takes it off with every piece it added; the lights stop when the app's motion setting or the system asks; the frame outweighs the glass layer and takes the suite theme's colours and radius through its variables.  
   Checked by: node tools/check/test_stations.js front/theme (frametest.js)
5. Each app's header shows its own icon from one place (MeridianFrame.mark(app, cls), img/apps/<app>.webp), the same
   picture in the dark and the light theme; no header draws the M emblem. The icons are what tools/gen/art.py makes from each
   app's launcher art (256 px), and every launcher keeps its foreground and monochrome layers.  
   Checked by: node tools/check/test_stations.js front/theme (marktest.js); python3 tools/gen/art.py --check (in tools/check/check.py)
6. Every app has the one bottom menu (meridian-nav.css, nav.mf-nav): rounded a little and raised (the theme's radius,
   8 px by default, never pills), 48 dp tabs, colours only from the theme, and the current tab with a dark ground and a
   glowing line at its start (top to 70 %), standing highest. Cards and buttons stand off the page and sink when pressed;
   a strong glowing line goes over every category title. The living glow round the screen and over the menu is one
   setting (Theme Studio → Glow: Off, Breathing, Travelling, Aurora; Breathing without a theme) and stands still with
   motion off. Chat: Chat, Models, Files, Settings. Core: Home, Models, Health, Aurora, Settings. Parallel: Home, Fixer,
   Coder, Media and More (Plan, Console, Labs, Tools). Chat's message box is one pill: + | field | microphone | Send or Stop.
   Checked by: node tools/check/test_stations.js front/theme (navtest.js)
7. In a light suite theme every state colour reads on the theme's own ground (they are words too), a button's words take
   the colour that reads on the accent, and no shadow made for a dark ground is left on a title; a page writes a state in the
   theme's colour (--th-ok, --th-warn, --th-bad), its own only when there is no theme.  
   Checked by: node tools/check/test_stations.js front/theme (lighttest.js)
