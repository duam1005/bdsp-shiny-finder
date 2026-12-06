"""Run the PokeFinder harness and store starter generation results as fixtures.
usage: python3 gen_pokefinder_fixtures.py <pf-harness-binary> <out.json>"""
import json, random, subprocess, sys
random.seed(387390393)
binp, out = sys.argv[1], sys.argv[2]
cases = []
raw = json.loads(subprocess.check_output([binp, "raw", "0x1234567812345678", "0x1234567812345678", "11"]).decode().splitlines()[0])
cases.append({"kind": "raw", "seed0": "0x1234567812345678", "seed1": "0x1234567812345678", "values": raw})
for i, species in enumerate([387, 390, 393, 387, 387, 390, 393]):
    s = [random.getrandbits(32) for _ in range(4)]
    tid, sid = random.getrandbits(16), random.getrandbits(16)
    maxadv = 60000 if i < 3 else 400
    res = json.loads(subprocess.check_output([binp, *map(str, s), str(species), str(maxadv), str(tid), str(sid)]))
    keep = [r for r in res if r["advances"] <= 300 or r["shiny"]]
    cases.append({"kind": "static", "species": species, "state": s, "tid": tid, "sid": sid,
                  "maxAdvances": maxadv, "results": keep})
    print(species, "shinies:", sum(1 for r in res if r["shiny"]))
json.dump({"source": "Admiral-Fish/PokeFinder Core/RNG/Xorshift.cpp + Core/Gen8/Generators/StaticGenerator8.cpp (GPL-3.0), commit 68db0ea", "cases": cases}, open(out, "w"))
