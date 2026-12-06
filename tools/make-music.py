#!/usr/bin/env python3
# מוזיקת רקע מקורית לסרטון ההתקנה של תכל׳ס.
# נוצרת מאפס (סינתזה), ולכן אין בה שום שאלה של זכויות יוצרים.
# אופי: לופ רגוע וניטרלי - מרימבה/פלאקים רכים מעל פד חמים. בלי דרמה, בלי בילד.
import numpy as np, sys, wave

SR = 44100
DUR = 37.0
BPM = 96.0
BEAT = 60.0 / BPM          # 0.625s
BAR = 4 * BEAT             # 2.5s

def nz(n):  # רעש לבן רך לנשימה של הפד
    return np.random.default_rng(7).standard_normal(n) * 0.0012

def pluck(freq, dur, amp, decay=0.40, harm=(1.0, 0.28, 0.11, 0.05)):
    """מרימבה/פלאק: הרמוניות עם דעיכה אקספוננציאלית ואטאק קצר."""
    n = int(SR * dur)
    t = np.arange(n) / SR
    env = np.exp(-t / decay)
    atk = np.minimum(1.0, t / 0.006)          # אטאק 6ms - בלי קליק
    out = np.zeros(n)
    for i, h in enumerate(harm, start=1):
        # הרמוניות גבוהות דועכות מהר יותר - ככה זה נשמע עץ ולא אורגן
        out += h * np.sin(2 * np.pi * freq * i * t) * np.exp(-t / (decay / (1 + 0.55 * (i - 1))))
    return out * env * atk * amp

def pad(freqs, dur, amp, attack=1.4):
    """פד: סינוסים עם דיטיון קל, כניסה איטית. יושב מתחת לכל השאר."""
    n = int(SR * dur)
    t = np.arange(n) / SR
    env = np.minimum(1.0, t / attack) * np.minimum(1.0, (dur - t) / 0.9)
    out = np.zeros(n)
    for f in freqs:
        for d in (-0.12, 0.0, 0.12):           # דיטיון -> רוחב ורכות
            out += np.sin(2 * np.pi * (f + d) * t + np.random.default_rng(int(f)).random() * 6.28)
    out /= (len(freqs) * 3)
    # טרמולו עדין מאוד, שהפד לא יישמע סטטי
    out *= 1.0 + 0.05 * np.sin(2 * np.pi * 0.12 * t)
    return out * env * amp

def place(buf, sig, at, panL=0.5):
    i = int(at * SR)
    n = min(len(sig), len(buf[0]) - i)
    if n <= 0: return
    buf[0][i:i+n] += sig[:n] * np.sqrt(1 - panL)
    buf[1][i:i+n] += sig[:n] * np.sqrt(panL)

def lowpass(x, cutoff=2600.0):
    """מסנן פשוט בתדר - מוריד את החדות המתכתית של הסינתזה."""
    from scipy.signal import butter, sosfilt
    sos = butter(2, cutoff / (SR / 2), btype='low', output='sos')
    return sosfilt(sos, x)

def reverb(x, amount=0.22):
    """הדהוד קצר: כמה השהיות דועכות. נותן חלל בלי לטשטש."""
    out = x.copy()
    for ms, g in ((37, 0.42), (71, 0.30), (113, 0.21), (167, 0.13)):
        d = int(SR * ms / 1000)
        out[d:] += x[:-d] * g * amount
    return out

# ---- הרמוניה: Am - F - C - G. קונסוננטי, ניטרלי, ומסתדר כלופ ----
N = {'F3':174.61,'G3':196.00,'A3':220.00,'B3':246.94,'C4':261.63,'D4':293.66,
     'E4':329.63,'F4':349.23,'G4':392.00,'A4':440.00,'C5':523.25,'E5':659.25,'D5':587.33}
CHORDS = [
    (['A3','C4','E4','A4'], ['A3','E4'], 110.00),   # Am
    (['F3','A3','C4','F4'], ['F3','C4'], 87.31),    # F
    (['C4','E4','G4','C5'], ['C4','G4'], 130.81),   # C
    (['G3','B3','D4','G4'], ['G3','D4'], 98.00),    # G
]
PATTERN = [0, 1, 2, 3, 2, 1, 2, 3]   # שמינית לפי שמינית - עולה ויורד בעדינות
# גרסה ב': שקטה ודלילה יותר - רבעים במקום שמיניות, הפד קדימה
CALM = len(sys.argv) > 2 and sys.argv[2] == 'calm'
if CALM:
    PATTERN = [0, 2, 3, 2]

total = int(SR * DUR)
buf = [np.zeros(total), np.zeros(total)]

bar = 0
while bar * BAR < DUR:
    notes, padn, bassf = CHORDS[bar % 4]
    t0 = bar * BAR
    # פד
    place(buf, pad([N[x] / 2 for x in padn], BAR + 1.2, 0.46 if CALM else 0.30), t0, 0.5)
    # בס רך בתחילת התיבה
    place(buf, pluck(bassf, 1.9, 0.26, decay=0.75, harm=(1.0, 0.18, 0.06)), t0, 0.5)
    # ארפג'ו
    step = BEAT if CALM else BEAT / 2
    for k, idx in enumerate(PATTERN):
        at = t0 + k * step
        if at >= DUR: break
        f = N[notes[idx]]
        accent = 1.0 if k % 4 == 0 else (0.72 if k % 2 == 0 else 0.56)
        panL = 0.5 + (0.16 if k % 2 else -0.16)      # פיזור סטריאו עדין
        place(buf, pluck(f, 1.3, 0.21 * accent), at, panL)
        # הדהוד-אוקטבה חלש, רק בהדגשות - נותן נצנוץ
        if k % 4 == 0:
            place(buf, pluck(f * 2, 0.9, 0.055), at + 0.02, 1 - panL)
    bar += 1

L, R = lowpass(buf[0]) + nz(total), lowpass(buf[1]) + nz(total)
L, R = reverb(L), reverb(R)

# ---- מאסטר: פייד-אין, פייד-אאוט נקי בדיוק על הסוף, ונירמול שקט ----
t = np.arange(total) / SR
fin = np.minimum(1.0, t / 1.3) ** 1.5
fout = np.minimum(1.0, (DUR - t) / 2.6) ** 1.2
L *= fin * fout; R *= fin * fout
peak = max(np.abs(L).max(), np.abs(R).max())
L, R = L / peak * 0.5, R / peak * 0.5          # ראש שקט - זו מוזיקת רקע

st = np.empty(total * 2); st[0::2] = L; st[1::2] = R
with wave.open(sys.argv[1], 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((np.clip(st, -1, 1) * 32767).astype('<i2').tobytes())
print('wrote', sys.argv[1], round(DUR, 2), 's  peak', round(float(peak), 3))
