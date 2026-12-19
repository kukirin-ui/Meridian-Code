#!/bin/sh
# the hidden judge of sh02-ext: run from inside the project copy; exit 0 = resolved
[ "$(sh ext.sh README)" = "" ] && [ "$(sh ext.sh a.tar.gz)" = gz ] && [ "$(sh ext.sh x.txt)" = txt ] && [ "$(sh ext.sh dir/Makefile)" = "" ]
