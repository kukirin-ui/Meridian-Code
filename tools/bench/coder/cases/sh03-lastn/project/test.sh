T=$(mktemp) || exit 1
printf '1\n2\n3\n4\n5\n' > "$T"
out=$(sh lastn.sh 3 "$T")
rm -f "$T"
[ "$out" = "$(printf '3\n4\n5')" ] || { echo "got: $out"; exit 1; }
echo PASS
