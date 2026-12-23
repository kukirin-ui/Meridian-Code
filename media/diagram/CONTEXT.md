# Diagram

- Kind: service · state: built · after: render · web after: kernel/page

What Meridian already knows, drawn. Not a sixth app and not a second painter.

Reused, unchanged:

- `media/render` paints with its own budget (1024 marks, 96 MB, up to 2048 px). Past that, the page still shows the diagram and the note names the cut.
- The picture is as big as the diagram's layout (plus a 10 px margin), shrunk only to fit 2048 px a side.
- The Coder's map already lists each file, its definitions, and an import line when that line is really in the file. This station reads that map.
- `library/search` (`MeridianStruct`) ranks code cards and computes Ochiai. It does not place boxes.

New, in this station:

- One JSON shape (`schemaVersion` 1): entities, relations, evidence. Evidence is `source` (a file and a line that were read) or `authored` (someone wrote it).
- `fromLadder` draws one run as its branches (kind `ladder`): the stages from top to bottom, each try moved in under its stage with its time and its reason, the engine a step went to, and the one that passed marked to the end. A step says more about itself in front/steps' last argument (lane, engine, judged, undone, diff, out, cards); what it does not say is read only from the titles the Auto feed, the Fixer and MeridianJobs write one way. A patch counts as passed only when the step says so, or when the run ended well and nothing came after it; a patch the run went on after did not pass.
- The sheet: one finger moves it, two fingers zoom, a double tap goes nearer and back, Reset goes to the start, where no letter is under 11 px. A tap opens what the box is: its words, its output, its change, its cards. "Words" is the same diagram as text. While a run works only what is different is drawn again; nothing is drawn while the page is hidden. Android's Back closes the panel, then the sheet (front/shell).
- `web/meridian-mermaid.js` (in Chat) reads a Mermaid block into this station's shape, from the syntax pages of Mermaid's documentation: flowchart, sequence, class, state, ER, gantt, mindmap. What only decorates is left out; a group is named in a note, not framed; a line it does not know refuses the whole block with its number, and Chat shows the source as code. A row wider than a phone and a half is drawn from top to bottom.
- `media.diagram` (MeridianEngines): another engine hands in a run, a map, files, work lines, a Mermaid block or a diagram and gets its words, its Mermaid text and, with `show`, the sheet on the page.
- Out of the page: PNG and SVG through Android's share sheet (from there also saved), Mermaid text to copy, and plain words. The colours are the theme's.
- Twelve layouts (the ten below, `ladder` and `engines`): architecture, workflow, sequence, timeline, waterfall, tree, dataflow, lifecycle, ERD and class. A sequence message with no order is not given one. A bar with no times is not drawn. A node with two parents is not forced into a tree. A data flow draws only a relation whose kind is already `flows`. A lifecycle places an entity only when it already has an order. An ERD draws a field only when the caller listed it, and a relation with no kind is not drawn. A class diagram draws `extends` and `implements` only.
- `fromSources` reads JavaScript `import` / `require` and Python `import` / `from` in text the caller already holds. A name that is not one of those files is not an arrow.
- `fromMap` reads the Coder's map. Arrows exist only for import lines the map recorded that name a file in the same map.
- A cycle and a hub (three or more files import it) are findings from the source, never a runtime failure.
- The page in Parallel and in Chat: pan, zoom, and a tap shows the file and the line. The sheet sits above the work-steps sheet.
- `fromClasses` and `classesFromMap` read class lines already in the text (Python, JavaScript or Java). A comment is not a class. A base is an arrow only when exactly one class of that name is in those files. Two classes with the same name are not joined. A base that is not a single name is not linked.
- `fromRun` draws one run from the work-steps sheet. A step with no start is not drawn. A step that has not ended is running only when the caller passes the time now. This station does not read the clock. `fromWork` draws lines already written, in that order, and adds no times.
- Chat and Aurora open that run when the whole question is a diagram, or what is running. A question that names another station is not that. A class, an ERD, a data flow or a lifecycle with no lines in hand is an empty sheet: nothing was invented.
- The Fixer and the Lab do not grow a second analyser. Their steps are already on the shared sheet, and that sheet's Diagram button draws them. Media's Diagram button draws the work lines it already shows. The Coder's Classes button reads class lines from the map it already built.
- `fromEdges` draws a project folder's own links as the project reader found them (`build.look`, op `edges`): folders first, files when there are only a few folders or one is asked about. A full line is an import; a dashed one is a name used from the other file. What was left out is said.

On the phone, artifacts of a run are not stored here. Nothing is written under `~/.meridian`.
