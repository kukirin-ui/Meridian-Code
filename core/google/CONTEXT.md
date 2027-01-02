# Google's door

What Google may do on this phone. GleGoo (front/glegoo) is the one app that speaks with Google, and this is the one place in Core it can reach.

- Kind: service · state: built · after: kernel/json, bus/ports, core/settings, care/pulse · web after: kernel/page

## How it works

- `GoogleDoors` (plain Java): every door for agents Google names on its own pages, with its address and group. Google Cloud, 66 doors, stands
  under one rule.
- `GoogleRules` (plain Java): the owner's rule for each, and `may`: yes, ask, or no with the reason.
  Offline by the owner's choice comes before every rule. A service that was never set is asked every time;
  only the five doors that need no account and hold nothing of the owner (Google's manuals, colors and icons) are read freely from the start. What changes something is asked
  every time, what deletes something too, whatever the rule. An action GleGoo cannot name counts as deleting.
- `GoogleDoor` (Android): a content provider with a permission of its own, `com.meridian.permission.GLEGOO` (signature). GleGoo holds that
  permission and none of the family's, so Android refuses it at every other door of Core and of the four apps.
- The list: what was asked, what the owner said, how much left and came back. Never the text itself, and never a key: those stay in GleGoo.
- The rules are changed only on Core's page (`google.rule`, asked for in Core's own window). GleGoo can read them, not write them.
