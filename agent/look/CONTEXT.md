# Project reader

- Kind: script · state: built · after: - · web after: kernel/page

What a project folder says about itself, without a model. One reader for every engine: `build.look`.

- **The reader** is `native/scan` (Rust, written by the Grok agent). Core carries it (`libmeridian_scan.so`); it runs in Termux,
  where the project is, and keeps an index in `~/.meridian/cache/agent-coder/scan`, so a second look reads only what changed.
  No limit on the number of files; what it skips it names.
- **map, find, search, uses, impact, around, edges** are the reader's own answers. A name counts as used from another file only
  when that file can see it there: in JavaScript a global or an import, in Java and Kotlin through its type, in Rust inside the
  crate or with the crate named, in Python by an import, in C and C++ through
  a header (never a `static` one), in Go inside the package or by a capital letter from an imported one, in Lua through require,
  in Ruby through require or the class's name, in Shell when the file is sourced or run.
- **error** starts from an error text: the places it names, put into the project's own paths, and for each missing name who
  defines it, or the nearest name there is (the reader's `near`). It is one Termux job. It reads the words of Python, JavaScript, Java, Kotlin, C, C++,
  Rust, Lua and Ruby errors.
- **Who asks:** the Coder (its map, the tool `uses`, and every failing check), the Fixer (its model seats get it beside the
  debugger's view, also when the program does not build), Diagnose (as the first cause, when the command ran in a project) and
  Android Lab (as measured findings; without a folder it reads the project that is open in the Coder), the Debugger's page (who
  calls the place where a program stopped, what it uses, what the project says about the error; one button hands all of it to the
  Coder's model) and `media.diagram` (a project's own links: the Coder's and Media's Diagram buttons, and Chat by words).
- **Without a model** all of this is shown as it is. With one, the model reads it before it writes anything.
- **Not here:** a Core without the reader, or without the open line to Termux, answers not-here; the Coder then uses its own
  small map (80 files). The folder has to be inside Termux's home or the shared storage, and is never the whole of either.
