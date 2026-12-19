#!/bin/sh
# the hidden judge of ja02-parse: run from inside the project copy; exit 0 = resolved
T=$(mktemp -d) && trap 'rm -rf "$T"' EXIT
cat > "$T/V.java" <<'EOF'
public class V {
    public static void main(String[] a) {
        if (Parse.toInt("abc", 0) != 0 || Parse.toInt("", 7) != 7 || Parse.toInt(null, -1) != -1 || Parse.toInt(" 42 ", 0) != 42) System.exit(1);
    }
}
EOF
javac -d "$T" *.java "$T/V.java" && java -cp "$T" V
