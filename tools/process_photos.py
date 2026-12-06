#!/usr/bin/env python3
"""Приводит портреты героев к единому стилю. Лица и награды не перерисовываются.

Что делает (одинаково для всех фото):
  1. срезает тонкие рамки скана по краям;
  2. кадрирует до 4:5 (по лицу, если в OpenCV есть детектор; иначе — с запасом над головой);
  3. мягко убирает цифровой шум (без «пластилина»);
  4. выравнивает уровни и цвет, добавляет общий холодный тон и лёгкую виньетку;
  5. аккуратно повышает резкость и сохраняет в WebP 800x1000.

Использование:
    pip install pillow opencv-python numpy
    python tools/process_photos.py ИСХОДНИКИ ВЫХОД
Пример:
    python tools/process_photos.py tools/originals img/heroes
Если исходник меньше 800 px по ширине, он увеличивается Lanczos без «придумывания» деталей: лучше взять фото побольше.
"""
import sys, pathlib
import numpy as np, cv2
from PIL import Image

W, H = 800, 1000

def trim_borders(a, frac=0.012):
    h, w = a.shape[:2]
    dy, dx = int(h * frac), int(w * frac)
    return a[dy:h - dy, dx:w - dx]

def face_center(gray):
    try:
        path = cv2.data.haarcascades + 'haarcascade_frontalface_default.xml'
        det = cv2.CascadeClassifier(path)
        if det.empty():
            return None
        faces = det.detectMultiScale(gray, 1.1, 5, minSize=(max(60, gray.shape[1] // 8),) * 2)
        if len(faces):
            x, y, w, h = max(faces, key=lambda f: f[2] * f[3])
            return x + w / 2, y + h / 2, h
    except Exception:
        pass
    return None

def crop_4x5(a):
    h, w = a.shape[:2]
    tw = min(w, int(h * 4 / 5)); th = int(tw * 5 / 4)
    if th > h: th = h; tw = int(h * 4 / 5)
    fc = face_center(cv2.cvtColor(a, cv2.COLOR_BGR2GRAY))
    if fc:
        cx, cy, fh = fc
        x0 = int(np.clip(cx - tw / 2, 0, w - tw))
        y0 = int(np.clip(cy - th * 0.38, 0, h - th))      # лицо в верхней трети кадра
    else:
        x0 = (w - tw) // 2
        y0 = int((h - th) * 0.12)                         # небольшой запас над головой
    return a[y0:y0 + th, x0:x0 + tw]

def grade(a):
    a = cv2.fastNlMeansDenoisingColored(a, None, 3, 3, 5, 15)          # слабое шумоподавление
    lab = cv2.cvtColor(a, cv2.COLOR_BGR2LAB)
    l, A, B = cv2.split(lab)
    lo, hi = np.percentile(l, (0.6, 99.4))                                 # выравнивание уровней
    l = np.clip((l.astype(np.float32) - lo) * 255.0 / max(hi - lo, 1), 0, 255)
    l = 255 * (l / 255) ** 0.96                                            # лёгкое осветление теней
    B = B.astype(np.float32) - 4                                           # общий холодный тон
    out = cv2.cvtColor(cv2.merge([l.astype(np.uint8), A, np.clip(B, 0, 255).astype(np.uint8)]), cv2.COLOR_LAB2BGR)
    h, w = out.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    v = 1 - 0.22 * (((xx - w / 2) / (w / 2)) ** 2 + ((yy - h * 0.42) / (h * 0.7)) ** 2)   # виньетка
    return np.clip(out * np.clip(v, 0.7, 1)[..., None], 0, 255).astype(np.uint8)

def sharpen(a, amount=0.55):
    blur = cv2.GaussianBlur(a, (0, 0), 1.3)
    return cv2.addWeighted(a, 1 + amount, blur, -amount, 0)

def process(src, dst):
    a = cv2.cvtColor(np.array(Image.open(src).convert('RGB')), cv2.COLOR_RGB2BGR)
    a = crop_4x5(trim_borders(a))
    a = grade(a)
    a = cv2.resize(a, (W, H), interpolation=cv2.INTER_LANCZOS4)
    a = sharpen(a)
    Image.fromarray(cv2.cvtColor(a, cv2.COLOR_BGR2RGB)).save(dst, 'WEBP', quality=88, method=6)

if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    src, dst = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]); dst.mkdir(parents=True, exist_ok=True)
    for f in sorted(src.iterdir()):
        if f.suffix.lower() in ('.jpg', '.jpeg', '.png', '.webp'):
            process(f, dst / (f.stem + '.webp')); print('готово:', f.name)
