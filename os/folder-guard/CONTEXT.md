# Folder guard

Every folder holds only what its rules allow. Walks the phone's ~/.meridian (or any tree) and reports what is missing and
what does not belong. It reports; it never moves or deletes anything.

- Kind: service · state: built · after: -

## The code

src/main/java/meridian/os/folderguard/FolderGuard.java, tested in src/test (gradle :os:folder-guard:test).

    rule(id, where, required, allowed)   a folder that may hold only these names
    open(id, where, required)            a folder that may hold anything (a station's own folder)
    check(tree)                          MISSING and NOT_ALLOWED findings, in path order
    phone(stations)                      the new ~/.meridian: config, data, state, cache, run (one folder per station,
                                         area-id), keys (*.key, *.env), releases (numbers and current)
    disk(root)                           the Tree port on the real disk; a map in tests

## Why

The old apps keep about 30 kinds of things loose in ~/.meridian. The guard makes every stray file visible; moving them is
the migration's job, after the owner says how (move once, or start empty).
