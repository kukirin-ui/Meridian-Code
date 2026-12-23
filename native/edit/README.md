# meridian-edit

Safe, atomic search/replace and unified-diff patch engine for Meridian's Coder.

## Protocol

`meridian-edit OP` reads one JSON object from stdin and writes one JSON object to stdout. It never panics.

Operations:
- `apply`: `{ root, edits: [{ path, search, replace }] | patch: "<unified diff>", dry, check }` (`check: false`: the asker judges the syntax with the language's own tool)
- `check`: `{ root, files }`
- `undo`: `{ root, id }`

## Matching order

`apply` tries six steps in order and stops at the first step that yields **one** match. If any step yields two or more matches, `apply` refuses rather than guessing:

1. `exact` — exact substring match.
2. `trailing` — ignores trailing spaces/tabs and line endings (preserves file CRLF or LF).
3. `indent` — one constant leading-indentation shift across all non-empty lines, including tab/space conversion.
4. `blank` — ignores added or missing blank lines between non-empty lines while keeping constant indentation shift.
5. `ellipsis` — `...` lines in `search` stand for untouched middle lines; matching `...` lines in `replace` keep those original lines.
6. `fuzzy` — nearest block by line similarity, accepted only when similarity >= 0.90 and clearly ahead of the second-best non-overlapping candidate.

When an edit is refused, `apply` returns a one-sentence `why` and up to three `nearest` places with line numbers, similarity, and text.

## Only what the edit changes

A block found by `blank` or `fuzzy` was not copied exactly, so the search text holds slips: a wrong number, a line left out, a
line that was never there. `replace` holds the same slips. `merge.rs` therefore merges three texts (search, replace, the
file): a line both have in common stays as the file has it, a line the search left out stays, and only the difference goes in.
Where the change touches a slip, words decide; where they cannot, the edit is refused with the file's own line.

Measured on blocks of 5 to 16 lines from this repository, 720 edits a run, 6 runs (a changed word and indentation, two words,
a changed number, a dropped line, an extra line, another case; half add a line, half change one): 4190 landed right, 130 were
refused, 0 landed in a wrong place, 0 wrote a slip into the file. Before the merge every one of these wrote its slip.

## Safety

- Every path is canonicalized and checked to stay inside `root`, including through symlinks.
- Paths with a `.git` component are always refused.
- Files larger than 4 MB are refused.
- File permissions and line endings (CRLF/LF) are preserved.
- `apply` runs `check` before and after edits on the 12 languages of `scan`: an edit that breaks a file that was whole is refused.
- Writes are all-or-none: all edits are validated in memory, written to temporary files in the target directory, given the original permissions, and renamed into place.
- `undo` restores the exact original bytes only if every file still matches the post-apply hash left by `apply`.

## What was taken from where

- **`agent/coder/web/meridian-coder.js`** (`find_once`, `reindent`, `op_edit`): strict single-match refusal on ambiguity, indentation transfer from the matched region onto `replace`, dry-run unified diff output, and post-edit syntax rollback semantics.
- **Aider (`aider/coders/editblock_coder.py`)**: the ordered match cascade (`perfect_or_whitespace`), common leading-indentation shift (`replace_part_with_missing_leading_whitespace`), `...` ellipsis anchors that preserve untouched middle lines (`try_dotdotdots`), and sliding-window similarity fallback (`replace_most_similar_chunk` / `replace_closest_edit_distance`) tightened with a strict 0.90 floor and second-best margin.
- **OpenAI Codex (`codex-rs/apply-patch/src/seek_sequence.rs` and `apply_patch`)**: multi-pass line matching from exact -> trailing-whitespace strip -> trimmed lines, unified diff hunk parsing (`@@` blocks with context/`-`/`+` lines), and defensive bounds checks on pattern length.

## Known limits of `check`

It calls 10 of this repository's 1500 good files broken: `case x)` in shell, and strings over several lines in Rust.
