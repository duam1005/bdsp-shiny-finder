#!/usr/bin/env bash
# Build a small CLI that links PokeFinder's ORIGINAL Xorshift.cpp / StaticGenerator8.cpp.
# usage: ./build.sh <path-to-PokeFinder-checkout> [output-binary]
set -euo pipefail
PF=$(cd "$1" && pwd); OUT=${2:-./pf-harness}; HERE=$(cd "$(dirname "$0")" && pwd)
g++ -std=c++23 -O2 -I"$HERE/stub" -I"$PF" \
  -DPERSONAL_BIN="\"$PF/Core/Resources/Personal/Gen8/personal_bdsp.bin\"" \
  "$HERE/main.cpp" "$HERE/personal_stub.cpp" \
  "$PF/Core/RNG/Xorshift.cpp" "$PF/Core/RNG/Xoroshiro.cpp" "$PF/Core/Util/Nature.cpp" \
  "$PF/Core/Gen8/Generators/StaticGenerator8.cpp" "$PF/Core/Gen8/Profile8.cpp" "$PF/Core/Parents/Profile.cpp" \
  "$PF/Core/Parents/Filters/StateFilter.cpp" "$PF/Core/Parents/States/State.cpp" -o "$OUT"
echo "built $OUT"
