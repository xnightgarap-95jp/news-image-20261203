# news-image-20261203: Thursday 3 December 2026 world news in one image.
# Node-free, Python 3.13 stdlib only. Draws a newspaper front page (1024x1024)
# with 39 dated stories and writes it to /output/entry.png (or
# $MAKEFUN_OUTPUT_DIR/entry.png). Pure function of the data below: no clock,
# no randomness, no network, so repeated runs write identical bytes.
import os
import struct
import sys
import zlib

W, H = 1024, 1024
PAPER = (246, 241, 227)
INK = (20, 20, 20)
GREY = (110, 104, 90)
RED = (179, 38, 30)
NAVY = (31, 58, 95)
WHITE = (255, 255, 255)

REGION_COLORS = {
    "EUROPE": (31, 78, 121), "N. AMERICA": (122, 31, 31),
    "MIDDLE EAST": (138, 90, 0), "S. ASIA": (46, 107, 52),
    "EAST ASIA": (138, 31, 92), "LATIN AM.": (74, 107, 0),
    "AFRICA": (179, 84, 30), "SE ASIA": (14, 107, 107),
}

# ---- 5x7 bitmap font: each glyph is 35 chars, 7 rows of 5 bits, '#' on. ----
FONT = {
    "A": "01110100011000111111100011000110001",
    "B": "11110100011000111110100011000111110",
    "C": "01110100011000010000100001000101110",
    "D": "11110100011000110001100011000111110",
    "E": "11111100001000011110100001000011111",
    "F": "11111100001000011110100001000010000",
    "G": "01110100011000010111100011000101111",
    "H": "10001100011000111111100011000110001",
    "I": "01110001000010000100001000010001110",
    "J": "00111000100001000010000101001001100",
    "K": "10001100101010011000101001001010001",
    "L": "10000100001000010000100001000011111",
    "M": "10001110111010110101100011000110001",
    "N": "10001110011010110011100011000110001",
    "O": "01110100011000110001100011000101110",
    "P": "11110100011000111110100001000010000",
    "Q": "01110100011000110001101011001001101",
    "R": "11110100011000111110101001001010001",
    "S": "01111100001000001110000010000111110",
    "T": "11111001000010000100001000010000100",
    "U": "10001100011000110001100011000101110",
    "V": "10001100011000110001100010101000100",
    "W": "10001100011000110101101011101110001",
    "X": "10001100010101000100010101000110001",
    "Y": "10001100010101000100001000010000100",
    "Z": "11111000010001000100010001000011111",
    "0": "01110100011001110101110011000101110",
    "1": "00100011000010000100001000010001110",
    "2": "01110100010000100110010001000011111",
    "3": "11110000010000101110000010000111110",
    "4": "00010001100101010010111110001000010",
    "5": "11111100001111000001000011000101110",
    "6": "01110100001000011110100011000101110",
    "7": "11111000010001000100010000100001000",
    "8": "01110100011000101110100011000101110",
    "9": "01110100011000101111000010000101110",
    " ": "00000000000000000000000000000000000",
    ".": "00000000000000000000000000110001100",
    ",": "000000000000000000000011000010001000",
    ":": "00000011000110000000011000110000000",
    ";": "00000011000110000000011000010001000",
    "'": "00100001000100000000000000000000000",
    "-": "00000000000000001110000000000000000",
    "/": "00001000100001000100010001000100000",
    "(": "00010001000100001000010000100000100",
    ")": "01000001000001000010000100010001000",
    "&": "01100100101010001000101011001001101",
    "%": "11001110100001000100010000101110011",
    "+": "00000001000010011111001000010000000",
    "!": "00100001000010000100001000000000100",
    "?": "01110100010000100110001000000000100",
    "=": "00000000001111100000111110000000000",
    '"': "01010010100000000000000000000000000",
}


class Frame:
    """RGB framebuffer with a clip rectangle; every draw is clipped to it,
    so no scene can ever paint over a neighbouring panel."""

    def __init__(self, w, h, bg):
        self.w, self.h = w, h
        self.px = bytearray(bytes(bg) * (w * h))
        self.clip = (0, 0, w, h)

    def set_clip(self, x0, y0, x1, y1):
        self.clip = (max(0, x0), max(0, y0), min(self.w, x1), min(self.h, y1))

    def reset_clip(self):
        self.clip = (0, 0, self.w, self.h)

    def put(self, x, y, c):
        cx0, cy0, cx1, cy1 = self.clip
        if cx0 <= x < cx1 and cy0 <= y < cy1:
            i = (y * self.w + x) * 3
            self.px[i], self.px[i + 1], self.px[i + 2] = c

    def rect(self, x, y, w, h, c):
        cx0, cy0, cx1, cy1 = self.clip
        x0, y0 = max(x, cx0), max(y, cy0)
        x1, y1 = min(x + w, cx1), min(y + h, cy1)
        if x1 <= x0 or y1 <= y0:
            return
        row = bytes(c) * (x1 - x0)
        for yy in range(y0, y1):
            i = (yy * self.w + x0) * 3
            self.px[i:i + len(row)] = row

    def border(self, x, y, w, h, c, t=2):
        self.rect(x, y, w, t, c)
        self.rect(x, y + h - t, w, t, c)
        self.rect(x, y, t, h, c)
        self.rect(x + w - t, y, t, h, c)

    def circle(self, cx, cy, r, c):
        for yy in range(cy - r, cy + r + 1):
            dx = int((r * r - (yy - cy) * (yy - cy)) ** 0.5) if abs(yy - cy) <= r else -1
            if dx >= 0:
                self.rect(cx - dx, yy, 2 * dx + 1, 1, c)

    def line(self, x0, y0, x1, y1, c):
        dx, dy = abs(x1 - x0), abs(y1 - y0)
        sx, sy = (1 if x0 < x1 else -1), (1 if y0 < y1 else -1)
        err, x, y = dx - dy, x0, y0
        while True:
            self.put(x, y, c)
            if x == x1 and y == y1:
                return
            e2 = 2 * err
            if e2 > -dy:
                err -= dy
                x += sx
            if e2 < dx:
                err += dx
                y += sy

    def poly(self, pts, c):
        """Filled polygon via scanlines; points are clipped by put()."""
        if len(pts) < 3:
            return
        ys = [p[1] for p in pts]
        for y in range(min(ys), max(ys) + 1):
            xs = []
            for i in range(len(pts)):
                (x0, y0), (x1, y1) = pts[i], pts[(i + 1) % len(pts)]
                if (y0 <= y < y1) or (y1 <= y < y0):
                    xs.append(x0 + (y - y0) * (x1 - x0) / (y1 - y0))
            xs.sort()
            for i in range(0, len(xs) - 1, 2):
                self.rect(int(xs[i]), y, max(1, int(xs[i + 1]) - int(xs[i])), 1, c)

    def glyph(self, ch, x, y, s, c, bold=False):
        g = FONT.get(ch.upper(), FONT["?"])
        for r in range(7):
            for col in range(5):
                if g[r * 5 + col] == "1":
                    self.rect(x + col * s, y + r * s, s, s, c)
                    if bold:
                        self.rect(x + col * s + 1, y + r * s, s, s, c)

    def text(self, s, x, y, s_, c, bold=False, track=0):
        cx = x
        for ch in s:
            self.glyph(ch, cx, y, s_, c, bold)
            cx += (6 if ch != " " else 6) * s_ + track
        return cx

    def text_w(self, s, s_, track=0):
        return len(s) * 6 * s_ + max(0, len(s) - 1) * track

    def wrap(self, s, maxw, s_):
        """Word-wrap to lines that fit maxw pixels; hard-splits long words."""
        lines, cur = [], ""
        for word in s.split(" "):
            cand = (cur + " " + word).strip()
            if self.text_w(cand, s_) <= maxw:
                cur = cand
            else:
                if cur:
                    lines.append(cur)
                while self.text_w(word, s_) > maxw:
                    n = maxw // (6 * s_)
                    lines.append(word[:n])
                    word = word[n:]
                cur = word
        if cur:
            lines.append(cur)
        return lines

    def block(self, lines, x, y, s_, c, bold=False, lh=None, max_lines=None):
        lh = lh if lh is not None else 9 * s_
        if max_lines is not None and len(lines) > max_lines:
            lines = lines[:max_lines]
            lines[-1] = lines[-1][:-3].rstrip() + "..." if len(lines[-1]) > 3 else "..."
        for i, ln in enumerate(lines):
            self.text(ln, x, y + i * lh, s_, c, bold)
        return y + len(lines) * lh


def png_bytes(fr):
    raw = bytearray()
    for y in range(fr.h):
        raw.append(0)
        raw += fr.px[y * fr.w * 3:(y + 1) * fr.w * 3]

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(
            ">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", fr.w, fr.h, 8, 2, 0, 0, 0)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr)
            + chunk(b"IDAT", zlib.compress(bytes(raw), 9))
            + chunk(b"IEND", b""))


# ---- pictograms: each draws inside (bx, by, bw, bh) only, clipped. ----
def icon(fr, kind, bx, by, bw, bh, c1, c2):
    cx, cy = bx + bw // 2, by + bh // 2
    if kind == "train":
        fr.rect(bx + 4, by + 8, bw - 8, bh - 22, c1)
        fr.rect(bx + 8, by + 12, 12, 10, WHITE)
        fr.rect(bx + bw - 20, by + 12, 12, 10, WHITE)
        fr.rect(bx + 8, by + 26, bw - 16, 4, c2)
        fr.circle(bx + 14, by + bh - 10, 5, INK)
        fr.circle(bx + bw - 14, by + bh - 10, 5, INK)
        fr.rect(bx, by + bh - 4, bw, 3, INK)
    elif kind == "dome":
        fr.circle(cx, by + 16, 14, c1)
        fr.rect(cx - 14, by + 16, 28, 6, c1)
        for i in range(5):
            fr.rect(bx + 6 + i * (bw - 12) // 5, by + 26, 5, bh - 34, c1)
        fr.rect(bx + 2, by + bh - 8, bw - 4, 6, c2)
    elif kind == "scales":
        fr.line(cx, by + 6, cx, by + bh - 8, c1)
        fr.line(bx + 6, by + 12, bx + bw - 6, by + 12, c1)
        fr.line(bx + 6, by + 12, bx + 12, by + 26, c1)
        fr.line(bx + bw - 6, by + 12, bx + bw - 12, by + 26, c1)
        fr.poly([(bx + 4, by + 26), (bx + 20, by + 26), (cx - 6, by + 34)], c2)
        fr.poly([(bx + bw - 20, by + 26), (bx + bw - 4, by + 26), (cx + 6, by + 34)], c2)
        fr.rect(cx - 8, by + bh - 8, 16, 5, c2)
    elif kind == "church":
        fr.rect(bx + 10, by + 16, bw - 20, bh - 20, c1)
        fr.poly([(bx + 6, by + 16), (cx, by + 2), (bx + bw - 6, by + 16)], c2)
        fr.rect(cx - 2, by + 22, 4, 10, WHITE)
        fr.rect(cx - 6, by + 26, 12, 4, WHITE)
        fr.rect(cx - 5, by + bh - 14, 10, 10, INK)
    elif kind == "rocket":
        fr.poly([(cx, by + 2), (cx + 7, by + 18), (cx - 7, by + 18)], c1)
        fr.rect(cx - 7, by + 18, 14, 14, c1)
        fr.poly([(cx - 7, by + 22), (cx - 13, by + 34), (cx - 7, by + 30)], c2)
        fr.poly([(cx + 7, by + 22), (cx + 13, by + 34), (cx + 7, by + 30)], c2)
        fr.circle(cx, by + 22, 3, WHITE)
        fr.poly([(cx - 4, by + 32), (cx + 4, by + 32), (cx, by + bh - 2)], (232, 120, 40))
    elif kind == "storm":
        fr.circle(bx + 14, by + 14, 9, c1)
        fr.circle(bx + 26, by + 10, 11, c1)
        fr.circle(bx + 38, by + 15, 8, c1)
        fr.rect(bx + 6, by + 16, 40, 8, c1)
        fr.line(bx + 14, by + 28, bx + 10, by + 38, c2)
        fr.line(bx + 26, by + 28, bx + 22, by + 38, c2)
        fr.poly([(bx + 34, by + 26), (bx + 28, by + 38), (bx + 38, by + 38)], (240, 200, 40))
    elif kind == "chess":
        for r in range(4):
            for col in range(4):
                if (r + col) % 2 == 0:
                    fr.rect(bx + 8 + col * 9, by + 4 + r * 9, 9, 9, c1)
        fr.circle(cx + 8, cy + 6, 6, c2)
        fr.rect(cx + 2, cy + 6, 12, 8, c2)
    elif kind == "leaf":
        fr.rect(cx - 2, by + 20, 4, bh - 22, c1)
        fr.poly([(cx, by + 4), (cx + 14, by + 14), (cx, by + 24)], (46, 140, 60))
        fr.poly([(cx, by + 8), (cx - 12, by + 18), (cx, by + 26)], c2)
        fr.circle(bx + bw - 8, by + 8, 3, RED)
    elif kind == "palette":
        fr.circle(cx, cy, 18, c1)
        fr.circle(cx - 8, cy - 6, 4, RED)
        fr.circle(cx + 6, cy - 8, 4, (240, 200, 40))
        fr.circle(cx + 8, cy + 4, 4, (40, 120, 200))
        fr.circle(cx - 6, cy + 6, 4, WHITE)
        fr.circle(cx, cy, 5, PAPER)
    elif kind == "chip":
        fr.rect(cx - 12, cy - 12, 24, 24, c1)
        fr.rect(cx - 6, cy - 6, 12, 12, WHITE)
        for i in range(3):
            fr.rect(cx - 16, cy - 8 + i * 8, 4, 3, c2)
            fr.rect(cx + 12, cy - 8 + i * 8, 4, 3, c2)
            fr.rect(cx - 8 + i * 8, cy - 16, 3, 4, c2)
            fr.rect(cx - 8 + i * 8, cy + 12, 3, 4, c2)
    elif kind == "ball":
        fr.circle(cx, cy, 16, c2)
        fr.line(cx - 12, cy - 10, cx - 4, cy + 12, WHITE)
        fr.line(cx + 12, cy - 10, cx + 4, cy + 12, WHITE)
    elif kind == "mitre":
        fr.poly([(cx - 12, by + bh - 8), (cx - 8, by + 6), (cx, by + 2), (cx + 8, by + 6), (cx + 12, by + bh - 8)], c1)
        fr.line(cx, by + 8, cx, by + bh - 12, c2)
        fr.rect(cx - 2, by + 16, 4, 8, WHITE)
        fr.rect(cx - 6, by + 20, 12, 3, WHITE)
    elif kind == "chart":
        fr.line(bx + 6, by + 6, bx + 6, by + bh - 8, INK)
        fr.line(bx + 6, by + bh - 8, bx + bw - 6, by + bh - 8, INK)
        for i, h in enumerate((10, 18, 14, 26)):
            fr.rect(bx + 10 + i * 10, by + bh - 10 - h, 7, h, c1 if i % 2 == 0 else c2)
        fr.poly([(bx + 10, by + 16), (bx + 22, by + 10), (bx + 34, by + 14), (bx + 46, by + 4)], RED)
    elif kind == "cross":
        fr.circle(cx, cy, 18, WHITE)
        fr.rect(cx - 4, cy - 12, 8, 24, RED)
        fr.rect(cx - 12, cy - 4, 24, 8, RED)
    elif kind == "flag":
        fr.line(bx + 10, by + 4, bx + 10, by + bh - 6, INK)
        fr.poly([(bx + 10, by + 6), (bx + bw - 8, by + 10), (bx + 10, by + 18)], c1)
        fr.rect(bx + 6, by + bh - 6, bw - 12, 4, c2)
    elif kind == "tank":
        fr.rect(bx + 6, by + 18, bw - 12, 12, c1)
        fr.rect(cx - 8, by + 8, 16, 10, c1)
        fr.line(cx + 8, by + 12, bx + bw - 2, by + 10, INK)
        for i in range(4):
            fr.circle(bx + 12 + i * 10, by + bh - 8, 4, INK)
    elif kind == "crown":
        fr.poly([(bx + 8, by + bh - 8), (bx + 8, by + 14), (cx - 8, by + 22), (cx, by + 6), (cx + 8, by + 22), (bx + bw - 8, by + 14), (bx + bw - 8, by + bh - 8)], c1)
        fr.circle(bx + 8, by + 12, 3, RED)
        fr.circle(cx, by + 4, 3, RED)
        fr.circle(bx + bw - 8, by + 12, 3, RED)
        fr.rect(bx + 8, by + bh - 8, bw - 16, 4, c2)
    elif kind == "quake":
        fr.poly([(bx + 4, by + bh - 10), (bx + 16, by + 20), (bx + 26, by + bh - 14), (bx + 38, by + 16), (bx + bw - 4, by + bh - 8)], c1)
        fr.rect(bx + 6, by + 6, 12, 14, c2)
        fr.rect(bx + 30, by + 8, 10, 12, c2)
        fr.line(bx + 4, by + bh - 6, bx + bw - 4, by + bh - 6, INK)
    elif kind == "satellite":
        fr.rect(cx - 6, cy - 6, 12, 12, c1)
        fr.rect(bx + 4, cy - 8, 12, 16, c2)
        fr.rect(bx + bw - 16, cy - 8, 12, 16, c2)
        fr.line(cx, cy + 6, cx + 8, cy + 14, INK)
        fr.circle(bx + 10, by + 8, 3, RED)
    elif kind == "bus":
        fr.rect(bx + 4, by + 10, bw - 8, bh - 22, c1)
        for i in range(3):
            fr.rect(bx + 8 + i * 12, by + 14, 9, 8, WHITE)
        fr.circle(bx + 14, by + bh - 10, 5, INK)
        fr.circle(bx + bw - 14, by + bh - 10, 5, INK)
    elif kind == "globe":
        fr.circle(cx, cy, 17, c1)
        fr.line(cx - 17, cy, cx + 17, cy, WHITE)
        fr.line(cx, cy - 17, cx, cy + 17, WHITE)
        fr.rect(cx - 8, cy - 12, 8, 6, (46, 140, 60))
        fr.rect(cx + 2, cy + 4, 10, 7, (46, 140, 60))
    elif kind == "protest":
        for i, dx in enumerate((-14, 0, 14)):
            fr.circle(cx + dx, by + 12, 5, c1 if i != 1 else c2)
            fr.rect(cx + dx - 5, by + 18, 10, bh - 22, c1 if i != 1 else c2)
        fr.rect(cx - 16, by + 6, 32, 3, INK)
    elif kind == "bank":
        fr.poly([(bx + 4, by + 14), (cx, by + 2), (bx + bw - 4, by + 14)], c1)
        for i in range(4):
            fr.rect(bx + 8 + i * 11, by + 16, 5, bh - 24, c1)
        fr.rect(bx + 4, by + bh - 8, bw - 8, 5, c2)
    elif kind == "moon":
        fr.circle(cx - 2, cy, 15, c1)
        fr.circle(cx + 5, cy - 4, 12, PAPER)
        fr.circle(bx + 8, by + 8, 2, WHITE)
        fr.circle(bx + bw - 10, by + 12, 2, WHITE)
    elif kind == "car":
        fr.poly([(bx + 6, by + 20), (bx + 14, by + 10), (bx + 34, by + 10), (bx + bw - 6, by + 20)], c1)
        fr.rect(bx + 4, by + 20, bw - 8, 10, c1)
        fr.circle(bx + 14, by + bh - 8, 5, INK)
        fr.circle(bx + bw - 14, by + bh - 8, 5, INK)
    elif kind == "film":
        fr.rect(bx + 6, by + 10, bw - 12, bh - 18, c1)
        fr.rect(bx + 6, by + 10, bw - 12, 8, c2)
        for i in range(4):
            fr.rect(bx + 8 + i * 11, by + 22, 7, 7, WHITE)
    else:  # "book"
        fr.rect(bx + 8, by + 8, bw - 16, bh - 14, c1)
        fr.line(cx, by + 8, cx, by + bh - 6, WHITE)
        for i in range(3):
            fr.line(bx + 12, by + 14 + i * 7, cx - 4, by + 14 + i * 7, WHITE)
            fr.line(cx + 4, by + 14 + i * 7, bx + bw - 12, by + 14 + i * 7, WHITE)

# ---- the day's stories: (num, region, field, tag, headline, body, source, icon, accent) ----
HEROES = [
    (1, "EAST ASIA", "DIPLOMACY", "DUE HOME TODAY",
     "KIM WRAPS UP BEIJING STATE VISIT",
     "Kim Jong Un due home Thursday after the first North Korean state visit to China since 1982.",
     "REUTERS - XINHUA - SCMP", "train", (138, 31, 92)),
    (2, "N. AMERICA", "POLITICS", "SENATE PASSES",
     "EPSTEIN FILES BILL REACHES TRUMP'S DESK",
     "Senate passes the Epstein files bill; it heads to Trump. Congress can now sue for withheld files.",
     "THE HINDU - PLAIN TRUTH", "dome", (122, 31, 31)),
    (3, "MIDDLE EAST", "WAR", "UN REPORT",
     "UN: ISRAEL COMMITTED WAR CRIMES IN LEBANON",
     "UN investigators say Israeli forces committed war crimes in Lebanon during the recent conflict.",
     "UN - REUTERS", "scales", (138, 90, 0)),
]

GRID = [
    (4, "N. AMERICA", "BUSINESS", "DIED 1 DEC",
     "BUFFETT DIES AT 96",
     "Berkshire: the 'Oracle of Omaha' died peacefully at 96. Tributes pour in.",
     "BERKSHIRE - REUTERS", "crown", (122, 31, 31)),
    (5, "MIDDLE EAST", "WAR", "3 DEC",
     "ISRAELI STRIKE KILLS 2 MSF STAFF",
     "Two MSF staff killed in an Israeli strike on a Gaza clinic, MSF says.",
     "MSF - REUTERS", "cross", (138, 90, 0)),
    (6, "EUROPE", "WAR", "3 DEC",
     "GERMAN EMBASSY IN KYIV DAMAGED",
     "Russian attacks across Ukraine kill 24 and damage Germany's Kyiv embassy.",
     "BBC", "flag", (31, 78, 121)),
    (7, "EUROPE", "WAR", "NATO SAYS",
     "RUSSIA STRUGGLING AT THE FRONT",
     "NATO says Russia falters; Ukraine retakes 875 sq km, 37 communities.",
     "NATO - REUTERS", "tank", (31, 78, 121)),
    (8, "N. AMERICA", "DISASTER", "3 DEC",
     "LA STORM FLOODS STREETS",
     "Torrential rain floods Los Angeles; one feared dead in flash floods.",
     "BBC", "storm", (14, 107, 107)),
    (9, "S. ASIA", "POLITICS", "3 DEC",
     "TWO AAP MLAS QUIT, JOIN BJP",
     "Two more AAP lawmakers defect to the BJP ahead of the 2027 Punjab polls.",
     "THE HINDU", "dome", (46, 107, 52)),
    (10, "S. ASIA", "SPORT", "GAME 7 DRAW",
     "GUKESH DRAWS GAME 7",
     "Gukesh draws Game 7 vs Sindarov and stays behind in the title match.",
     "INDIA TODAY", "chess", (46, 107, 52)),
    (11, "N. AMERICA", "SCIENCE", "3 DEC",
     "NASA GROWS VEG IN SPACE CHAMBERS",
     "NASA grows strawberries, melons in chambers like the space station.",
     "TIMES OF INDIA", "leaf", (14, 107, 107)),
    (12, "N. AMERICA", "CULTURE", "2027 COLOUR",
     "PANTONE PICKS 'AQUA SPLASH'",
     "Pantone names Aqua Splash its 2027 Colour of the Year.",
     "PANTONE - AIR MEDIA", "palette", (138, 31, 92)),
    (13, "N. AMERICA", "TECH", "3 DEC",
     "APPLE: OPENAI TOOK 481 SECRETS",
     "Apple: OpenAI took 481 trade secrets via ex-staff; OpenAI countersues.",
     "BLOOMBERG - DIGITIMES", "chip", (31, 58, 95)),
    (14, "EUROPE", "SPORT", "3 DEC",
     "SINNER HAS KNEE SURGERY",
     "Jannik Sinner has knee surgery and is doubtful for the Australian Open.",
     "AIR MEDIA", "ball", (31, 78, 121)),
    (15, "EUROPE", "RELIGION", "2 DEC",
     "POPE CONDEMNS CHURCH ATTACKS",
     "Pope Leo XIV calls the West Bank church attacks 'racist'.",
     "VATICAN - WH NEWS", "mitre", (138, 90, 0)),
]

# One line each: "num. text (source)" — kept short enough for one line per column.
ALSO = [
    "M6.8 quake shakes southern Mexico, felt in the capital (Air Media)",
    "Bus crash in Myanmar kills at least 24, incl. students (Air Media)",
    "Iran used Starlink in attacks on US forces, WaPo reports (Air Media)",
    "Ousted Hasina sets 16 Dec for Bangladesh return (Air Media)",
    "Tribunal rejects Argentina bid to halt Falklands oil drilling (Air Media)",
    "Israeli settlers set fire to churches in the West Bank (Air Media)",
    "Judge halts Nidal Hasan firing-squad execution (Air Media)",
    "China tested an in-orbit space weapon in Oct, Reuters reported 1 Dec",
    "Michael Caine dies at 93 (2 Dec) (Rappler)",
    "DR Congo halts cobalt exports to shore up prices (Disclosure News)",
    "African nations seek a stake in diamond giant De Beers (Disclosure News)",
    "Tusk: predecessors used Pegasus to tap my phone (Disclosure News)",
    "Russia aims to return to the Moon by the end of the decade (Disclosure)",
    "UK Parliament bans smart glasses on its grounds (Newsmriti)",
    "Lok Sabha clears delimitation Bills; Kharge alleges coercion (Hindu)",
    "RTI activist shot dead at Karnataka wedding; BJP MLA's son accused (TOI)",
    "US Supreme Court split over assault-rifle bans (BBC)",
    "Ford recalls 700,000+ cars over carbon monoxide leaks (BBC)",
    "Two children and a police officer killed by man in New Jersey (BBC)",
    "UN ends support for US-deported migrants in Cameroon (BBC)",
    "Albania clashes as protesters demand PM Rama quit (WH News)",
    "Paraguay ex-first lady charged in Ueno bank collapse (Newsmriti)",
    "EU boards Russian shadow-fleet vessel in Gulf of Oman, a first (Inovatif)",
    "NHS approves Oxford heart-risk AI; Amazon unveils Ergo; Claude on Watch",
]

KEY_NUMBERS = [
    ("96", "BUFFETT'S AGE AT DEATH"),
    ("481", "TRADE SECRETS IN APPLE v OPENAI"),
    ("24", "KILLED IN RUSSIAN STRIKES, UKRAINE"),
    ("875", "SQ KM UKRAINE REGAINED, NATO SAYS"),
    ("6.8", "MAG. MEXICO QUAKE, FELT IN CAPITAL"),
    ("2", "MSF STAFF KILLED IN GAZA STRIKE"),
]

REGIONS = [("EUROPE", 10), ("N. AMERICA", 10), ("MIDDLE EAST", 5), ("S. ASIA", 5),
           ("LATIN AM.", 3), ("AFRICA", 3), ("EAST ASIA", 2), ("SE ASIA", 1)]


def tint(c, f=0.88):
    return tuple(int(255 + (v - 255) * f) for v in c)


def draw_scene(fr, x, y, w, h, story):
    _, _, _, _, _, _, _, ic, accent = story
    fr.set_clip(x, y, x + w, y + h)
    fr.rect(x, y, w, h, tint(accent, 0.82))
    fr.rect(x, y + h - 6, w, 6, accent)
    # Main pictogram shape in ink for contrast; accent only as secondary.
    icon(fr, ic, x + w // 2 - 26, y + 4, 52, h - 12, INK, accent)
    fr.reset_clip()


def draw_panel(fr, x, y, w, h, story, hero=False):
    num, region, field, tag, headline, body, source, ic, accent = story
    fr.border(x, y, w, h, INK, 2)
    rc = REGION_COLORS[region]
    # header: number badge + region chip + field tag
    fr.circle(x + 16, y + 16, 11, RED)
    fr.text(str(num), x + 16 - (3 if num < 10 else 6), y + 13, 1, WHITE, bold=True)
    cx = x + 32
    cw = fr.text_w(region, 1) + 10
    fr.rect(cx, y + 8, cw, 15, rc)
    fr.text(region, cx + 5, y + 12, 1, WHITE, bold=True)
    fr.text(tag, x + w - fr.text_w(tag, 1) - 8, y + 12, 1, RED, bold=True)
    scene_h = 88 if hero else 40
    sy = y + 30
    draw_scene(fr, x + 2, sy, w - 4, scene_h, story)
    ty = sy + scene_h + 8
    hl = fr.wrap(headline, w - 16, 2)
    fr.block(hl, x + 8, ty, 2, INK, bold=True, lh=17, max_lines=2)
    by = ty + min(len(hl), 2) * 17 + 4
    bl = fr.wrap(body, w - 16, 1)
    fr.block(bl, x + 8, by, 1, (40, 40, 40), lh=10, max_lines=2)
    fr.text(source, x + 8, y + h - 14, 1, GREY)


def render():
    fr = Frame(W, H, PAPER)
    mx, mw = 16, 992
    # ---- masthead ----
    fr.text("THE WORLD IN ONE DAY", mx, 10, 2, INK, bold=True)
    right = "39 DATED STORIES - 8 REGIONS - 10 FIELDS"
    fr.text(right, mx + mw - fr.text_w(right, 1), 14, 1, GREY, bold=True)
    fr.text("THURSDAY 3 DECEMBER 2026", mx, 30, 4, INK, bold=True)
    fr.text("Kim due home after Beijing state visit - Epstein files bill reaches Trump's desk - UN: Israel committed war crimes in Lebanon",
            mx, 62, 1, (40, 40, 40))
    fr.rect(mx, 74, mw, 3, INK)
    # ---- key numbers strip ----
    bw = (mw - 5 * 8) // 6
    for i, (val, lab) in enumerate(KEY_NUMBERS):
        bx = mx + i * (bw + 8)
        fr.border(bx, 82, bw, 52, INK, 1)
        fr.text(val, bx + 8, 88, 3, RED, bold=True)
        fr.block(fr.wrap(lab, bw - 16, 1), bx + 8, 112, 1, (40, 40, 40), lh=10, max_lines=2)
    # ---- region tally strip ----
    rx = mx
    for name, n in REGIONS:
        label = "%s %d" % (name, n)
        cw = fr.text_w(label, 1) + 14
        fr.rect(rx, 142, cw, 18, REGION_COLORS[name])
        fr.text(label, rx + 7, 147, 1, WHITE, bold=True)
        rx += cw + 6
    # ---- three hero panels ----
    hw = (mw - 2 * 8) // 3
    for i, st in enumerate(HEROES):
        draw_panel(fr, mx + i * (hw + 8), 168, hw, 200, st, hero=True)
    # ---- grid of 12 panels, 4 x 3 ----
    gw = (mw - 3 * 8) // 4
    gh = 150
    for i, st in enumerate(GRID):
        gx = mx + (i % 4) * (gw + 8)
        gy = 376 + (i // 4) * (gh + 8)
        draw_panel(fr, gx, gy, gw, gh, st)
    # ---- also-on list ----
    ay = 848
    fr.text("ALSO ON THURSDAY 3 DECEMBER - 24 MORE DATED STORIES", mx, ay, 2, INK, bold=True)
    fr.rect(mx, ay + 20, mw, 2, INK)
    col_w = (mw - 24) // 2
    for i, item in enumerate(ALSO):
        col = i // 12
        row = i % 12
        lx = mx + col * (col_w + 24)
        ly = ay + 26 + row * 10
        num = 16 + i
        fr.text("%d." % num, lx, ly, 1, RED, bold=True)
        txt = item
        maxw = col_w - fr.text_w("%d. " % num, 1) - 4
        while fr.text_w(txt, 1) > maxw and len(txt) > 4:
            txt = txt[:-4].rstrip() + "..."
        fr.text(txt, lx + fr.text_w("%d. " % num, 1), ly, 1, (40, 40, 40))
    # ---- date-check footer ----
    fy = 992
    fr.rect(mx, fy, mw, 28, (232, 222, 200))
    fr.rect(mx, fy, 92, 28, RED)
    fr.text("DATE CHECK", mx + 8, fy + 10, 1, WHITE, bold=True)
    fr.text("Every story happened, or was first reported, on Thu 3 Dec 2026 unless dated here: Buffett died 1 Dec; Caine died 2 Dec;",
            mx + 100, fy + 4, 1, (40, 40, 40))
    fr.text("Kim arrived Beijing 1 Dec, due home 3 Dec; China's space-weapon test was in Oct, reported 1 Dec. Scenes are drawings, not photos.",
            mx + 100, fy + 15, 1, (40, 40, 40))
    assert fy + 28 <= H, "footer overflows canvas"
    return fr


def audit_layout():
    """Fail loudly if any headline/body wraps past its two lines."""
    fr = Frame(W, H, PAPER)
    bad = []
    for st in HEROES:
        num, _, _, _, hl, body, _, _, _ = st
        if len(fr.wrap(hl, (992 - 16) // 3 - 16, 2)) > 2:
            bad.append("hero %d headline wraps past 2 lines" % num)
        if len(fr.wrap(body, (992 - 16) // 3 - 16, 1)) > 2:
            bad.append("hero %d body wraps past 2 lines" % num)
    for st in GRID:
        num, _, _, _, hl, body, _, _, _ = st
        if len(fr.wrap(hl, (992 - 24) // 4 - 16, 2)) > 2:
            bad.append("grid %d headline wraps past 2 lines" % num)
        if len(fr.wrap(body, (992 - 24) // 4 - 16, 1)) > 2:
            bad.append("grid %d body wraps past 2 lines" % num)
    if bad:
        raise SystemExit("LAYOUT AUDIT FAILED: " + "; ".join(bad))
    print("layout audit: %d heroes + %d grid panels fit in 2 lines each"
          % (len(HEROES), len(GRID)))


def main():
    audit_layout()
    outdir = os.environ.get("MAKEFUN_OUTPUT_DIR", "/output")
    os.makedirs(outdir, exist_ok=True)
    data = png_bytes(render())
    with open(os.path.join(outdir, "entry.png"), "wb") as f:
        f.write(data)
    print("wrote %s (%d bytes)" % (os.path.join(outdir, "entry.png"), len(data)))


if __name__ == "__main__":
    main()
