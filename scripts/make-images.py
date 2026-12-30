#!/usr/bin/env python3
"""Make the fast-loading copies of every photo in src/assets/img/home.

Run this after adding or replacing a .jpg there:  python3 scripts/make-images.py
It writes WebP copies at several widths into src/assets/img/home/opt/ and lists them in data/images.json.
The build reads that list and points each <img> at the right size for the screen. A photo with no entry
in the list is simply served as the original .jpg, so nothing breaks if this is not run.
File names carry a short fingerprint of the original, so a replaced photo gets new names and is never served stale.
"""
import hashlib, json, os, sys
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'src/assets/img/home'); OUT = os.path.join(SRC, 'opt'); os.makedirs(OUT, exist_ok=True)
WIDTHS = [320, 480, 800, 1280, 1920]
manifest, keep, made = {}, set(), 0
for f in sorted(os.listdir(SRC)):
    if not f.endswith('.jpg'): continue
    name = f[:-4]; path = os.path.join(SRC, f)
    h = hashlib.sha1(open(path, 'rb').read()).hexdigest()[:8]
    im = Image.open(path).convert('RGB'); w, hh = im.size
    widths = [x for x in WIDTHS if x < w] + [w] if w <= WIDTHS[-1] else [x for x in WIDTHS if x <= w]
    widths = sorted(set(widths))
    for x in widths:
        out = f'{name}-{x}.{h}.webp'; keep.add(out); p = os.path.join(OUT, out)
        if not os.path.exists(p):
            im.resize((x, round(hh * x / w)), Image.LANCZOS).save(p, 'WEBP', quality=74 if x > 480 else 76, method=6); made += 1
    manifest[name] = {'w': w, 'h': hh, 'hash': h, 'widths': widths}
removed = 0
for f in os.listdir(OUT):
    if f.endswith('.webp') and f not in keep: os.remove(os.path.join(OUT, f)); removed += 1
json.dump(manifest, open(os.path.join(ROOT, 'data/images.json'), 'w'), indent=0, sort_keys=True)
print(f'{len(manifest)} photos, {made} new copies written, {removed} old copies removed')
