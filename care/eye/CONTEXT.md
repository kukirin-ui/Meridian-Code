# Eye

An app looks at its own page the way its owner sees it, repairs what a rule of style can repair, and measures again.

- Kind: rule · state: built · after: - · web after: kernel/clock

- **When:** a page that has come to rest (nothing touched or scrolled for 1.5 s), at most every 12 s, never while hidden. A look costs a few ms; the last one's time is kept with the records.
- **What counts:** a fault that two looks, more than a second apart, both find.
- **What it finds:** raw (undefined, NaN, `<think>`), cut, wide, covered, small, waiting, long and false: the list is at the top of web/meridian-eye.js.
- **What it repairs:** cut, wide, covered and small, with one rule of style each. It is a trial: the rule stays only when that fault is gone and no other has come. A false number is drawn again by the page that named it (`MeridianEye.truth`).
- **What stays:** the proven rules and the records, for this version of the app. A new version starts from nothing.
- **Where it shows:** Core, Health, Eye: repaired and still open, with the numbers before and after, from all five apps (shared data `eye`).
- **Not looked at:** boxes the owner writes in, code, answers in Chat, and Aurora's window.

It began on 27 December 2026: until then only a person, or an agent looking at pictures, saw that Core's tabs were 16 px high at 70%.
