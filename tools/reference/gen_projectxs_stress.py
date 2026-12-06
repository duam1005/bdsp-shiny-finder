"""Large randomized comparison set from the ORIGINAL Project_Xs (not committed; used by tests/stress.test.ts).
usage: python3 gen_projectxs_stress.py <Project_Xs/src> <out.json> [n_recov] [n_reident] [seed]"""
import json, os, random, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "cv2stub"))
sys.path.insert(0, sys.argv[1])
import io, contextlib
import rngtool
from xorshift import Xorshift

n_recov = int(sys.argv[3]) if len(sys.argv) > 3 else 200
n_reid = int(sys.argv[4]) if len(sys.argv) > 4 else 60
random.seed(int(sys.argv[5]) if len(sys.argv) > 5 else 777)

def observe(state, npc, n, phase=0):
    rng = Xorshift(*state); blinks, iv = [], []; tick = 0; last = None
    while len(blinks) < n:
        r = rng.getNextRandSequence(npc + 1)[phase]; tick += 1
        if (r & 0b1110) == 0:
            blinks.append(r & 1); iv.append(tick - last if last is not None else random.randint(1, 30)); last = tick
    return blinks, iv

cases = []
for i in range(n_recov):
    npc = 0 if i % 4 else 1
    n = random.choice([40, 40, 40, 36, 45])
    state = [random.getrandbits(32) for _ in range(4)]
    blinks, raw = observe(state, npc, n)
    corrupt = None
    if i % 5 == 4:  # corrupted observation: Project_Xs must reject (assert) and so must we
        j = random.randint(1, n - 2)
        if random.random() < 0.5: raw[j] += random.choice([-1, 1]) if raw[j] > 1 else 1; corrupt = "interval"
        else: blinks[j] ^= 1; corrupt = "type"
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            res = rngtool.recov(blinks, raw, npc=npc)
        out = {"ok": True, "state": res.getState()}
    except Exception as e:
        out = {"ok": False, "error": type(e).__name__}
    cases.append({"kind": "recov", "npc": npc, "trueInitialState": state, "blinks": blinks, "rawIntervals": raw, "corrupt": corrupt, "projectXs": out})

for i in range(n_reid):
    npc = i % 2
    base = [random.getrandbits(32) for _ in range(4)]
    skip = random.randint(100, 250000); skip -= skip % (npc + 1)
    pre = Xorshift(*base); pre.advance(skip)
    b20, _ = observe(pre.getState(), npc, 20)
    _, r8 = observe(pre.getState(), npc, 8)
    with contextlib.redirect_stdout(io.StringIO()):
        r1 = rngtool.reidentifyByBlinks(Xorshift(*base), b20, npc=npc, search_max=300000, return_advance=True)
        r2 = rngtool.reidentifyByIntervals(Xorshift(*base), r8, npc=npc, search_max=300000, return_advance=True)
    cases.append({"kind": "reident", "npc": npc, "baseState": base, "trueSkip": skip, "blinks": b20, "rawIntervals": r8, "searchMax": 300000,
                  "projectXs": {"byBlinks": None if r1 is None else {"advance": r1[1], "state": r1[0].getState()},
                                "byIntervals": None if r2 is None else {"advance": r2[1], "state": r2[0].getState()}}})
json.dump({"cases": cases}, open(sys.argv[2], "w"))
print("recov ok:", sum(1 for c in cases if c["kind"] == "recov" and c["projectXs"]["ok"]), "/", n_recov,
      "corrupted:", sum(1 for c in cases if c.get("corrupt")))
