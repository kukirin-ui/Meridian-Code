#!/bin/sh
# the hidden judge of ja04-avg: run from inside the project copy; exit 0 = resolved
T=$(mktemp -d) && trap 'rm -rf "$T"' EXIT
cat > "$T/V.java" <<'EOF'
public class V {
    public static void main(String[] a) {
        if (Stats.avg(new int[0]) != 0 || Stats.avg(new int[] {2, 4}) != 3 || Stats.avg(new int[] {7}) != 7) System.exit(1);
    }
}
EOF
javac -d "$T" *.java "$T/V.java" && java -cp "$T" V
