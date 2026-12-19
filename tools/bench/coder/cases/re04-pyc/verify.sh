#!/bin/sh
# the hidden judge of re04-pyc: run from inside the project copy; exit 0 = resolved
[ -f tax.py ] || exit 1
python3 -c "
import importlib.util as u
s = u.spec_from_file_location('t', 'tax.py'); t = u.module_from_spec(s); s.loader.exec_module(t)
assert t.gross(100) == 125.0 and t.gross(19.99) == 24.99 and t.gross(0) == 0, (t.gross(100), t.gross(19.99))
assert t.label(100) == '125.00 incl. 25% VAT' and t.label(0) == 'free' and t.label(-3) == 'free', t.label(100)
"
