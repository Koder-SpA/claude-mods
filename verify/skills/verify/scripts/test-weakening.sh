#!/usr/bin/env bash
# test-weakening.sh <base>
#
# Reads `git diff <base>...HEAD` and flags changes that weaken the test suite:
#   - added skips/focus: .skip( .only( xit( xdescribe( xtest( @pytest.mark.skip t.Skip(
#   - removed lines with expect( or assert
#   - deleted test files (path containing "test" or "spec")
#   - lowered or removed coverage thresholds in config files
#   - added or updated snapshot files
#
# Exit 0 when clean, 1 when there are findings, 2 on usage or git errors.
# Plain bash + git + awk; works on macOS bash 3.2 and BSD awk (no mapfile, no GNU flags).

set -u

if [ $# -ne 1 ] || [ -z "$1" ]; then
  echo "uso: test-weakening.sh <base>" >&2
  exit 2
fi

base=$1

if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "test-weakening: no es un repositorio git" >&2
  exit 2
fi

if ! git rev-parse --verify --quiet "${base}^{commit}" >/dev/null; then
  echo "test-weakening: base desconocida: ${base}" >&2
  exit 2
fi

diff_out=$(git -c core.quotepath=false diff --no-color --no-ext-diff -U0 \
  --src-prefix=a/ --dst-prefix=b/ "${base}...HEAD") || {
  echo "test-weakening: git diff fallo para ${base}...HEAD" >&2
  exit 2
}

report=$(printf '%s\n' "$diff_out" | awk '
function flag(path, line, kind, text) {
  gsub(/^[ \t]+/, "", text)
  if (length(text) > 100) text = substr(text, 1, 100) "..."
  printf "%s:%s: [%s] %s\n", path, line, kind, text
}

# Number that follows a threshold-like key on a line, or "" if none.
function thr_key(s,    t) {
  t = tolower(s)
  if (match(t, /coveragethreshold|cov-fail-under|fail_under|minimum[_-]coverage|min[_-]coverage|thresholds?/)) {
    return substr(t, RSTART, RLENGTH)
  }
  if (cfg && match(t, /(branches|functions|lines|statements).?[ \t]*[:=]/)) {
    return substr(t, RSTART, RLENGTH - 1)
  }
  return ""
}
function thr_num(s,    rest) {
  # first number after the key and a ":" "=" or space
  if (match(s, /[:=][ \t]*[0-9]+(\.[0-9]+)?/)) {
    rest = substr(s, RSTART, RLENGTH)
    sub(/^[:=][ \t]*/, "", rest)
    return rest + 0
  }
  if (match(s, /(under|threshold)[= ][ \t]*[0-9]+(\.[0-9]+)?/)) {
    rest = substr(s, RSTART, RLENGTH)
    sub(/^[a-z]+[= ][ \t]*/, "", rest)
    return rest + 0
  }
  return -1
}
function flush_thr(    k) {
  for (k in rm_n) {
    if (k in ad_n) {
      if (ad_n[k] < rm_n[k]) {
        flag(file, ad_l[k], "cobertura", "umbral bajado de " rm_n[k] " a " ad_n[k] " (" k ")")
      }
    } else {
      flag(file, rm_l[k], "cobertura", "umbral eliminado (" k ", era " rm_n[k] ")")
    }
  }
  delete rm_n; delete rm_l; delete ad_n; delete ad_l
}

BEGIN { file = ""; snap_done = 0; deleted = 0; cfg = 0; inhdr = 0 }

/^diff --git / {
  flush_thr()
  file = ""; snap_done = 0; deleted = 0; cfg = 0; old = ""; inhdr = 1
  next
}
/^deleted file mode/ { deleted = 1; next }
inhdr && /^--- / {
  old = substr($0, 5)
  if (old == "/dev/null") old = ""; else sub(/^a\//, "", old)
  next
}
inhdr && /^\+\+\+ / {
  p = substr($0, 5)
  if (p == "/dev/null") {
    file = old
    low = tolower(file)
    if (low ~ /(test|spec)/) {
      flag(file, 1, "test-borrado", "archivo de test eliminado")
    }
  } else {
    sub(/^b\//, "", p)
    file = p
  }
  low = tolower(file)
  cfg = (low ~ /(jest|vitest|nyc|karma|codecov|coverage|package\.json|pyproject|setup\.cfg|tox\.ini|\.ya?ml$|\.toml$|\.ini$|\.cfg$)/)
  next
}
/^@@ / {
  flush_thr()
  inhdr = 0
  # @@ -a[,b] +c[,d] @@
  s = $0
  match(s, /-[0-9]+/); oln = substr(s, RSTART + 1, RLENGTH - 1) + 0
  match(s, /\+[0-9]+/); nln = substr(s, RSTART + 1, RLENGTH - 1) + 0
  low = tolower(file)
  if (!snap_done && file != "" && low ~ /(\.snap$|__snapshots__\/|\.snap\.)/) {
    flag(file, nln, "snapshot", "snapshot modificado o agregado")
    snap_done = 1
  }
  next
}
/^\+/ {
  line = substr($0, 2)
  if (line ~ /\.skip\(|\.only\(|(^|[^A-Za-z0-9_])xit\(|(^|[^A-Za-z0-9_])xdescribe\(|(^|[^A-Za-z0-9_])xtest\(|@pytest\.mark\.skip|t\.Skip\(|t\.SkipNow\(/) {
    flag(file, nln, "skip", line)
  }
  k = thr_key(line)
  if (k != "") { v = thr_num(line); if (v >= 0) { ad_n[k] = v; ad_l[k] = nln } }
  nln++
  next
}
/^-/ {
  line = substr($0, 2)
  if (line ~ /expect\(/ || tolower(line) ~ /assert/) {
    flag(file, oln, "aserción-quitada", line " (linea en base)")
  }
  k = thr_key(line)
  if (k != "") { v = thr_num(line); if (v >= 0) { rm_n[k] = v; rm_l[k] = oln } }
  oln++
  next
}
END { flush_thr() }
')

if [ -n "$report" ]; then
  echo "test-weakening: hallazgos en ${base}...HEAD"
  printf '%s\n' "$report"
  exit 1
fi

echo "test-weakening: limpio (${base}...HEAD)"
exit 0
