printf '1\n2\n3\n4\n5\n' > /tmp/lastn-test.$$
out=$(sh lastn.sh 3 /tmp/lastn-test.$$)
rm -f /tmp/lastn-test.$$
[ "$out" = "$(printf '3\n4\n5')" ] || { echo "got: $out"; exit 1; }
echo PASS
