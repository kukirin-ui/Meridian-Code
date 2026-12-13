# Learn merge

The daily merge of what the family learned in use, run by Termux from Meridian's own place.

- Kind: script · state: built · after: -
- script/merge.py (Python 3, standard library only). Core's bundle installs it as
  ~/.meridian/engine/learn-merge/script/merge.py, with the family's secret shapes beside it
  (conf/secret-rules.json, copied from core/secrets).

What it does, every day after library/learn-export wrote Download/meridian-train/train_<slot>_<date>.jsonl:
- Takes only work that passed (outcome pass or teacher, or trust VERIFIED), and leaves out a row that looks like it holds
  a key, token or password.
- Adds a row to its adapter slot only once: the slot's newest version is read first.
- Writes ~/.meridian/data/library-learn-merge/train/<slot>_vN.jsonl only when the slot gained at least 100 new rows
  (--min); the rest wait in the exports. Every older version is kept and the exports are never deleted.
- Prints "ready <slot> <rows>" for each new version (Core turns those into one quiet notice), then LEARN-OK, or
  LEARN-FAILED and why.

Before Meridian-Code this was tools/learn_daily.sh in Clean-Meridian: it ran from a clone of the repository on the phone
(~/300-foundation) and committed the rows to GitHub. The merge now needs no clone and keeps the training data on the
phone; nothing is pushed anywhere.

When the script is missing, Core's start-up check says so: setup's inventory lists it as engine:learn-merge, and
"Continue setup" installs it.
