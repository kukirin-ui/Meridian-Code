#!/bin/sh
# Regenerates the parity vectors and the Unicode tables from the Java the Rust core replaced (voice/aurora's Learning.java, how
# Aurora learned the way you speak, among them). That Java left the tree in 43eb9f07; REF is the last commit that has it, and
# git archive brings it back into a temporary folder. A shallow clone does not have that commit.
# Usage: sh native/parity/gen.sh [bench]   (JAVA_HOME defaults to /workspace/toolchains/jdk17)
set -e
[ -n "$JAVA_HOME" ] || JAVA_HOME=/workspace/toolchains/jdk17
# the tables are Java 17's Unicode; another Java knows other letters, and every text comparison with the Rust core would differ
"$JAVA_HOME/bin/java" -version 2>&1 | grep -q 'version "17' || { echo "gen.sh needs Java 17: $JAVA_HOME has another one"; exit 1; }
REF=cd789494633a9166bef049850db369bf48cebbc9
here=$(cd "$(dirname "$0")" && pwd); repo=$(cd "$here/../.." && pwd)
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
src="voice/aurora/src/main/java/meridian/voice/aurora/Learning.java voice/aurora/src/main/java/meridian/voice/aurora/Dsp.java
  voice/aurora/src/main/java/meridian/voice/aurora/SpeechGate.java kernel/bandit/src/main/java/meridian/kernel/bandit/Arm.java
  kernel/bandit/src/main/java/meridian/kernel/bandit/Ranker.java library/card-search/src/main/java/meridian/library/cardsearch/CardSearch.java
  library/card/src/main/java/meridian/library/card/CardKnowledge.java library/mind/src/main/java/meridian/library/mind/Mind.java
  kernel/db/src/main/java/meridian/kernel/db/Db.java kernel/text/src/main/java/meridian/kernel/text/Text.java
  kernel/trust/src/main/java/meridian/kernel/trust/Trust.java kernel/trust/src/main/java/meridian/kernel/trust/Env.java
  kernel/json/src/main/java/meridian/kernel/json/Json.java"
mkdir "$work/ref" "$work/classes"
# shellcheck disable=SC2086
git -C "$repo" archive "$REF" $src | tar -x -C "$work/ref"
# shellcheck disable=SC2086
(cd "$work/ref" && "$JAVA_HOME/bin/javac" -nowarn -d "$work/classes" $src "$here/java/VectorGen.java" "$here/java/UnicodeGen.java" "$here/java/Bench.java")
if [ "$1" = bench ]; then "$JAVA_HOME/bin/java" -cp "$work/classes" Bench; exit 0; fi
"$JAVA_HOME/bin/java" -cp "$work/classes" UnicodeGen "$repo/native/retrieval/src/unicode_tables.rs"
"$JAVA_HOME/bin/java" -cp "$work/classes" VectorGen "$here/vectors.json"
echo "vectors: $(wc -c < "$here/vectors.json") bytes"
