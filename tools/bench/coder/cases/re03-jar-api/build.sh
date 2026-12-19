#!/bin/sh
# builds this case's compiled evidence into the project copy (the current folder) from $1, the case's hidden/
# folder, which the Coder never sees; nothing compiled is kept in the repository
set -e
T=$(mktemp -d)
javac -d "$T" "$1/Pricing.java"
mkdir -p lib
(cd "$T" && jar cf pricing.jar Pricing.class 2>/dev/null || python3 -c "import zipfile; z = zipfile.ZipFile('pricing.jar', 'w'); z.write('Pricing.class'); z.close()")
mv "$T/pricing.jar" lib/
rm -rf "$T"
