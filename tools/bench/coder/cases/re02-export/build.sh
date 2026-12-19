#!/bin/sh
# builds this case's compiled evidence into the project copy (the current folder) from $1, the case's hidden/
# folder, which the Coder never sees; nothing compiled is kept in the repository
set -e
mkdir -p lib
cc -O2 -shared -fPIC -o lib/libstats.so "$1/stats.c"
