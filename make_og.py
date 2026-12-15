#!/usr/bin/env python3
# 「밤하늘 소원 등불」 대표 이미지 1200×900
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageChops
import os, math, random

HERE = os.path.dirname(os.path.abspath(__file__))
FDIR = os.path.join(os.path.dirname(HERE), 'cheotseon-receipt-mbti', '.fonts')

W, H = 1200, 900
SS = 2
w, h = W * SS, H * SS
rnd = random.Random(20261216)


def font(weight, size):
    return ImageFont.truetype(os.path.join(FDIR, 'Pretendard-%s.ttf' % weight), size)


def rgb(s):
    s = s.lstrip('#')
    return tuple(int(s[i:i + 2], 16) for i in (0, 2, 4))


def vgrad(size, stops):
    im = Image.new('RGB', (1, size[1]))
    d = ImageDraw.Draw(im)
    for y in range(size[1]):
        t = y / max(1, size[1] - 1)
        a = stops[0]
        b = stops[-1]
        for i in range(len(stops) - 1):
            if stops[i][0] <= t <= stops[i + 1][0]:
                a, b = stops[i], stops[i + 1]
                break
        k = (t - a[0]) / max(1e-6, b[0] - a[0])
        d.point((0, y), tuple(int(a[1][j] + (b[1][j] - a[1][j]) * k) for j in range(3)))
    return im.resize(size, Image.BILINEAR)


# ---------------- sky ----------------
SKY = vgrad((w, h), [
    (0.00, rgb('#03050c')), (0.26, rgb('#070d1c')), (0.50, rgb('#0b1428')),
    (0.64, rgb('#14213a')), (0.71, rgb('#192740')), (0.74, rgb('#0d1626')), (1.00, rgb('#04070d')),
])
img = SKY.copy()
d = ImageDraw.Draw(img)
glow = Image.new('RGB', (w, h), (0, 0, 0))
gd = ImageDraw.Draw(glow)

# stars
for _ in range(380):
    x, y = rnd.uniform(0, w), (rnd.random() ** 1.3) * h * 0.70
    r = rnd.uniform(0.7, 2.4) * SS
    a = int(45 + 175 * (1 - y / (h * 0.95)) * (0.4 + rnd.random() * 0.6))
    if x < w * 0.54 and y < h * 0.72:      # keep the title area clean
        if rnd.random() < 0.93:
            continue
        a = min(a, 45)
    d.ellipse([x - r, y - r, x + r, y + r], fill=(232, 238, 255, a))

# ---------------- moon ----------------
mx, my, mr = w * 0.845, h * 0.175, 34 * SS
for k in range(40, 0, -1):
    rr = mr * (1 + k * 0.42)
    a = max(0, int(9 * (1 - k / 40)))
    gd.ellipse([mx - rr, my - rr, mx + rr, my + rr], fill=(a, a - 1, max(0, a - 3)))
d.ellipse([mx - mr, my - mr, mx + mr, my + mr], fill=(255, 253, 246))
for i in range(8):
    a = rnd.uniform(0, 6.28); dist = rnd.uniform(0, mr * 0.72); cr = rnd.uniform(0.08, 0.17) * mr
    x, y = mx + math.cos(a) * dist, my + math.sin(a) * dist
    d.ellipse([x - cr, y - cr, x + cr, y + cr], fill=(230, 221, 201))

# ---------------- mountains + lake ----------------
HORIZON = int(h * 0.705)


def ridge(base_y, amp, color, seed):
    r = random.Random(seed)
    p1, p2, p3 = r.uniform(0, 6.28), r.uniform(0, 6.28), r.uniform(0, 6.28)
    pts = [(-20, base_y + 24)]
    x = -20
    while x <= w + 20:
        y = base_y - amp * (0.52 + 0.26 * math.sin(x * 0.0024 + p1)
                            + 0.15 * math.sin(x * 0.0068 + p2)
                            + 0.07 * math.sin(x * 0.018 + p3))
        pts.append((x, y))
        x += 8 * SS
    pts.append((w + 20, base_y + 24))
    d.polygon(pts, fill=color)


ridge(HORIZON, 54 * SS, rgb('#3a4967'), 11)
ridge(HORIZON, 38 * SS, rgb('#26344f'), 7)
ridge(HORIZON, 22 * SS, rgb('#121d31'), 3)

lake = vgrad((w, h - HORIZON), [(0.0, rgb('#1a2740')), (0.20, rgb('#0f1828')),
                                (0.62, rgb('#080e18')), (1.0, rgb('#04070d'))])
img.paste(lake, (0, HORIZON))
d = ImageDraw.Draw(img)

# moon reflection (soft, broken)
for i in range(70):
    t = i / 70
    yy = HORIZON + int((h - HORIZON) * t ** 0.9)
    spread = (10 + i * 1.6) * SS
    a = int(40 * (1 - t) ** 1.4)
    if a <= 0:
        continue
    xo = mx + math.sin(i * 1.7) * 4 * SS
    gd.line([(xo - spread, yy), (xo + spread, yy)], fill=(a, int(a * 0.86), int(a * 0.62)), width=2 * SS)

# ---------------- lanterns ----------------
CANDS = [
    (0.545, 0.360, 0.150, '#FFC46B', '#FF9E3D'),
    (0.700, 0.470, 0.115, '#FF7A52', '#FF4E2A'),
    (0.845, 0.560, 0.092, '#B69BFF', '#8E6DFF'),
    (0.455, 0.545, 0.083, '#84E8CD', '#41D6AF'),
    (0.615, 0.650, 0.070, '#FFA3C8', '#FF6FA8'),
    (0.930, 0.700, 0.056, '#FFC46B', '#FF9E3D'),
]


def lantern(cx, cy, hgt, col, gcol):
    wid = hgt * 0.66
    tw, bw = wid * 0.46, wid * 0.34
    y0, y1 = cy - hgt / 2, cy + hgt / 2
    pts = [
        (cx - tw, y0 + hgt * 0.09),
        (cx - tw * 1.10, y0 + hgt * 0.36),
        (cx - bw * 1.13, y0 + hgt * 0.78),
        (cx - bw, y1 - hgt * 0.02),
        (cx, y1 + hgt * 0.055),
        (cx + bw, y1 - hgt * 0.02),
        (cx + bw * 1.13, y0 + hgt * 0.78),
        (cx + tw * 1.10, y0 + hgt * 0.36),
        (cx + tw, y0 + hgt * 0.09),
        (cx, y0 - hgt * 0.025),
    ]
    edges = list(zip(pts, pts[1:] + pts[:1]))
    fy = y1 - hgt * 0.13
    for yy in range(int(y0 - hgt * 0.04), int(y1 + hgt * 0.07)):
        xs = []
        for (ax, ay), (bx, by) in edges:
            if (ay <= yy < by) or (by <= yy < ay):
                t = (yy - ay) / (by - ay)
                xs.append(ax + (bx - ax) * t)
        if len(xs) < 2:
            continue
        xa, xb = min(xs), max(xs)
        t = max(0.0, min(1.0, (yy - y0) / hgt))
        # paper colour: dark at the top, warm and bright near the fire
        shade = -62 + 96 * (t ** 1.5)
        base = [max(0, min(255, col[j] + shade)) for j in range(3)]
        # fire light
        dist = abs(yy - fy) / (hgt * 0.42)
        glowk = max(0.0, 1.0 - dist * dist)
        r = 255 * glowk + base[0] * (1 - glowk)
        g = 226 * glowk + base[1] * (1 - glowk)
        b = 168 * glowk + base[2] * (1 - glowk)
        d.line([(xa, yy), (xb, yy)], fill=(int(min(255, r)), int(min(255, g)), int(min(255, b))))
    # rim, ribs, ember
    d.line(pts + [pts[0]], fill=(255, 246, 226), width=max(1, int(SS * 1.1)))
    for i in range(-2, 3):
        t = i / 3
        d.line([(cx + t * tw * 0.82, y0 + hgt * 0.13), (cx + t * bw * 0.82, y1 - hgt * 0.03)],
               fill=(40, 26, 14), width=max(1, int(SS * 0.7)))
    d.ellipse([cx - hgt * 0.045, fy - hgt * 0.05, cx + hgt * 0.045, fy + hgt * 0.05],
              fill=(255, 251, 232))
    # halo
    for k in range(16, 0, -1):
        rr = hgt * 1.35 * (k / 16)
        a = int(26 * (1 - k / 16) + 3)
        gd.ellipse([cx - rr, cy - rr * 0.95, cx + rr, cy + rr * 0.95],
                   fill=(int(gcol[0] * a / 255), int(gcol[1] * a / 255), int(gcol[2] * a / 255)))
    # reflection streak
    for k in range(7):
        yy = y1 + hgt * (0.10 + k * 0.055)
        if yy > h:
            break
        a = int(58 * (1 - k / 7))
        rw = wid * (0.85 - k * 0.09)
        gd.ellipse([cx - rw, yy, cx + rw, yy + hgt * 0.05],
                   fill=(int(col[0] * a / 255), int(col[1] * a / 255), int(col[2] * a / 255)))


for (fx, fy, fh, col, gl) in CANDS:
    lantern(w * fx, h * fy, h * fh, rgb(col), rgb(gl))

img = ImageChops.add(img, glow.filter(ImageFilter.GaussianBlur(10 * SS)))
d = ImageDraw.Draw(img)

# ---------------- text scrim + type ----------------
scrim = Image.new('L', (w, h), 0)
sd = ImageDraw.Draw(scrim)
for y in range(h):
    t = y / h
    sd.line([(0, y), (w, y)], fill=int(150 * max(0.0, (t - 0.66)) / 0.34))
img = Image.composite(Image.new('RGB', (w, h), (3, 6, 13)), img, scrim)

left = Image.new('L', (w, h), 0)
ld = ImageDraw.Draw(left)
for x in range(int(w * 0.64)):
    t = x / (w * 0.64)
    ld.line([(x, 0), (x, h)], fill=int(232 * (1 - t) ** 0.85))
img = Image.composite(Image.new('RGB', (w, h), (2, 4, 10)), img, left)

d = ImageDraw.Draw(img)


def spaced(x, y, s, f, fill, sp=0):
    cx = x
    for ch in s:
        d.text((cx, y), ch, font=f, fill=fill)
        cx += d.textlength(ch, font=f) + sp


spaced(78 * SS, 92 * SS, '2026 · 겨울밤 · 3D 인터랙티브', font('SemiBold', 21 * SS), (208, 162, 104), 5 * SS)
d.text((74 * SS, 128 * SS), '밤하늘', font=font('ExtraBold', 92 * SS), fill=(252, 248, 239))
d.text((74 * SS, 226 * SS), '소원 등불', font=font('ExtraBold', 92 * SS), fill=(252, 248, 239))
d.text((78 * SS, 346 * SS), '호수 위 밤하늘에 소원을 적어', font=font('Medium', 30 * SS), fill=(190, 200, 218))
d.text((78 * SS, 392 * SS), '등불로 띄우는 3D 웹서비스', font=font('Medium', 30 * SS), fill=(190, 200, 218))
d.rounded_rectangle([78 * SS, 462 * SS, 402 * SS, 522 * SS], radius=30 * SS, fill=(255, 201, 120))
d.text((108 * SS, 474 * SS), '설치 없이, 폰에서 바로', font=font('Bold', 23 * SS), fill=(43, 26, 6))

d.text((78 * SS, (h - 58 * SS)), 'wish-lantern · 첫선 AI 등단전 출품작 · 기획·UX 김선미 / 구현 Claude 협업',
       font=font('Medium', 18 * SS), fill=(96, 108, 128))

img = img.resize((W, H), Image.LANCZOS)
img.save(os.path.join(HERE, 'og.jpg'), quality=93, optimize=True, progressive=True)
img.save(os.path.join(HERE, 'og.png'))
print('saved', img.size)
