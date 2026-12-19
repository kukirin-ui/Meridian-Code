#!/bin/sh
# builds this case's compiled evidence into the project copy (the current folder) from $1, the case's hidden/
# folder, which the Coder never sees; nothing compiled is kept in the repository
set -e
python3 -c "import py_compile, sys; py_compile.compile(sys.argv[1], cfile='tax.pyc', doraise=True)" "$1/tax.py"
