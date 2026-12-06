"""Synthesize a Y4M 'camera' video of a blinking eye driven by a known Xorshift state.
Blink model = Project_Xs: one roll per tick; blink if (r & 0b1110) == 0; double if r & 1.
usage: python3 make_fake_camera.py <out.y4m> <truth.json> [seconds]"""
import json, sys
import numpy as np

W, H, FPS, TICK = 160, 120, 30, 1.0175
S = [0x13579BDF, 0x2468ACE0, 0xFEDCBA98, 0x01234567]

def xs(st):
    s0, s1, s2, s3 = st
    t = (s0 ^ (s0 << 11)) & 0xFFFFFFFF
    t ^= t >> 8
    t ^= s3 ^ (s3 >> 19)
    return [s1, s2, s3, t & 0xFFFFFFFF], t & 0xFFFFFFFF

seconds = float(sys.argv[3]) if len(sys.argv) > 3 else 600
st = list(S); closed = []; rolls = []
n = int(seconds / TICK)
for k in range(1, n + 1):
    st, r = xs(st); rolls.append(r)
    if (r & 0b1110) == 0:
        t0 = k * TICK
        closed.append((t0, t0 + 0.15))
        if r & 1: closed.append((t0 + 0.42, t0 + 0.57))

yy, xx = np.mgrid[0:H, 0:W]
open_img = np.full((H, W), 190, np.uint8)
open_img[((xx - 80) / 22.0) ** 2 + ((yy - 60) / 14.0) ** 2 < 1] = 35
open_img[((xx - 86) / 5.0) ** 2 + ((yy - 55) / 5.0) ** 2 < 1] = 230
closed_img = np.full((H, W), 190, np.uint8)
closed_img[58:62, 58:102] = 60
rng = np.random.default_rng(1)
with open(sys.argv[1], 'wb') as f:
    f.write(f'YUV4MPEG2 W{W} H{H} F{FPS}:1 Ip A1:1 C420jpeg\n'.encode())
    uv = np.full((H // 2) * (W // 2) * 2, 128, np.uint8).tobytes()
    ci = 0
    for i in range(int(seconds * FPS)):
        t = i / FPS
        while ci < len(closed) and closed[ci][1] < t: ci += 1
        is_closed = ci < len(closed) and closed[ci][0] <= t <= closed[ci][1]
        img = (closed_img if is_closed else open_img).astype(np.int16) + rng.integers(-6, 7, (H, W))
        f.write(b'FRAME\n'); f.write(np.clip(img, 0, 255).astype(np.uint8).tobytes()); f.write(uv)
json.dump({'state': S, 'tick': TICK, 'blinks': len([1 for r in rolls if (r & 14) == 0])}, open(sys.argv[2], 'w'))
print('blinks in video:', sum(1 for r in rolls if (r & 14) == 0))
