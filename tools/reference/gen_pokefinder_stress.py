"""Large randomized PokeFinder comparison set (not committed; used by tests/stress.test.ts).
usage: python3 gen_pokefinder_stress.py <pf-harness> <out.json> [n_states] [advances]"""
import json, random, subprocess, sys
random.seed(int.from_bytes(b"pf", "big"))
binp, out = sys.argv[1], sys.argv[2]
n = int(sys.argv[3]) if len(sys.argv) > 3 else 30
adv = int(sys.argv[4]) if len(sys.argv) > 4 else 3000
cases = []
for i in range(n):
    sp = (387, 390, 393)[i % 3]
    s = [random.getrandbits(32) for _ in range(4)]
    tid, sid = random.getrandbits(16), random.getrandbits(16)
    init = random.randint(0, 255)
    res = json.loads(subprocess.check_output([binp, *map(str, s), str(sp), str(adv), str(tid), str(sid), str(init)]))
    rows = [[r["advances"], r["ec"], r["pid"], *r["ivs"], r["ability"], r["gender"], r["nature"], r["shiny"], r["height"], r["weight"]] for r in res]
    cases.append({"species": sp, "state": s, "tid": tid, "sid": sid, "initial": init, "rows": rows})
# shiny-dense set: long scan, keep only shinies (checks square/star + PID rewrite)
for i in range(6):
    sp = (387, 390, 393)[i % 3]
    s = [random.getrandbits(32) for _ in range(4)]
    tid, sid = random.getrandbits(16), random.getrandbits(16)
    res = json.loads(subprocess.check_output([binp, *map(str, s), str(sp), "200000", str(tid), str(sid)]))
    rows = [[r["advances"], r["ec"], r["pid"], *r["ivs"], r["ability"], r["gender"], r["nature"], r["shiny"], r["height"], r["weight"]] for r in res if r["shiny"]]
    cases.append({"species": sp, "state": s, "tid": tid, "sid": sid, "initial": 0, "rows": rows, "shinyOnly": True, "max": 200000})
json.dump({"cases": cases}, open(out, "w"))
print("rows:", sum(len(c["rows"]) for c in cases), "shiny rows:", sum(sum(1 for r in c["rows"] if r[14]) for c in cases))
