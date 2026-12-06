"""Timeline fixtures from a line-by-line TRANSCRIPTION of Project_Xs
src/player_blink_gui.py (reidentifying_work, timeline branch) using the ORIGINAL
Project_Xs Xorshift class. time.sleep/perf_counter are replaced by a virtual clock;
the advance / rng arithmetic and the heapq ordering are copied unchanged.

usage: python3 gen_timeline_fixtures.py <path-to-Project_Xs/src> <out.json>
"""
import heapq, json, random, sys
sys.path.insert(0, sys.argv[1])
from xorshift import Xorshift  # original

cfg = {"npc": 1, "advance_delay": 41, "advance_delay_2": 48, "pokemon_npc": 2, "timeline_npc": -1, "white_delay": 0.0}
random.seed(5)
cases = []
for _ in range(8):
    state = [random.getrandbits(32) for _ in range(4)]
    start_adv = random.randint(0, 5000)
    press_after = random.randint(3, 60)  # user presses "Timeline" after this many ticks
    rng = Xorshift(*state)
    advances = start_adv
    t = 0.0  # virtual perf_counter; first tick happens at t=0
    waituntil = t
    timelining = False
    count_down = None
    tick_no = 0
    ticks_done = 0
    while True:
        if tick_no == press_after:
            timelining = True
        if count_down is None:
            if timelining:
                count_down = 10
        elif count_down != 0:
            count_down -= 1
        else:
            break
        advances += cfg["npc"] + 1
        r = rng.getNextRandSequence(cfg["npc"] + 1)[-1]
        waituntil += 1.018
        ticks_done += 1
        t = waituntil  # sleep until waituntil
        tick_no += 1
    c1 = advances
    press1 = t
    rng.next()
    t += cfg["white_delay"]
    waituntil = t
    rng.advance(cfg["advance_delay"])
    advances += cfg["advance_delay"]
    queue = []
    for _ in range(cfg["timeline_npc"] + 1):
        heapq.heappush(queue, (waituntil + 1.017, 0))
    for _ in range(cfg["pokemon_npc"]):
        blink_int = rng.rangefloat(3, 12) + 0.285
        heapq.heappush(queue, (waituntil + blink_int, 1))
    count_down = 10
    events = []
    while queue and len(events) < 15:
        advances += 1
        w, q = heapq.heappop(queue)
        is_press = False
        if cfg["advance_delay_2"] != 0:
            if count_down > 0:
                count_down -= 1
            elif count_down != -1:
                count_down -= 1
                advances += cfg["advance_delay_2"]
                rng.advance(cfg["advance_delay_2"])
                is_press = True
        if q == 0:
            rng.next(); heapq.heappush(queue, (w + 1.017, 0))
        else:
            blink_int = rng.rangefloat(3, 12) + 0.285
            heapq.heappush(queue, (w + blink_int, 1))
        events.append({"time": w, "counter": advances, "isPress2": is_press})
    cases.append({"state": state, "startCounter": start_adv, "ticks": ticks_done, "c1": c1,
                  "press1": press1, "events": events,
                  "finalCounter": next(e["counter"] for e in events if e["isPress2"])})
json.dump({"source": "transcription of papajefe/Project_Xs src/player_blink_gui.py timeline (MIT) with original xorshift.py", "config": cfg, "cases": cases},
          open(sys.argv[2], "w"), indent=1)
print("wrote", len(cases))
