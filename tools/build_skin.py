#!/usr/bin/env python3
"""Pravi ugrađeni skin "Veggix Garden" (src/skins/Veggix.wsz).

Skin je originalan; služi i kao rezerva za delove koje drugi skinovi nemaju.
Pokretanje: python3 tools/build_skin.py   (potreban je python3-pil)
"""
import io
import pathlib
import zipfile
from PIL import Image, ImageDraw

BODY, LIGHT, DARK, EDGE = (62, 43, 70), (122, 94, 134), (30, 18, 36), (14, 8, 18)
LCD, LEAF, DIM, CARROT, CREAM = (10, 18, 10), (155, 229, 100), (44, 72, 36), (255, 155, 61), (240, 228, 210)

FONT_ROWS = ['abcdefghijklmnopqrstuvwxyz"@   ', "0123456789….:()-'!_+\\/[]^&%,=$#", 'åöä?*']
GLYPHS = dict(zip(
    'abcdefghijklmnopqrstuvwxyz"@' "0123456789….:()-'!_+\\/[]^&%,=$#" 'åöä?*',
    ('69f99 e9e9e 78887 e999e f8e8f f8e88 78b97 99f99 e444e 11196 9aca9 8888f 9ff99 9db99 69996 e9e88 699b7 e9ea9 '
     '7861e e4444 99996 999a4 99ff9 99699 99716 f168f aa000 69b87 '
     '6bd96 4c44e e168f e161e 99f11 f8e1e 68e96 f1244 69696 69716 0000a 00004 04040 24442 42224 00e00 44000 44404 '
     '0000f 04e40 88421 11248 64446 62226 4a000 64aa5 91249 00048 0e0e0 7c63e 5f5f5 '
     '69f99 96996 96f99 e1604 a4a00').split()))
SEGMENTS = ['1111110', '0110000', '1101101', '1111001', '0110011', '1011011', '1011111', '1110000', '1111111', '1111011']


def sheet(width, height, color=BODY):
    image = Image.new('RGB', (width, height), color)
    return image, ImageDraw.Draw(image)


def box(d, x, y, w, h, fill, down=False):
    a, b = (EDGE, LIGHT) if down else (LIGHT, EDGE)
    d.rectangle((x, y, x + w - 1, y + h - 1), fill=fill)
    d.line((x, y + h - 1, x, y, x + w - 1, y), fill=a)
    d.line((x + 1, y + h - 1, x + w - 1, y + h - 1, x + w - 1, y + 1), fill=b)


def write(d, x, y, text, color):
    for letter in text.lower():
        for row, bits in enumerate(GLYPHS.get(letter, '00000')):
            for column in range(4):
                if int(bits, 16) & (8 >> column):
                    d.point((x + column, y + row), fill=color)
        x += 5


def body(d, x, y, w, h):
    for row in range(h):
        k = 1.12 - 0.3 * row / h
        d.line((x, y + row, x + w - 1, y + row), fill=tuple(min(255, int(c * k)) for c in BODY))
    d.rectangle((x, y, x + w - 1, y + h - 1), outline=EDGE)
    d.line((x + 1, y + h - 2, x + 1, y + 1, x + w - 2, y + 1), fill=LIGHT)


def leaf(d, x, y, color):
    d.polygon([(x, y + 4), (x + 2, y + 1), (x + 7, y), (x + 6, y + 4), (x + 3, y + 6)], fill=color)
    d.line((x, y + 5, x + 6, y + 1), fill=DARK)


def titlebar(d, x, y, w, title, on, h=14):
    d.rectangle((x, y, x + w - 1, y + h - 1), fill=DARK)
    d.rectangle((x, y, x + w - 1, y + h - 1), outline=EDGE)
    for row in (4, 6, 8):
        d.line((x + 18, y + row, x + w - 36, y + row), fill=LEAF if on else DIM)
    if title:
        width = len(title) * 5 + 26
        left = x + (w - width) // 2
        d.rectangle((left, y + 1, left + width, y + h - 2), fill=DARK)
        leaf(d, left + 4, y + 4, LEAF if on else DIM)
        write(d, left + 17, y + 5, title, CREAM if on else LIGHT)


def small(d, x, y, kind, down=False):
    box(d, x, y, 9, 9, BODY, down)
    color = CARROT if down else CREAM
    if kind == 'menu':
        for row in (2, 4, 6):
            d.line((x + 2, y + row, x + 6, y + row), fill=color)
    elif kind == 'min':
        d.line((x + 2, y + 6, x + 6, y + 6), fill=color)
    elif kind == 'shade':
        d.rectangle((x + 2, y + 2, x + 6, y + 3), fill=color)
    elif kind == 'open':
        d.rectangle((x + 2, y + 2, x + 6, y + 6), outline=color)
    else:
        d.line((x + 2, y + 2, x + 6, y + 6), fill=color)
        d.line((x + 6, y + 2, x + 2, y + 6), fill=color)


def icon(d, kind, x, y, color):
    if kind in ('prev', 'next'):
        s = -1 if kind == 'prev' else 1
        d.polygon([(x - 3 * s, y - 3), (x - 3 * s, y + 3), (x + 1 * s, y)], fill=color)
        d.line((x + 3 * s, y - 3, x + 3 * s, y + 3), fill=color)
    elif kind == 'play':
        d.polygon([(x - 2, y - 4), (x - 2, y + 4), (x + 3, y)], fill=color)
    elif kind == 'pause':
        d.rectangle((x - 3, y - 3, x - 2, y + 3), fill=color)
        d.rectangle((x + 1, y - 3, x + 2, y + 3), fill=color)
    elif kind == 'stop':
        d.rectangle((x - 3, y - 3, x + 3, y + 3), fill=color)
    else:
        d.polygon([(x - 4, y), (x + 4, y), (x, y - 4)], fill=color)
        d.line((x - 4, y + 3, x + 4, y + 3), fill=color)


KINDS = ['prev', 'play', 'pause', 'stop', 'next', 'eject']


def mini_icons(d, x, y, step=10, color=CREAM):
    for i, kind in enumerate(KINDS):
        cx, cy = x + i * step + 4, y + 4
        if kind == 'stop':
            d.rectangle((cx - 2, cy - 2, cx + 1, cy + 1), fill=color)
        elif kind == 'pause':
            d.line((cx - 2, cy - 2, cx - 2, cy + 2), fill=color)
            d.line((cx + 1, cy - 2, cx + 1, cy + 2), fill=color)
        elif kind == 'eject':
            d.polygon([(cx - 2, cy), (cx + 2, cy), (cx, cy - 2)], fill=color)
            d.line((cx - 2, cy + 2, cx + 2, cy + 2), fill=color)
        else:
            s = -1 if kind == 'prev' else 1
            d.polygon([(cx - 1 * s, cy - 2), (cx - 1 * s, cy + 2), (cx + 1 * s, cy)], fill=color)
            if kind != 'play':
                d.line((cx + 2 * s, cy - 2, cx + 2 * s, cy + 2), fill=color)


def build():
    out = {}

    image, d = sheet(275, 116)
    body(d, 0, 0, 275, 116)
    box(d, 10, 22, 93, 42, LCD, True)
    for y in (31, 36):
        d.rectangle((71, y, 72, y + 1), fill=LEAF)
    box(d, 107, 24, 161, 12, LCD, True)
    box(d, 108, 40, 21, 12, LCD, True)
    write(d, 131, 44, 'kbps', CREAM)
    box(d, 153, 40, 16, 12, LCD, True)
    write(d, 171, 44, 'khz', CREAM)
    leaf(d, 252, 92, LEAF)
    leaf(d, 260, 97, CARROT)
    out['main.bmp'] = image

    image, d = sheet(344, 87, DARK)
    titlebar(d, 27, 0, 275, 'veggixamp', True)
    titlebar(d, 27, 15, 275, 'veggixamp', False)
    for y, on in ((29, True), (42, False)):
        titlebar(d, 27, y, 275, '', on, 14)
        d.rectangle((27 + 122, y + 1, 27 + 226, y + 12), fill=DARK)
        box(d, 27 + 124, y + 2, 36, 10, LCD, True)
        mini_icons(d, 27 + 168, y + 3)
        write(d, 27 + 50, y + 5, 'veggixamp', CREAM if on else LIGHT)
    for x, y, kind, down in ((0, 0, 'menu', 0), (0, 9, 'menu', 1), (9, 0, 'min', 0), (9, 9, 'min', 1), (18, 0, 'x', 0),
                             (18, 9, 'x', 1), (0, 18, 'shade', 0), (9, 18, 'shade', 1), (0, 27, 'open', 0), (9, 27, 'open', 1)):
        small(d, x, y, kind, bool(down))
    out['titlebar.bmp'] = image

    image, d = sheet(136, 36)
    for i, kind in enumerate(KINDS):
        x, w, h = i * 23 if i < 5 else 114, 23 if i < 4 else 22, 18 if i < 5 else 16
        for down in (0, 1):
            y = down * h
            box(d, x, y, w, h, DARK if down else BODY, bool(down))
            icon(d, kind, x + w // 2 + down, y + h // 2 + down, CARROT if down else CREAM)
    out['cbuttons.bmp'] = image

    image, d = sheet(92, 85)
    for row, (on, down) in enumerate(((0, 0), (0, 1), (1, 0), (1, 1))):
        for x, w, label in ((0, 28, 'rep'), (28, 47, 'shuffle')):
            box(d, x, row * 15, w, 15, DARK if down else BODY, bool(down))
            write(d, x + (w - len(label) * 5) // 2 + 1, row * 15 + 5, label, LEAF if on else LIGHT)
    for x, y, on, down in ((0, 61, 0, 0), (0, 73, 1, 0), (46, 61, 0, 1), (46, 73, 1, 1)):
        for k, label in enumerate(('eq', 'pl')):
            box(d, x + k * 23, y, 23, 12, DARK if down else BODY, bool(down))
            write(d, x + k * 23 + 7, y + 3, label, LEAF if on else LIGHT)
    out['shufrep.bmp'] = image

    def slider_sheet(width, x, w, center):
        image, d = sheet(width, 433)
        for i in range(28):
            y = i * 15
            box(d, x, y + 4, w, 6, LCD, True)
            color = tuple(int(LEAF[c] + (CARROT[c] - LEAF[c]) * i / 27) for c in range(3))
            if center:
                half = int((w / 2 - 2) * i / 27)
                d.rectangle((x + w // 2 - half, y + 6, x + w // 2 + half, y + 7), fill=color)
            elif i:
                d.rectangle((x + 2, y + 6, x + 2 + int((w - 5) * i / 27), y + 7), fill=color)
        for tx, down in ((15, False), (0, True)):
            box(d, tx, 422, 14, 11, CARROT if down else LIGHT, False)
            d.line((tx + 6, 424, tx + 6, 430), fill=EDGE)
            d.line((tx + 7, 424, tx + 7, 430), fill=CREAM)
        return image
    out['volume.bmp'] = slider_sheet(68, 0, 68, False)
    out['balance.bmp'] = slider_sheet(47, 9, 38, True)

    image, d = sheet(307, 10)
    box(d, 0, 1, 248, 8, LCD, True)
    for x, down in ((248, False), (278, True)):
        box(d, x, 0, 29, 10, CARROT if down else LIGHT)
        for k in (12, 14, 16):
            d.line((x + k, 2, x + k, 7), fill=EDGE)
    out['posbar.bmp'] = image

    image, d = sheet(56, 24)
    for y, color in ((0, LEAF), (12, LIGHT)):
        write(d, 0, y + 3, 'stereo', color)
        write(d, 32, y + 3, 'mono', color)
    out['monoster.bmp'] = image

    image, d = sheet(42, 9, LCD)
    icon(d, 'play', 3, 4, LEAF)
    icon(d, 'pause', 13, 4, CARROT)
    d.rectangle((20, 2, 24, 6), fill=DIM)
    out['playpaus.bmp'] = image

    image, d = sheet(99, 13, LCD)
    for n, bits in enumerate(SEGMENTS):
        x = n * 9
        lines = ((x + 1, 0, x + 6, 1), (x + 6, 1, x + 7, 5), (x + 6, 7, x + 7, 11), (x + 1, 11, x + 6, 12),
                 (x, 7, x + 1, 11), (x, 1, x + 1, 5), (x + 1, 5, x + 6, 6))
        for bit, line in sorted(zip(bits, lines)):
            d.rectangle(line, fill=LEAF if bit == '1' else (18, 30, 16))
    # Znak minus je deo cifre 2, na poznatom mestu (20, 6).
    out['numbers.bmp'] = image

    image, d = sheet(155, 18, LCD)
    for row, letters in enumerate(FONT_ROWS):
        write(d, 0, row * 6, letters, LEAF)
    out['text.bmp'] = image

    image, d = sheet(275, 315)
    body(d, 0, 0, 275, 116)
    box(d, 85, 16, 115, 21, LCD, True)
    write(d, 41, 38, '+12db', CREAM)
    write(d, 46, 66, '0db', CREAM)
    write(d, 41, 95, '-12db', CREAM)
    write(d, 14, 105, 'preamp', CREAM)
    for i, label in enumerate(('60', '170', '310', '600', '1k', '3k', '6k', '12k', '14k', '16k')):
        write(d, 78 + i * 18 + 7 - len(label) * 5 // 2, 105, label, CREAM)
    for x, y, down in ((0, 116, False), (0, 125, True)):
        small(d, x, y, 'x', down)
    for x, on, down in ((10, 0, 0), (69, 1, 0), (128, 0, 1), (187, 1, 1)):
        for k, w, label in ((0, 26, 'on'), (26, 32, 'auto')):
            box(d, x + k, 119, w, 12, DARK if down else BODY, bool(down))
            write(d, x + k + (w - len(label) * 5) // 2 + 1, 122, label, LEAF if on else LIGHT)
    for y, on in ((134, True), (149, False)):
        titlebar(d, 0, y, 275, 'equalizer', on)
        small(d, 254, y + 3, 'shade')
        small(d, 264, y + 3, 'x')
    for i in range(28):
        x, y = 13 + i % 14 * 15, 164 + i // 14 * 65
        d.rectangle((x, y, x + 13, y + 62), fill=BODY)
        box(d, x + 4, y, 6, 63, LCD, True)
        color = tuple(int(LEAF[c] + (CARROT[c] - LEAF[c]) * i / 27) for c in range(3))
        middle, end = y + 31, y + 57 - int(52 * i / 27)
        d.rectangle((x + 6, min(middle, end), x + 7, max(middle, end)), fill=color)
    for y, down in ((164, False), (176, True)):
        box(d, 0, y, 11, 11, CARROT if down else LIGHT)
        d.line((2, y + 5, 8, y + 5), fill=EDGE)
        box(d, 224, y, 44, 12, DARK if down else BODY, down)
        write(d, 230, y + 3, 'presets', CARROT if down else CREAM)
    d.rectangle((0, 294, 112, 312), fill=LCD)
    d.line((0, 303, 112, 303), fill=DIM)
    for row in range(19):
        d.point((115, 294 + row), fill=tuple(int(CARROT[c] + (LEAF[c] - CARROT[c]) * row / 18) for c in range(3)))
    out['eqmain.bmp'] = image

    image, d = sheet(280, 186)
    for y, on in ((0, True), (21, False)):
        color = LEAF if on else DIM
        for x, w in ((0, 25), (26, 100), (127, 25), (153, 25)):
            d.rectangle((x, y, x + w - 1, y + 19), fill=DARK)
            d.line((x, y, x + w - 1, y), fill=EDGE)
            d.line((x, y + 19, x + w - 1, y + 19), fill=EDGE)
            if x != 26:
                for row in (4, 6, 8):
                    d.line((x + (8 if x == 0 else 0), y + row, x + (w - 1 if x != 153 else 0), y + row), fill=color)
        leaf(d, 40, y + 4, color)
        write(d, 58, y + 5, 'playlist', CREAM if on else LIGHT)
        small(d, 157, y + 3, 'shade')
        small(d, 167, y + 3, 'x')
    for x, w in ((0, 12), (31, 20)):
        d.rectangle((x, 42, x + w - 1, 70), fill=BODY)
        d.line((x, 42, x, 70), fill=LIGHT if x == 0 else EDGE)
        d.line((x + w - 1, 42, x + w - 1, 70), fill=EDGE)
    d.rectangle((35, 42, 44, 70), fill=LCD)
    small(d, 52, 42, 'x', True)
    small(d, 62, 42, 'shade', True)
    for x, down in ((52, False), (61, True)):
        box(d, x, 53, 8, 18, CARROT if down else LIGHT)
        d.line((x + 2, 61, x + 5, 61), fill=EDGE)
    d.rectangle((0, 72, 275, 109), fill=BODY)
    d.line((0, 72, 124, 72), fill=EDGE)
    d.line((126, 72, 275, 72), fill=EDGE)
    d.line((0, 109, 275, 109), fill=EDGE)
    for x, label in ((14, 'add'), (43, 'rem'), (72, 'sel'), (101, 'misc'), (126 + 106, 'list')):
        box(d, x, 80, 22, 18, BODY)
        write(d, x + 11 - len(label) * 5 // 2 + 1, 86, label, CREAM)
    box(d, 126 + 5, 79, 96, 11, LCD, True)
    box(d, 126 + 64, 92, 37, 11, LCD, True)
    mini_icons(d, 126 + 3, 94)
    for k in range(4, 14, 3):
        d.line((275 - k, 107, 274, 108 - k), fill=LIGHT)
    d.rectangle((179, 0, 203, 37), fill=BODY)
    out['pledit.bmp'] = image

    bars = [tuple(int(CARROT[c] + (LEAF[c] - CARROT[c]) * min(1, i / 11)) for c in range(3)) for i in range(16)]
    colors = [LCD, (22, 34, 20), *bars, LEAF, LEAF, (190, 210, 90), (225, 180, 75), CARROT, CREAM]
    texts = {
        'viscolor.txt': ''.join(f'{r},{g},{b},\r\n' for r, g, b in colors),
        'pledit.txt': '[Text]\r\nNormal=#9BE564\r\nCurrent=#F0E4D2\r\nNormalBG=#0A120A\r\nSelectedBG=#5A3A66\r\nFont=Arial\r\n',
        'readme.txt': 'Veggix Garden\r\nOriginal skin for Veggixamp. MIT License.\r\n',
    }

    target = pathlib.Path(__file__).resolve().parent.parent / 'src' / 'skins' / 'Veggix.wsz'
    target.parent.mkdir(exist_ok=True)
    with zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED) as archive:
        for name, picture in out.items():
            buffer = io.BytesIO()
            picture.save(buffer, 'BMP')
            archive.writestr(zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0)), buffer.getvalue(), zipfile.ZIP_DEFLATED)
        for name, text in texts.items():
            archive.writestr(zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0)), text)
    print(target, target.stat().st_size)


build()
