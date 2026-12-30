"""Build board and metal diffuse maps for hoop.py using the desktop Python."""
from pathlib import Path

import numpy as np
from PIL import Image

out = Path(__file__).parent / "assets"
out.mkdir(exist_ok=True)
rng = np.random.default_rng(2006)


def noise(w, h):
    grid = rng.standard_normal((h, w), dtype=np.float32)
    return np.asarray(Image.fromarray(grid).resize(size, Image.Resampling.BICUBIC))


def mix(a, b, amount):
    return a + (b - a) * np.clip(amount, 0, 1)[..., None]


def save(name, rgb):
    image = Image.fromarray(np.clip(rgb, 0, 255).astype("uint8"))
    image.save(out / ("hoop-" + name + ".jpg"), quality=93, subsampling=0)


def board():
    x = np.linspace(-.90, .90, size[0], dtype="f")[None, :]
    z = np.linspace(3.95, 2.90, size[1], dtype="f")[:, None]
    fleck = noise(*size)
    grain = noise(6, 950) + noise(17, 400) + .6 * noise(40, 70)
    chips = noise(170, 100) + .76 * noise(460, 300) + .7 * noise(88, 70) + .4 * fleck + .53 * noise(40, 27)
    eroded = np.minimum(.9 - abs(x), np.minimum(z - 2.9, 3.95 - z))
    joint = abs(((z - 2.9) * 8 / 1.05 + .5) % 1 - .5)
    wear = np.maximum(np.exp(-eroded * 73), .6 * np.exp(-joint * 20))
    wood = np.array([126, 83, 53], "f") + (10 * grain + 16 * fleck + 10 * chips)[..., None]
    offwhite = np.array([219, 218, 206], "f")
    ochre = np.array([186, 108, 54], "f")
    box = np.maximum(abs(x) - .295, abs(z - 3.225) - .225)
    line = np.minimum(eroded - .047, abs(box + .024) - .024)
    ink = (.0011 * grain + .0013 * chips - line) * 1200
    paint = mix(offwhite, ochre, np.clip(ink,0,1) * np.clip(1 - .58 * (chips - 1.15), 0, 1))
    rear = np.full_like(paint, offwhite * .89)
    shade = rng.uniform(-7, 6, size=9)[np.floor((z - 2.9) * 8 / 1.05).astype(int).clip(0, 7)]
    value = (shade + 5 * fleck + 4 * grain + 5 * noise(10, 6) - 34 * wear)[..., None]
    damage = (chips + 4.3 * wear + .27 * grain - 3.34) * 2.8
    paint = mix(paint + value, wood, damage)
    rear = mix(rear + value, wood, damage + 1.0)
    # Rust runs downhill from the four columns of screw heads.
    for px in (-.86, -.48, .48, .86):
        for i in range(8):
            pz = 2.9 + (i + .51) * 1.05 / 8
            r = (x - px) ** 2 + (z - pz) ** 2
            stain = np.exp(-r / .00014) + .7 * np.exp(-abs(x-px) * rng.uniform(145,350) + np.minimum(0, z-pz) * 35) * (z<pz)
            paint -= (stain * (1 + .27 * chips))[..., None] * np.array([70, 103, 125], "f")
    save("planks", np.concatenate((paint, rear), axis=0))


def metal():
    v, u = np.ogrid[0:1:1536j, 0:1:1024j]
    edge = np.minimum(np.minimum(u, 1-u), np.minimum(v, 1-v))
    speck = noise(*size)
    texture = noise(110, 150) + .8 * noise(270, 480) + .6 * speck + .68 * noise(32, 55)
    chip = texture + 4.4 * np.exp(-edge * 47) + .85 * noise(30, 45)
    streaks = np.maximum(0, noise(95, 9) + .42 * noise(390, 25) - 1.18)
    worn = np.array([149, 189, 173]) + (6 * speck + 6 * noise(21, 33) + 3 * noise(12, 8))[..., None]
    scabs = np.array([107, 56, 30]) + (19 * speck + 22 * noise(86, 69))[..., None]
    paint = mix(worn, scabs, .65 * streaks + .32 * np.maximum(0,chip - 2.1))
    save("steel", mix(paint, scabs * .77, 2.5 * (chip - 3.42)))
    save("stone", np.array([92, 86, 79]) + (19 * speck + 12 * texture + 6 * noise(9, 9))[..., None])
    save("iron", mix(scabs, np.array([71, 46, 34]), noise(33, 40)))


if __name__ == "__main__":
    size = (2016, 1176)
    board()
    size = (1024, 1536)
    metal()
