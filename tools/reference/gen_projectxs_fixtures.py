"""Generate seed-recovery fixtures by running the ORIGINAL Project_Xs code.

usage: python3 gen_projectxs_fixtures.py <path-to-Project_Xs/src> <out.json>

Blink observations are synthesized from a known Xorshift state with the same
model Project_Xs uses (one roll per character per ~1.018 s tick, blink when
(r & 0b1110) == 0, blink type = r & 1). The known state is kept so tests can
check the recovered state is the truth, and the Project_Xs output is stored so
the TypeScript port can be compared to it byte-for-byte.
"""
import json, os, random, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "cv2stub"))
sys.path.insert(0, sys.argv[1])
import rngtool  # noqa: E402  (original Project_Xs module)
from xorshift import Xorshift  # noqa: E402

random.seed(20261206)

def observe(state, npc, n_blinks, phase=0):
    """Return (blinks, rawintervals, true_state_at_first_roll) for one character.
    The observed character rolls at stream positions phase, phase+npc+1, ..."""
    rng = Xorshift(*state)
    blinks, intervals = [], []
    tick = 0
    last_tick = None
    first_roll_state = None
    while len(blinks) < n_blinks:
        rolls = rng.getNextRandSequence(npc + 1)
        r = rolls[phase]
        tick += 1
        if (r & 0b1110) == 0:
            blinks.append(r & 1)
            intervals.append(tick - last_tick if last_tick is not None else random.randint(1, 30))
            last_tick = tick
    return blinks, intervals

cases = []
for i in range(12):
    npc = 0 if i < 8 else 1
    state = [random.getrandbits(32) for _ in range(4)]
    blinks, raw = observe(state, npc, 40)
    try:
        res = rngtool.recov(blinks, raw, npc=npc)
        out = {"ok": True, "state": res.getState()}
    except AssertionError:
        out = {"ok": False}
    cases.append({"kind": "recov", "npc": npc, "trueInitialState": state,
                  "blinks": blinks, "rawIntervals": raw, "projectXs": out})

# reidentification: known base state, observation starting after an unknown advance
for i in range(10):
    npc = 0 if i < 5 else 1
    base = [random.getrandbits(32) for _ in range(4)]
    skip = random.randint(1000, 200000)
    if npc:
        skip -= skip % 2
    pre = Xorshift(*base); pre.advance(skip)
    blinks20, raw20 = observe(pre.getState(), npc, 20)
    blinks7, raw7 = observe(pre.getState(), npc, 8)
    r1 = rngtool.reidentifyByBlinks(Xorshift(*base), blinks20, npc=npc, search_max=300000, return_advance=True)
    r2 = rngtool.reidentifyByIntervals(Xorshift(*base), raw7, npc=npc, search_max=300000, return_advance=True)
    cases.append({"kind": "reident", "npc": npc, "baseState": base, "trueSkip": skip,
                  "blinks": blinks20, "rawIntervalsForBlinks": raw20, "rawIntervals": raw7, "searchMax": 300000,
                  "projectXs": {
                      "byBlinks": None if r1 is None else {"advance": r1[1], "state": r1[0].getState()},
                      "byIntervals": None if r2 is None else {"advance": r2[1], "state": r2[0].getState()}}})

# Starly / pokemon blink interval float (rangefloat 3..12 + 0.285)
fl = []
x = Xorshift(*[random.getrandbits(32) for _ in range(4)])
st = x.getState()
for _ in range(50):
    fl.append(x.rangefloat(3, 12) + 0.285)
cases.append({"kind": "rangefloat", "state": st, "values": fl})

json.dump({"source": "papajefe/Project_Xs src/rngtool.py + src/calc.py + src/xorshift.py (MIT)", "cases": cases},
          open(sys.argv[2], "w"), indent=1)
print("wrote", len(cases), "cases")
