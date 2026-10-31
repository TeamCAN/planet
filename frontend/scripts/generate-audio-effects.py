"""Generate original deterministic mono PCM effects; no third-party samples required."""
import math
import random
import struct
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / 'public/assets/audio'
RATE = 24000

def write(name, samples, peak=.88):
    maximum = max(abs(s) for s in samples) or 1
    pcm = b''.join(struct.pack('<h', round(s / maximum * peak * 32767)) for s in samples)
    with wave.open(str(ROOT / name), 'wb') as output:
        output.setnchannels(1)
        output.setsampwidth(2)
        output.setframerate(RATE)
        output.writeframes(pcm)

def explosion(name, duration, seed, bass):
    rng = random.Random(seed)
    low = mid = phase = 0
    samples = []
    for i in range(int(RATE * duration)):
        t = i / RATE
        noise = rng.uniform(-1, 1)
        low += .025 * (noise - low)
        mid += .24 * (noise - mid)
        phase += 2 * math.pi * (bass + 70 * math.exp(-t * 14)) / RATE
        attack = 1 - math.exp(-t * 1800)
        body = 2.5 * low * math.exp(-t * 2.5) + .42 * math.sin(phase) * math.exp(-t * 6)
        crack = .65 * noise * math.exp(-t * 65) + .85 * mid * math.exp(-t * 8)
        debris = .16 * noise * math.exp(-t * 4) * max(0, math.sin(t * 73)) ** 8
        tail = min(1, (duration - t) * 12)
        samples.append(math.tanh((body + crack + debris) * 1.5) * attack * tail)
    write(name, samples)

explosion('sfx/grenade-explosion.wav', 1.6, 812, 48)
explosion('sfx/rocket-explosion.wav', 2.1, 941, 34)

# Short energy pulses overlap at the laser's 20Hz firing rate, making a sustained
# electrical beam texture without starting an unbounded persistent audio loop.
rng = random.Random(1701)
values = []
phase = 0
duration = .085
for i in range(int(RATE * duration)):
    t = i / RATE
    phase += 2 * math.pi * (680 + 600 * math.exp(-t * 65)) / RATE
    carrier = math.sin(phase + 1.8 * math.sin(2 * math.pi * 180 * t))
    shimmer = .22 * math.sin(phase * 2) + .08 * rng.uniform(-1, 1)
    envelope = min(1, t / .004) * math.exp(-t * 24) * min(1, (duration - t) / .025)
    values.append((carrier * .65 + shimmer) * envelope)
write('sfx/laser-fire.wav', values, .72)

# A fast band-limited air sweep and a restrained metallic trailing ring.
rng = random.Random(2401)
values = []
low = phase = 0
duration = .34
for i in range(int(RATE * duration)):
    t = i / RATE
    noise = rng.uniform(-1, 1)
    low += (.025 + .32 * math.exp(-((t - .085) / .06) ** 2)) * (noise - low)
    sweep = low * math.sin(math.pi * min(1, t / .24)) ** 1.5 if t < .24 else 0
    phase += 2 * math.pi * (2400 - 1100 * min(1, t / .12)) / RATE
    ring = .07 * math.sin(phase) * math.exp(-max(0, t - .065) * 22) * min(1, t / .065)
    envelope = min(1, t / .008) * min(1, (duration - t) / .045)
    values.append((sweep * 2.7 + ring) * envelope)
write('sfx/katana-swing.wav', values, .8)

for name, duration, freq, decay, seed in [
    ('player-hit', .23, 90, 18, 11),
]:
    rng = random.Random(seed)
    values = []
    for i in range(int(RATE * duration)):
        t = i / RATE
        tone = math.sin(2 * math.pi * freq * t) + .3 * math.sin(2 * math.pi * freq * 1.5 * t)
        value = (.7 * tone + .3 * rng.uniform(-1, 1)) * math.exp(-t * decay)
        values.append(value * min(1, t * 2500) * min(1, (duration-t) * 200))
    write('sfx/' + name + '.wav', values, .65)

# Periodic filtered noise and periodic low tones make a seamless underwater loop.
rng = random.Random(808)
length = RATE * 4
noise = [rng.uniform(-1, 1) for _ in range(length)]
low = 0
values = []
for cycle in range(2):
    for i, n in enumerate(noise):
        low += .008 * (n - low)
        if cycle:
            t = i / RATE
            values.append(low + .025 * math.sin(2 * math.pi * 48 * t) + .012 * math.sin(2 * math.pi * 73 * t))
write('ambient/water-ambient.wav', values, .45)
