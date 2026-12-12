# Diagram

What Meridian already knows, drawn. Not a sixth app and not a second painter.

Reused, unchanged:

- `media/render` (`MeridianRender.render`) paints pixels, frames and an SVG from a scene. A diagram becomes a scene only when it fits that painter: at most 64 marks, at most 320 pixels on a side, letters A to Z. If it does not fit, the page still shows the diagram and the note says why no picture was made.
- The Coder's `map` already walks a project and lists each file and its definitions. It now also writes an import line when that line is really in the file. This station reads that map. It does not walk the disk itself and it does not run the project.
- `library/search` (`MeridianStruct`) ranks code cards and computes Ochiai. It does not place boxes. Layout is new, and it stays here.

New, in this station:

- One JSON shape (`schemaVersion` 1): entities, relations, evidence. Evidence is `source` (a file and a line that were read) or `authored` (someone wrote it, including a model). A check that fails does not add the missing piece.
- Six layouts, each its own placement: architecture, workflow, sequence, timeline, waterfall, tree. A sequence message with no order is not given one. A bar with no times is not drawn. A node with two parents is not forced into a tree.
- `fromSources` reads JavaScript `import` / `require` and Python `import` / `from` in text the caller already holds. A name that is not one of those files is listed as unresolved and is not an arrow.
- `fromMap` reads the Coder's map text. Arrows exist only for import lines the map recorded and that name a file in the same map.
- A cycle and a hub (three or more files import it) are findings labelled "from the source", never "it failed at runtime".
- The page in Parallel: pan, zoom, and a tap shows the file and the line. Colours are the theme's (`--th-*`, `--mf-*`).

Not done: dataflow, lifecycle, ERD and class; Chat and Aurora answering with a diagram; the Fixer, the Lab and Media emitting their own diagrams; the shared "what is running" window. A timeline can already show steps that have times and a state (running, done, failed, waiting), so that window can use it later.

On the phone, artifacts of a run are not stored here. Nothing is written under `~/.meridian`.
