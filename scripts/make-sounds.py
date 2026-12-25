"""Regenerates the starter sounds in src/ui/sounds. They are made from scratch here, so nobody else owns them. Needs numpy and ffmpeg."""
import numpy as np, os, subprocess
R = 48000; rng = np.random.default_rng(7); out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../src/ui/sounds')
t = lambda s: np.arange(int(s * R)) / R
def env(n, a=.005, r=.1): e = np.ones(n); i, j = int(a * R), int(r * R); e[:i] = np.linspace(0, 1, i); e[-j:] *= np.linspace(1, 0, j); return e
def phase(f, n): return 2 * np.pi * np.cumsum(np.broadcast_to(f, n)) / R
def brass(f, s, bright=9):
    x = t(s); f = np.broadcast_to(f, len(x)); p = phase(f, len(x)); return sum(np.sin(p * k) / k ** 1.1 for k in range(1, bright)) * env(len(x), .03, .08)
def low(x, hz): # gentle one-pole filter, run twice
    k = np.exp(-2 * np.pi * hz / R); n = int(R / hz * 3); h = (1 - k) * k ** np.arange(n)
    return np.convolve(np.convolve(x, h)[:len(x)], h)[:len(x)]
def at(parts):
    n = max(int(s * R) + len(x) for s, x in parts); y = np.zeros(n)
    for s, x in parts: i = int(s * R); y[i:i + len(x)] += x
    return y
def bell(f, s, d=5): x = t(s); return sum(np.sin(2 * np.pi * f * k * x) * np.exp(-d * x * k ** .7) * a for k, a in ((1, 1), (2, .45), (3.01, .2), (4.2, .1)))
def drum(f, s=.3): x = t(s); return np.sin(phase(f * (1 + 1.2 * np.exp(-x * 40)), len(x))) * np.exp(-x * 14)
def snare(s=.2): x = t(s); w = rng.normal(size=len(x)); return (w - low(w, 1500)) * np.exp(-x * 22) * .5 + drum(190, s) * .5
def crash(s=1.6): x = t(s); w = rng.normal(size=len(x)); return (w - low(w, 4000)) * np.exp(-x * 3.2) * .5
def horn(s): x = t(s); return np.tanh(2.2 * sum(brass(f * (1 + .004 * np.sin(2 * np.pi * 6 * x)), s, 14) for f in (466, 554, 698)) / 3)
def claps(s): return at([(rng.uniform(0, s) ** 1, (lambda n: (lambda w: (w - low(w, 900)) * np.exp(-t(.03)[:n] * rng.uniform(90, 190)))(rng.normal(size=n)))(int(.03 * R)) * rng.uniform(.2, 1)) for _ in range(int(s * 260))])
def slide(f0, f1, s): x = t(s); return brass(np.linspace(f0, f1, len(x)) * (1 + .012 * np.sin(2 * np.pi * 5.5 * x)), s)
def cricket(): x = t(.9); return np.sin(2 * np.pi * 4300 * x) * (np.sin(2 * np.pi * 30 * x) > .1) * (np.sin(2 * np.pi * 2.6 * x) > 0) * .5
c = claps(3); cl = c * np.minimum(1, np.linspace(0, 9, len(c))) * np.minimum(1, np.linspace(3, 0, len(c)))
sounds = {
    'Cabin chime': at([(0, bell(587, 1.8, 2.2)), (.55, bell(466, 2.2, 2))]),
    'Air horn': at([(0, horn(.14)), (.2, horn(.14)), (.4, horn(.14)), (.6, horn(.95))]),
    'Rimshot': at([(0, snare()), (.18, drum(150)), (.42, snare() * 1.1), (.42, crash())]),
    'Sad trombone': at([(0, brass(294, .34)), (.4, brass(277, .34)), (.8, brass(262, .34)), (1.2, slide(247, 226, 1.3))]),
    'Ta-da': at([(0, sum(brass(f, .16) for f in (392, 494, 587)) / 2), (.2, sum(brass(f, 1.2) for f in (392, 494, 587, 784)) / 2), (.2, crash() * .5)]),
    'Applause': cl,
    'Drum roll': at([(i * .045, snare(.12) * (.35 + .65 * i / 46)) for i in range(46)] + [(2.1, crash()), (2.1, drum(70, .5) * 1.4)]),
    'Crickets': at([(0, cricket()), (1.15, cricket()), (2.3, cricket())]),
    'Wrong answer': np.tanh(3 * (brass(110, .9, 20) + brass(116, .9, 20))) * .7,
    'Level up': at([(i * .085, bell(f, .5, 7)) for i, f in enumerate((523, 659, 784, 1047, 1319, 1568))]),
}
os.makedirs(out, exist_ok=True)
for name, y in sounds.items():
    y = y / np.max(np.abs(y)); y *= min(1, .16 / np.sqrt(np.mean(y[np.abs(y) > .02] ** 2))) # about as loud as each other
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'f32le', '-ar', str(R), '-ac', '1', '-i', '-', '-c:a', 'libopus', '-b:a', '56k', '-bitexact', f'{out}/{name}.ogg'], input=y.astype('<f4').tobytes(), check=True)
