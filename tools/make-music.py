#!/usr/bin/env python3
"""
מוזיקת רקע מקורית לסרטוני תכל׳ס. נוצרת מאפס בסינתזה - אין בה שום חומר מוקלט,
ולכן אין בה שום שאלה של זכויות יוצרים.

אופי: קצבי ובהיר. סולם מז'ור, בלי אקורדים מינוריים, עם כלי הקשה אמיתיים
(בס-דראם, מחיאה, היי-האט) - בלי אלה זה נשמע כמו מוזיקת מעליות.

    python3 make-music.py out.wav [--bpm 122] [--dur 37] [--calm]

--calm  גרסה רגועה יותר: טמפו נמוך, פחות היי-האט, פלאקים רכים יותר.
"""
import argparse, numpy as np, wave

SR = 44100
rng = np.random.default_rng(11)

# ---------------------------------------------------------------- כלי נגינה
def env_exp(n, decay, attack=0.004):
    t = np.arange(n) / SR
    return np.exp(-t / decay) * np.minimum(1.0, t / attack)

def pluck(freq, dur, amp, decay=0.22, bite=0.08):
    """פלאק בהיר וקצר. טרנזיינט רעש קטן בהתחלה נותן נקישה שנשמעת כמו כלי אמיתי."""
    n = int(SR * dur); t = np.arange(n) / SR
    out = np.zeros(n)
    for i, h in enumerate((1.0, 0.42, 0.20, 0.09, 0.04), start=1):
        out += h * np.sin(2 * np.pi * freq * i * t) * np.exp(-t / (decay / (1 + 0.5 * (i - 1))))
    k = int(SR * 0.012)
    out[:k] += rng.standard_normal(k) * bite * np.linspace(1, 0, k) ** 2
    return out * env_exp(n, decay) * amp

def bass(freq, dur, amp, decay=0.30):
    """בס עגול עם קצת רוויה - נוכח בלי לבלוע את המיקס."""
    n = int(SR * dur); t = np.arange(n) / SR
    x = np.sin(2 * np.pi * freq * t) + 0.30 * np.sin(2 * np.pi * freq * 2 * t)
    x = np.tanh(x * 1.5) / 1.5
    return x * env_exp(n, decay, attack=0.008) * amp

def kick(amp=0.95):
    """בס-דראם: מעטפת תדר מ-120Hz ל-45Hz. זה מה שנותן את הדחיפה."""
    n = int(SR * 0.32); t = np.arange(n) / SR
    f = 45 + 78 * np.exp(-t / 0.028)
    ph = 2 * np.pi * np.cumsum(f) / SR
    body = np.sin(ph) * np.exp(-t / 0.11)
    click = rng.standard_normal(int(SR * 0.004)) * 0.28
    out = body.copy(); out[:len(click)] += click
    return np.tanh(out * 1.35) * amp

def clap(amp=0.42):
    """מחיאה: שלושה פרצי רעש צמודים עם זנב קצר - ככה זה נשמע אנושי ולא כמו ביפ."""
    n = int(SR * 0.30); out = np.zeros(n)
    for off, g in ((0, 1.0), (0.011, 0.75), (0.023, 0.55)):
        i = int(SR * off); m = n - i
        out[i:] += rng.standard_normal(m) * g * np.exp(-np.arange(m) / SR / 0.028)
    out += rng.standard_normal(n) * 0.30 * np.exp(-np.arange(n) / SR / 0.085)
    return bandpass(out, 1100, 3600) * amp

def hat(amp=0.17, open_=False):
    d = 0.085 if open_ else 0.030
    n = int(SR * (0.22 if open_ else 0.08))
    x = rng.standard_normal(n) * np.exp(-np.arange(n) / SR / d)
    return highpass(x, 7200) * amp

# ---------------------------------------------------------------- עיבוד
def _sos(kind, cut, order=2):
    from scipy.signal import butter
    w = np.asarray(cut, dtype=float) / (SR / 2)
    return butter(order, np.clip(w, 1e-4, 0.999), btype=kind, output='sos')

def highpass(x, f):
    from scipy.signal import sosfilt; return sosfilt(_sos('high', f), x)

def lowpass(x, f):
    from scipy.signal import sosfilt; return sosfilt(_sos('low', f), x)

def bandpass(x, lo, hi):
    from scipy.signal import sosfilt; return sosfilt(_sos('band', [lo, hi]), x)

def reverb(x, amount=0.16):
    out = x.copy()
    for ms, g in ((29, 0.40), (59, 0.28), (97, 0.18), (149, 0.10)):
        d = int(SR * ms / 1000)
        out[d:] += x[:-d] * g * amount
    return out

def place(buf, sig, at, pan=0.5):
    i = int(at * SR); n = min(len(sig), len(buf[0]) - i)
    if n <= 0 or i < 0: return
    buf[0][i:i+n] += sig[:n] * np.sqrt(1 - pan)
    buf[1][i:i+n] += sig[:n] * np.sqrt(pan)

# ---------------------------------------------------------------- המוזיקה
# C - F - G - F : מז'ור לכל אורכו. בלי אקורד מינורי אחד, ולכן בלי העצב.
NOTE = {'C3':130.81,'D3':146.83,'E3':164.81,'F3':174.61,'G3':196.00,'A3':220.00,
        'C4':261.63,'D4':293.66,'E4':329.63,'F4':349.23,'G4':392.00,'A4':440.00,
        'C5':523.25,'D5':587.33,'E5':659.25,'G5':783.99,'A5':880.00}
CHORDS = [  # (תווים לארפג'ו, תו הבס)
    (['C4','E4','G4','C5','E5'], 'C3'),
    (['F3','A3','C4','F4','A4'], 'F3'),
    (['G3','D4','G4','B3' if False else 'D5','G5'], 'G3'),
    (['F3','A3','C4','F4','C5'], 'F3'),
]
# תבנית בשמיניות על פני תיבה (8 צעדים). None = שתיקה, שנותנת לגרוב לנשום.
MELODY = [0, 2, 4, 2, 3, 1, 2, None]
BASSHITS = [0.0, 0.75, 2.0, 2.5, 3.5]      # בפעימות - סינקופה קלה

def build(dur, bpm, calm):
    beat = 60.0 / bpm
    bar = 4 * beat
    total = int(SR * dur)
    buf = [np.zeros(total), np.zeros(total)]
    nbars = int(np.ceil(dur / bar))
    hum = lambda: rng.normal(0, 0.006)      # הזזות זעירות בזמן - בלי זה נשמע מכונה

    for b in range(nbars):
        t0 = b * bar
        notes, bn = CHORDS[b % 4]
        full = b >= (2 if not calm else 3)          # הכלים נכנסים אחרי פתיחה קצרה
        tail = (b + 1) * bar > dur - bar            # התיבה האחרונה - מדלילים

        # --- בס
        for pos in BASSHITS:
            if calm and pos in (0.75, 2.5): continue
            place(buf, bass(NOTE[bn] / 2, beat * 1.6, 0.30 if full else 0.20), t0 + pos * beat + hum())

        # --- ארפג'ו
        for k, idx in enumerate(MELODY):
            if idx is None: continue
            at = t0 + k * (beat / 2) + hum()
            if at >= dur: break
            acc = 1.0 if k == 0 else (0.78 if k % 2 == 0 else 0.60)
            pan = 0.5 + (0.18 if k % 2 else -0.18)
            place(buf, pluck(NOTE[notes[idx]], 0.9, (0.17 if calm else 0.21) * acc,
                             decay=0.30 if calm else 0.20), at, pan)

        if not full:
            continue

        # --- כלי הקשה: זה מה שמוציא את זה ממוזיקת מעליות
        for pos in (0.0, 1.5, 2.0, 3.5) if not calm else (0.0, 2.0):
            if tail and pos > 2.0: continue
            place(buf, kick(0.95 if pos in (0.0, 2.0) else 0.62), t0 + pos * beat)
        for pos in (1.0, 3.0):
            if tail and pos > 1.0: continue
            place(buf, clap(), t0 + pos * beat + hum(), 0.5)
        steps = 8 if calm else 16
        for s in range(steps):
            if tail and s > steps // 2: break
            at = t0 + s * (bar / steps) + hum()
            if at >= dur: break
            on_beat = (s % (steps // 4)) == 0
            place(buf, hat(0.19 if on_beat else 0.10, open_=(s == steps - 2)),
                  at, 0.5 + (0.22 if s % 2 else -0.22))

    return buf

def master(buf, dur):
    total = len(buf[0])
    L = reverb(lowpass(buf[0], 15000))
    R = reverb(lowpass(buf[1], 15000))
    t = np.arange(total) / SR
    L *= np.minimum(1, t / 0.5) * np.minimum(1, (dur - t) / 1.8)
    R *= np.minimum(1, t / 0.5) * np.minimum(1, (dur - t) / 1.8)
    peak = max(np.abs(L).max(), np.abs(R).max())
    L, R = np.tanh(L / peak * 0.80) * 0.72, np.tanh(R / peak * 0.80) * 0.72
    return L, R

if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('out'); p.add_argument('--bpm', type=float, default=122)
    p.add_argument('--dur', type=float, default=37.0); p.add_argument('--calm', action='store_true')
    a = p.parse_args()
    L, R = master(build(a.dur, a.bpm, a.calm), a.dur)
    st = np.empty(len(L) * 2); st[0::2] = L; st[1::2] = R
    with wave.open(a.out, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(st, -1, 1) * 32767).astype('<i2').tobytes())
    print(f'{a.out}  {a.dur}s  {a.bpm}bpm  {"calm" if a.calm else "groove"}')
