# Episodes

A piece of work and its result as one episode: what may be stored, the trust its result earns (only evidence verifies), when two are the same, and when the Caretaker retires one (verified and judged work never).

- Kind: rule · state: built · after: kernel/json, kernel/text, kernel/trust, library/mind, kernel/db

src/main/java/meridian/library/episodes/Episodes.java. invalid, trust, retireWhy, key. The old Episodes' rules;
golden/run.sh records the old code's answers.

- EpisodeStore.java: the episodes in Core's Mind database (tables episode and episode_fts, as the old Core had them):
  episode (store, the same task with the same answer once, the result later by the app that stored it) and episodes (the
  most similar work by BM25, verified first; or in stored order for the training export). Tested on a real SQLite.
- src/android EpisodesApi: mind.episode and mind.episodes in Core; a settled result moves the learner's arm, and a
  VERIFIED one records where it was earned and a Trust Ledger record.

