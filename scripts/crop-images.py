#!/usr/bin/env python3
"""
Cắt ảnh cocktail của IBA về cùng một khung 4:5, bỏ bớt khoảng đen phía trên và đặt ly rượu vào giữa.

  python3 scripts/crop-images.py <thư-mục-ảnh-gốc> [thư-mục-ra=public/img/cocktails]

Ảnh gốc của IBA là ảnh dọc 2:3 (1077x1616), ly nằm ở nửa dưới, nền quầy bar tối có đèn mờ.
Cách tìm ly: ly có viền sắc nét còn đèn nền bị nhoè, nên lấy vùng có độ tương phản cạnh (gradient) cao
ở dải giữa ảnh, rồi cắt khung 4:5 sao cho ly chiếm khoảng 3/4 chiều cao.
Cần Pillow + numpy:  pip install pillow numpy
"""
import sys, os, json
import numpy as np
from PIL import Image, ImageFilter

SRC = sys.argv[1]
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), '..', 'public', 'img', 'cocktails')
W, H = 480, 600            # khung ra, tỉ lệ 4:5
FILL = 0.76                # ly chiếm ~76% chiều cao khung
os.makedirs(OUT, exist_ok=True)

def glass_box(img):
    small = img.convert('L').resize((img.width // 4, img.height // 4), Image.BILINEAR)
    a = np.asarray(small.filter(ImageFilter.GaussianBlur(0.8)), dtype=np.float32)
    gx = np.abs(np.diff(a, axis=1))[:-1, :]
    gy = np.abs(np.diff(a, axis=0))[:, :-1]
    g = np.hypot(gx, gy)
    h, w = g.shape
    mask = g > max(18.0, np.percentile(g, 97))
    x0, x1 = int(w * 0.2), int(w * 0.8)       # ly luôn ở dải giữa
    band = mask[:, x0:x1]
    rows = band.sum(axis=1)
    thr = max(2, int(0.012 * (x1 - x0)))
    on = np.where(rows >= thr)[0]
    on = on[on > h * 0.04]                     # bỏ mép trên cùng
    if len(on) == 0:
        return None
    # lấy cụm hàng liên tục lớn nhất (bỏ đèn lẻ phía trên / phản chiếu mặt quầy)
    groups, start, prev = [], on[0], on[0]
    for r in on[1:]:
        if r - prev > h * 0.06:
            groups.append((start, prev)); start = r
        prev = r
    groups.append((start, prev))
    score = lambda t: (t[1] - t[0]) + 0.5 * band[t[0]:t[1] + 1].sum() / max(1, x1 - x0)
    i = max(range(len(groups)), key=lambda k: score(groups[k]))
    top, bot = groups[i]
    # nối các mảnh gần nhau: chân ly mảnh / tối hay bị tách khỏi miệng ly
    for g in groups[i + 1:]:
        if g[0] - bot < h * 0.25: bot = g[1]
        else: break
    for g in reversed(groups[:i]):
        if top - g[1] < h * 0.07: top = g[0]
        else: break
    cols = band[top:bot + 1].sum(axis=0)
    xs = np.where(cols >= max(1, cols.max() * 0.08))[0]
    left, right = x0 + xs[0], x0 + xs[-1]
    weights = cols.astype(np.float64)
    cx = x0 + (np.arange(len(cols)) * weights).sum() / max(1.0, weights.sum())
    s = 4
    return dict(top=top * s, bottom=bot * s, left=left * s, right=right * s, cx=cx * s)

def crop(img, b):
    iw, ih = img.size
    gh = max(b['bottom'] - b['top'], ih * 0.18)
    gw = b['right'] - b['left']
    ch = min(ih, max(gh / FILL, gw / 0.86 * H / W))   # ly rộng (coupe, cốc) cũng phải vừa chiều ngang
    cw = ch * W / H
    if cw > iw:
        cw = iw; ch = cw * H / W
    cy = (b['top'] + b['bottom']) / 2 + gh * 0.02       # hơi lệch xuống: chừa chỗ cho đồ trang trí phía trên
    cx = (b['left'] + b['right']) / 2 * 0.5 + b['cx'] * 0.5
    x = min(max(0, cx - cw / 2), iw - cw)
    y = min(max(0, cy - ch / 2), ih - ch)
    return img.crop((round(x), round(y), round(x + cw), round(y + ch))).resize((W, H), Image.LANCZOS)

report = {}
for f in sorted(os.listdir(SRC)):
    if not f.endswith('.webp'):
        continue
    img = Image.open(os.path.join(SRC, f)).convert('RGB')
    b = glass_box(img)
    if not b:
        print('không tìm thấy ly, giữ khung giữa-dưới:', f)
        b = dict(top=img.height * 0.45, bottom=img.height * 0.9, left=img.width * 0.3, right=img.width * 0.7, cx=img.width / 2)
    crop(img, b).save(os.path.join(OUT, f), 'WEBP', quality=82, method=6)
    report[f[:-5]] = {k: round(float(v)) for k, v in b.items()}
print(f'Đã cắt {len(report)} ảnh -> {OUT}')
if os.environ.get('CROP_REPORT'):
    json.dump(report, open(os.environ['CROP_REPORT'], 'w'), indent=1)
