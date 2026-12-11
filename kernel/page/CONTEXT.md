# Page capabilities

How a lower part of an app's page reaches a higher one without depending on it. Every app's page is one global scope; a
lower part (an engine station's page code, the theme, the family shell) used to look for a higher part's global and use
it when it was there (`window.MeridianPortWin && ...`, `typeof render === "function"`). Now the higher part hands it in
and the lower part asks for it by name:

- `MeridianPage.provide(cap, getter)`: the owner hands in a getter (a value it replaces later, like an app's prefs, is
  still current when asked).
- `MeridianPage.need(cap)`: the current value, or `undefined` when this app has none.
- `MeridianPage.has(cap)`; `stub(cap, value)` / `unstub(cap)` for self-tests only.

`web/meridian-page.js` is loaded first in every app (before `port.js`).

- Kind: rule · state: built · after: -
