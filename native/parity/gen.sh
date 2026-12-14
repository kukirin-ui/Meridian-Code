#!/bin/sh
# Regenerates the parity vectors and the Unicode tables from the built Java at this commit.
# Usage: sh native/parity/gen.sh   (JAVA_HOME defaults to /workspace/toolchains/jdk17)
set -e
[ -n "$JAVA_HOME" ] || JAVA_HOME=/workspace/toolchains/jdk17
here=$(cd "$(dirname "$0")" && pwd); repo=$(cd "$here/../.." && pwd)
out=$(mktemp -d); trap 'rm -rf "$out"' EXIT
cd "$repo"
"$JAVA_HOME/bin/javac" -nowarn -d "$out" \
  voice/aurora/src/main/java/meridian/voice/aurora/Learning.java voice/aurora/src/main/java/meridian/voice/aurora/Dsp.java \
  voice/aurora/src/main/java/meridian/voice/aurora/SpeechGate.java kernel/bandit/src/main/java/meridian/kernel/bandit/Arm.java \
  kernel/bandit/src/main/java/meridian/kernel/bandit/Ranker.java library/card-search/src/main/java/meridian/library/cardsearch/CardSearch.java \
  library/card/src/main/java/meridian/library/card/CardKnowledge.java library/mind/src/main/java/meridian/library/mind/Mind.java \
  kernel/db/src/main/java/meridian/kernel/db/Db.java kernel/text/src/main/java/meridian/kernel/text/Text.java \
  kernel/trust/src/main/java/meridian/kernel/trust/Trust.java kernel/trust/src/main/java/meridian/kernel/trust/Env.java \
  kernel/json/src/main/java/meridian/kernel/json/Json.java "$here/java/VectorGen.java" "$here/java/UnicodeGen.java"
"$JAVA_HOME/bin/java" -cp "$out" UnicodeGen "$repo/native/retrieval/src/unicode_tables.rs"
"$JAVA_HOME/bin/java" -cp "$out" VectorGen "$here/vectors.json"
echo "vectors: $(wc -c < "$here/vectors.json") bytes"
