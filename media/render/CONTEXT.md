# Media render

- Kind: service · state: built · after: -

The painter the media page was missing. It does not ask a model and it does not guess a picture from a sentence.

A scene is JSON. `render` paints it.

- `w` and `h` are pixels, from 8 to 2048. A larger number is cut down, and the note says the size.
- `bg` is the background colour, three numbers.
- `frames` is however many were asked. A number written as `[from, to]` moves across those frames. The picture must fit in 96 MB (`w * h * 4 * frames`). Frames are cut first, then the size, and the note says exactly what was cut. One picture can be large. Only a long animation gets smaller. That cut is memory, not a few seconds.
- `ops` is the list, at most 1024. Each op is one of: `rect`, `disc`, `line`, `poly`, `text`, `grad`, `box3d`, `mesh`. Marks past that are not drawn, and the note names them.
- `text` is drawn with the page canvas (`fillText`) in the theme's font (`--mf-mono`), so any letters are drawn, including č ć ž š đ. Where the page has no canvas, the built-in capitals are used (A to Z, digits, space, `.` and `-`) and other characters stay blank. The note says which one drew the letters. Canvas letters can differ slightly from phone to phone, because each phone has its own font. That is not a fault. Shapes from the same scene stay the same picture. The SVG keeps the real text, with no cut.
- `box3d` is a lit cube. `mesh` is triangles (`verts`, `faces` of three indices). Nearer faces cover farther ones. One light.
- `audio.tracks` is up to four tones (`sine`, `square`, `saw`, `noise`) and becomes a WAV, 22050 Hz, at most 10 minutes. The noise is the same every time.
- A photograph's pixels can sit underneath the operations.
- `openFile` reads an OBJ mesh (what Blender exports), a WAV, and an mp4 enough to know its length and whether it has a picture track and a sound track. It does not decode the movie's pictures. A Blender `.blend` file is refused, and the note says to export OBJ. A JPEG or PNG is named as a photograph for the page to read.
- Flat operations also become one SVG, with no script. A solid stays in the PNG.

The PNG is compressed here (runs of the left pixel and of the row above, fixed codes): a flat 2048 x 2048 picture is about 150 KB of base64 instead of 22 MB. `checkAgainst` says in `checked` what the task's words let it look at; an empty list means nothing was compared.

An operation it does not know is skipped, and the note names it. A scene that names nothing is refused. Two calls with the same scene return the same PNG.
