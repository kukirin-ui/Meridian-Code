# hardware: how to work here

- Each folder is one station; its station.json says what it is and what it needs first; ORDER says the order to build them.
- Before changing a station, read its CONTEXT.md and RULES.md; open work is in its TASK.md.
- Test one station: gradle :hardware:<id>:test. Check every station: python3 tools/check/check.py.
- New station: python3 tools/gen/scaffold.py new hardware/<id> --name ... --kind ... --purpose ...
