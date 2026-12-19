#!/bin/sh
# builds this case's compiled evidence into the project copy (the current folder) from $1, the case's hidden/
# folder, which the Coder never sees; nothing compiled is kept in the repository
set -e
mkdir -p bin
cc -O2 -s -o bin/server "$1/server.c"
