. ./lib.sh
[ "$(max 3 5)" = 5 ] || { echo 'max 3 5 is not 5'; exit 1; }
[ "$(max 7 2)" = 7 ] || { echo 'max 7 2 is not 7'; exit 1; }
echo PASS
