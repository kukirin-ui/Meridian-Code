# Media render

The painter the media page was missing. It does not ask a model and it does not guess a picture from a sentence.

A scene is JSON. `render` paints it.

- `w` and `h` are pixels, from 8 to 320. A larger number is cut down.
- `bg` is the background colour, three numbers.
- `frames` is 1 to 240. A number written as `[from, to]` moves across those frames. A picture that would not fit in memory is cut, and the note says so. That cut is memory, not a few seconds.
- `ops` is the list, at most 64. Each op is one of: `rect`, `disc`, `line`, `poly`, `text`, `grad`, `box3d`, `mesh`.
- `text` draws letters it has a glyph for (A to Z, digits, space, `.` and `-`). Another character is left blank.
- `box3d` is a lit cube. `mesh` is triangles (`verts`, `faces` of three indices). Nearer faces cover farther ones. One light.
- `audio.tracks` is up to four tones (`sine`, `square`, `saw`, `noise`) and becomes a WAV, 22050 Hz, at most 10 minutes. The noise is the same every time.
- A photograph's pixels can sit underneath the operations.
- `openFile` reads an OBJ mesh (what Blender exports), a WAV, and an mp4 enough to know its length and whether it has a picture track and a sound track. It does not decode the movie's pictures. A Blender `.blend` file is refused, and the note says to export OBJ. A JPEG or PNG is named as a photograph for the page to read.
- Flat operations also become one SVG, with no script. A solid stays in the PNG.

An operation it does not know is skipped, and the note names it. A scene that names nothing is refused. Two calls with the same scene return the same PNG.
