#!/usr/bin/env python3
"""Business card PNGs, 3.5 x 2 in at 300 dpi (1050 x 600), plus 0.125 in bleed versions (1125 x 675).

Run: python3 make_card.py [outdir]
Writes card-front.png, card-back.png, card-front-bleed.png, card-back-bleed.png.
The photo is avatar.png in this folder (the same picture as the site's sidebar).
Fonts are Source Serif 4 and Source Sans 3 (SIL Open Font License), the same ones elishajkmiller.com uses.
"""
import os, sys
import qrcode
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1] if len(sys.argv) > 1 else HERE
BG = (17, 17, 16); RED = (229, 62, 62); SOFT = (252, 129, 129); WHITE = (255, 255, 255); MUTED = (201, 198, 194)
F = lambda n, s: ImageFont.truetype(os.path.join(HERE, n), s)
SERIF = 'SourceSerif4-Semibold.otf'; SANS = 'SourceSans3-Regular.otf'; SEMI = 'SourceSans3-Semibold.otf'
W, H, BLEED = 1050, 600, 37
SAFE = 78   # keep text 0.26 in inside the trim edge


def canvas(bleed):
    b = BLEED if bleed else 0
    im = Image.new('RGB', (W + 75, H + 75) if bleed else (W, H), BG)
    return im, ImageDraw.Draw(im), b


def front(bleed):
    im, d, b = canvas(bleed)
    x = SAFE + b
    d.rectangle([x, 150 + b, x + 90, 158 + b], fill=RED)
    d.text((x, 206 + b), 'Elisha JK Miller', font=F(SERIF, 76), fill=WHITE)
    d.text((x, 344 + b), 'Technologist', font=F(SEMI, 46), fill=SOFT)
    d.text((x, 404 + b), 'Systems Builder', font=F(SEMI, 46), fill=SOFT)
    d.text((x, 490 + b), 'Joplin, MO', font=F(SANS, 31), fill=MUTED)
    d.rectangle([0, H + b - 14, im.width, im.height], fill=RED)
    # photo: circle with a red ring, inside the safe area on the right
    dia, ring = 236, 8
    cx = W + b - SAFE - dia // 2
    cy = 300 + b
    ph = Image.open(os.path.join(HERE, 'avatar.png')).convert('RGB').resize((dia, dia), Image.LANCZOS)
    mask = Image.new('L', (dia * 4, dia * 4), 0)
    ImageDraw.Draw(mask).ellipse([0, 0, dia * 4 - 1, dia * 4 - 1], fill=255)
    mask = mask.resize((dia, dia), Image.LANCZOS)
    big = Image.new('L', ((dia + 2 * ring) * 4,) * 2, 0)
    ImageDraw.Draw(big).ellipse([0, 0, big.width - 1, big.height - 1], fill=255)
    big = big.resize((dia + 2 * ring, dia + 2 * ring), Image.LANCZOS)
    im.paste(Image.new('RGB', big.size, RED), (cx - dia // 2 - ring, cy - dia // 2 - ring), big)
    im.paste(ph, (cx - dia // 2, cy - dia // 2), mask)
    return im


def back(bleed):
    im, d, b = canvas(bleed)
    x = SAFE + b
    rows = [('email', 'elishajkmiller@proton.me'), ('web', 'elishajkmiller.com'),
            ('code', 'github.com/elishajkmiller'), ('text', '417-317-3051')]
    y = 100 + b
    for label, val in rows:
        d.text((x, y), label.upper(), font=F(SEMI, 21), fill=RED)
        d.text((x, y + 28), val, font=F(SANS, 35), fill=WHITE)
        y += 98
    # version 3 keeps the code 31 modules wide, which the website's hover effect on the card relies on
    qr = qrcode.QRCode(version=3, error_correction=qrcode.constants.ERROR_CORRECT_M, border=1, box_size=1)
    qr.add_data('https://elishajkmiller.com'); qr.make(fit=True)
    m = qr.get_matrix(); n = len(m); box = 300 // n
    side = box * n
    q = Image.new('RGB', (side, side), WHITE); qd = ImageDraw.Draw(q)
    for r, row in enumerate(m):
        for c, v in enumerate(row):
            if v:
                qd.rectangle([c * box, r * box, (c + 1) * box - 1, (r + 1) * box - 1], fill=(17, 17, 16))
    qx = W + b - SAFE - side
    im.paste(q, (qx, 110 + b))
    cap = 'Scan to save my contact'
    f = F(SANS, 22)
    tw = d.textlength(cap, font=f)
    d.text((qx + side / 2 - tw / 2, 110 + b + side + 14), cap, font=f, fill=MUTED)
    return im


for name, fn in (('card-front', front), ('card-back', back)):
    for bleed in (False, True):
        im = fn(bleed)
        im.save(os.path.join(OUT, name + ('-bleed' if bleed else '') + '.png'), dpi=(300, 300), optimize=True)
        print(name, bleed, im.size)
