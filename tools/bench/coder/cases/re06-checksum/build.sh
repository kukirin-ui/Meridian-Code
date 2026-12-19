#!/bin/sh
# builds this case's compiled evidence into the project copy (the current folder) from $1, the case's hidden/
# folder, which the Coder never sees; nothing compiled is kept in the repository
set -e
T=$(mktemp -d)
javac -d "$T" "$1/Checksum.java"
mkdir -p lib
(cd "$T" && python3 -c "import zipfile; z = zipfile.ZipFile('server.jar', 'w'); z.write('Checksum.class'); z.close()")
mv "$T/server.jar" lib/
rm -rf "$T"
