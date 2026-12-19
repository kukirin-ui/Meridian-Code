[ "$(sh ext.sh notes.txt)" = txt ] || { echo 'notes.txt'; exit 1; }
echo PASS
