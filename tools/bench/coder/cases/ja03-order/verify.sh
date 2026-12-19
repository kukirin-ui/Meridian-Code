#!/bin/sh
# the hidden judge of ja03-order: run from inside the project copy; exit 0 = resolved
T=$(mktemp -d) && trap 'rm -rf "$T"' EXIT
cat > "$T/V.java" <<'EOF'
public class V {
    public static void main(String[] a) {
        if (Order.total(new int[] {5, 10, 20}) != 35 || Order.total(new int[] {4}) != 4 || Order.total(new int[0]) != 0) System.exit(1);
    }
}
EOF
javac -d "$T" *.java "$T/V.java" && java -cp "$T" V
