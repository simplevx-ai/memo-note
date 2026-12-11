"""영상·책 요약 노트 아이콘 — 청록 그라데이션 + 흰 노트(줄 3개) + 주황 재생 단추. 사용: python make_icon.py"""
import os
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
C1, C2 = (17, 94, 89), (20, 184, 166)
LINE = (148, 163, 184)
RED = (249, 115, 22)


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def draw(S, maskable):
    g = Image.new('RGB', (64, 64))
    px = g.load()
    for y in range(64):
        for x in range(64):
            px[x, y] = lerp(C1, C2, (x + y) / 126)
    big = S * 4  # 크게 그려 줄이면 가장자리가 매끈하다
    im = g.resize((big, big), Image.BICUBIC).convert('RGBA')
    d = ImageDraw.Draw(im)
    k = 0.72 if maskable else 1.0
    u = big * k / 100
    o = (big - big * k) / 2
    X = lambda v: o + v * u
    # 노트 종이
    d.rounded_rectangle([X(22), X(16), X(78), X(84)], radius=8 * u, fill=(255, 255, 255))
    # 왼쪽 묶음 표시
    for yy in (26, 40, 54, 68):
        d.ellipse([X(18), X(yy), X(26), X(yy + 6)], fill=(226, 232, 240))
    # 글 줄 3개
    for yy in (58, 66, 74):
        d.rounded_rectangle([X(32), X(yy), X(70 if yy != 74 else 56), X(yy + 3.5)], radius=2 * u, fill=LINE)
    # 위쪽 재생 단추(영상)
    d.rounded_rectangle([X(32), X(24), X(68), X(50)], radius=7 * u, fill=RED)
    d.polygon([(X(45), X(30)), (X(45), X(44)), (X(57), X(37))], fill=(255, 255, 255))
    return im.resize((S, S), Image.LANCZOS)


for name, S, m in [('icon-192.png', 192, False), ('icon-512.png', 512, False), ('icon-maskable-512.png', 512, True)]:
    draw(S, m).save(os.path.join(HERE, name))
print('ok')
