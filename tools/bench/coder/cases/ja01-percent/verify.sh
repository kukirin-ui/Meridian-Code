#!/bin/sh
# the hidden judge of ja01-percent: run from inside the project copy; exit 0 = resolved
T=$(mktemp -d) && trap 'rm -rf "$T"' EXIT
cat > "$T/V.java" <<'EOF'
public class V {
    public static void main(String[] a) {
        if (Money.percentOf(200, 15) != 30 || Money.percentOf(50, 50) != 25 || Money.percentOf(7, 100) != 7) System.exit(1);
    }
}
EOF
javac -d "$T" *.java "$T/V.java" && java -cp "$T" V
