#!/bin/sh
# the hidden judge of sh01-max: run from inside the project copy; exit 0 = resolved
. ./lib.sh
[ "$(max 3 5)" = 5 ] && [ "$(max 7 2)" = 7 ] && [ "$(max 4 4)" = 4 ] && [ "$(max -1 -3)" = -1 ]
