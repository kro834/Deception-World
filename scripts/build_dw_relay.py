#!/usr/bin/env python3
"""Build DW Relay Bold for Deception World from the original outlines below.

Python 3.10+; pip install 'fonttools[woff]==4.57.0' 'Brotli==1.1.0'
Run: python build_dw_relay.py [output-directory]. No input fonts or network.
"""
from io import BytesIO
from pathlib import Path
import sys
from fontTools import agl
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString

# Cartesian drawing grid, cap 700. Long cuts on the rising axis contrast
# with short, stabilizing corners. All strokes are filled, closed contours.
art = {}


def draw(key, *paths, left=50, right=50):
    assert key not in art
    shapes = []
    for path in paths:
        counter = path.startswith("!")
        values = list(map(int, path.lstrip("!").split()))
        assert len(values) % 2 == 0 and len(values) >= 6, key
        points = list(zip(values[::2], values[1::2]))
        assert len(set(points)) == len(points)
        area = sum(a*d - c*b for (a,b),(c,d) in zip(points, points[1:]+points[:1]))
        assert area, key
        if (area > 0) != counter:
            points.reverse()
        shapes.append(points)
    width = max((x for p in shapes for x,y in p), default=0)
    if len(key) == 1 and key.isdigit():
        left = (664-width)//2
        right = 664-width-left
    art[key] = (left, width + left + right, shapes)


draw(".notdef", "0 0 0 700 540 700 540 0", "!100 100 440 100 440 600 100 600")
draw(" ", left=155, right=155)
draw("A", "0 0 268 700 430 700 700 0 562 0 509 146 186 146 133 0",
     "!224 251 347 590 471 251", left=16, right=16)
draw("B", "0 0 0 700 511 700 600 611 600 427 534 361 620 275 620 100 520 0",
     "!126 409 433 409 476 452 476 553 437 592 126 592",
     "!126 108 450 108 494 152 494 254 446 302 126 302")
draw("C", "0 68 0 561 139 700 529 700 612 617 612 488 485 488 485 561 454 592 199 592 126 519 126 138 156 108 413 108 485 180 485 222 612 222 612 139 473 0 68 0", right=40)
draw("D", "0 0 0 700 476 700 635 541 635 159 476 0",
     "!126 108 414 108 509 203 509 497 414 592 126 592")
draw("E", "0 0 0 700 562 700 504 592 126 592 126 408 507 408 507 302 126 302 126 108 566 108 566 0", right=34)
draw("F", "0 0 0 700 560 700 502 592 126 592 126 394 493 394 493 286 126 286 126 0", right=22)
draw("G", "0 68 0 561 139 700 548 700 630 618 630 498 504 498 504 560 472 592 199 592 126 519 126 138 156 108 436 108 504 176 504 277 299 277 354 381 630 381 630 139 491 0 68 0")
draw("H", "0 0 0 700 126 700 126 408 494 408 494 700 620 700 620 0 494 0 494 299 126 299 126 0")
draw("I", "0 0 0 103 119 103 119 597 0 597 0 700 364 700 364 597 245 597 245 103 364 103 364 0", left=37, right=37)
draw("J", "0 82 0 239 126 239 126 139 157 108 377 108 448 179 448 700 574 700 574 139 435 0 82 0", left=30)
draw("K", "0 0 0 700 126 700 126 405 235 405 479 700 635 700 348 358 650 0 491 0 235 295 126 295 126 0", right=15)
draw("L", "0 0 0 700 126 700 126 108 547 108 489 0", right=10)
draw("M", "0 0 0 700 163 700 392 275 622 700 784 700 784 0 661 0 661 499 437 94 346 94 123 499 123 0")
draw("N", "0 0 0 700 135 700 513 206 513 700 635 700 635 0 504 0 122 498 122 0")
oval = "0 68 0 561 139 700 582 700 650 632 650 139 511 0 68 0"
draw("O", oval, "!126 138 156 108 450 108 524 182 524 562 494 592 200 592 126 518")
draw("P", "0 0 0 700 531 700 612 619 612 383 480 251 126 251 126 0",
     "!126 359 419 359 486 426 486 562 456 592 126 592", right=27)
draw("Q", "0 68 0 561 139 700 582 700 650 632 650 139 591 80 709 -45 557 -45 514 0 68 0",
     "!126 138 156 108 414 108 293 238 440 238 513 161 524 172 524 562 494 592 200 592 126 518", right=12)
draw("R", "0 0 0 700 536 700 617 619 617 389 484 256 442 256 642 0 484 0 291 256 126 256 126 0",
     "!126 364 423 364 491 432 491 562 461 592 126 592", right=21)
draw("S", "0 78 0 182 125 182 125 135 153 107 429 107 483 161 483 272 454 301 78 301 0 379 0 571 129 700 516 700 594 622 594 520 469 520 469 565 441 593 190 593 125 528 125 437 154 408 530 408 608 330 608 124 484 0 78 0", left=42, right=42)
draw("T", "0 592 0 700 621 700 563 592 363 592 363 0 237 0 237 592", left=17, right=11)
draw("U", "0 86 0 700 126 700 126 143 161 108 418 108 494 184 494 700 620 700 620 139 481 0 86 0")
draw("V", "0 700 138 700 348 126 559 700 696 700 427 0 269 0", left=16, right=16)
draw("W", "0 700 131 700 256 159 413 651 521 651 679 159 803 700 934 700 754 0 610 0 467 443 324 0 180 0", left=17, right=17)
draw("X", "0 0 254 358 10 700 163 700 334 452 504 700 655 700 412 358 668 0 514 0 332 262 150 0", left=18, right=18)
draw("Y", "0 700 148 700 346 389 542 700 688 700 407 273 407 0 281 0 281 273", left=13, right=13)
draw("Z", "0 0 0 102 429 592 10 592 10 700 591 700 591 598 163 108 598 108 598 0", left=34, right=34)

# Tabular lining figures. 0 has an integral rising slash; 1 a flag and foot.
draw("0", "0 89 0 574 126 700 479 700 568 611 568 126 442 0 89 0",
     "!120 224 387 595 185 595 120 530",
     "!448 476 181 105 383 105 448 170")
draw("1", "0 0 0 106 169 106 169 557 0 474 0 596 201 700 295 700 295 106 454 106 454 0")
draw("2", "0 0 0 286 117 403 417 403 442 428 442 564 413 593 177 593 125 541 125 489 3 489 3 583 120 700 484 700 566 618 566 412 451 297 179 297 124 242 124 107 570 107 570 0")
draw("3", "0 80 0 189 124 189 124 135 152 107 390 107 445 162 445 266 409 302 179 302 179 408 388 408 430 450 430 565 402 593 169 593 127 551 127 513 4 513 4 592 112 700 472 700 554 618 554 431 481 358 569 270 569 124 445 0 80 0")
draw("4", "0 150 0 260 338 700 484 700 484 256 595 256 595 150 484 150 484 0 362 0 362 150",
     "!134 256 362 256 362 560")
draw("5", "0 80 0 183 124 183 124 135 152 107 390 107 445 162 445 306 416 335 17 335 17 700 569 700 512 593 138 593 138 440 489 440 569 360 569 124 445 0 80 0")
draw("6", "0 83 0 568 132 700 543 700 486 593 190 593 124 527 124 426 486 426 568 344 568 124 444 0 83 0",
     "!124 320 124 136 153 107 388 107 444 163 444 291 415 320")
draw("7", "0 700 583 700 583 597 271 0 131 0 445 592 0 592")
draw("8", "0 82 0 269 82 351 12 421 12 588 124 700 473 700 556 617 556 431 478 353 568 263 568 117 451 0 82 0",
     "!136 451 178 409 390 409 432 451 432 566 405 593 187 593 136 542",
     "!124 136 153 107 391 107 444 160 444 254 397 301 171 301 124 254")
draw("9", "568 617 568 132 436 0 25 0 82 107 378 107 444 173 444 274 82 274 0 356 0 576 124 700 485 700",
     "!444 380 444 564 415 593 180 593 124 537 124 409 153 380")

# Editorial and interface punctuation. Uncovered characters, including
# lowercase and Japanese, fall back to the surrounding type family.
dot = "0 0 0 124 124 124 124 0"
high = "0 390 0 514 124 514 124 390"
tail = "0 -99 36 0 0 0 0 124 124 124 124 -4 62 -99"
draw(".", dot, left=65, right=65)
draw(",", tail, left=65, right=65)
draw(":", high, dot, left=74, right=74)
draw(";", high, tail, left=74, right=74)
draw("·", "0 284 0 408 124 408 124 284", left=80, right=80)
draw("!", dot, "0 700 124 700 112 214 12 214", left=73, right=73)
draw("?", "0 493 0 577 123 700 458 700 536 622 536 426 412 302 309 302 309 218 189 218 189 357 240 408 359 408 414 463 414 565 386 593 179 593 122 536 122 493", "187 124 311 124 311 0 187 0")
draw("-", "0 287 0 390 347 390 347 287", left=64, right=64)
draw("–", "0 287 0 390 530 390 530 287", left=64, right=64)
draw("—", "0 287 0 390 830 390 830 287", left=64, right=64)
draw("_", "0 -104 0 -6 620 -6 620 -104", left=0, right=0)
draw("/", "0 -48 376 747 495 747 119 -48", left=25, right=25)
draw(chr(92), "0 747 119 747 495 -48 376 -48", left=25, right=25)
draw("|", "0 -68 0 760 97 760 97 -68", left=110, right=110)
draw("=", "0 401 0 499 496 499 496 401", "0 193 0 291 496 291 496 193")
draw("+", "0 296 0 396 198 396 198 596 301 596 301 396 499 396 499 296 301 296 301 96 198 96 198 296")
draw("[", "0 -85 0 753 287 753 287 658 107 658 107 10 287 10 287 -85", left=55, right=25)
draw("]", "0 -85 0 10 180 10 180 658 0 658 0 753 287 753 287 -85", left=25, right=55)
draw("(", "0 83 0 575 159 754 289 754 111 549 111 109 289 -96 159 -96", right=20)
draw(")", "0 -96 178 109 178 549 0 754 130 754 289 575 289 83 130 -96", left=20)
draw("<", "0 296 0 396 432 627 432 507 127 346 432 185 432 65")
draw(">", "0 65 0 185 305 346 0 507 0 627 432 396 432 296")
draw("'", "0 473 0 700 105 700 105 545")
draw('"', "0 473 0 700 105 700 105 545", "180 473 180 700 285 700 285 545")
draw("#", "0 206 0 300 110 300 130 404 35 404 35 498 148 498 187 700 288 700 249 498 401 498 440 700 541 700 502 498 593 498 593 404 484 404 464 300 559 300 559 206 446 206 406 0 305 0 345 206 193 206 153 0 52 0 92 206",
     "!211 300 363 300 383 404 231 404")
draw("%", "0 432 0 625 75 700 246 700 297 649 297 456 222 381 51 381",
     "!83 480 99 464 187 464 214 491 214 601 198 617 110 617 83 590",
     "89 0 563 700 672 700 198 0",
     "464 51 464 244 539 319 710 319 761 268 761 75 686 0 515 0",
     "!547 99 563 83 651 83 678 110 678 220 662 236 574 236 547 209")
draw("&", "0 81 0 254 111 365 53 423 53 598 155 700 467 700 542 625 542 477 440 375 280 375 448 208 569 329 646 251 526 131 658 0 500 0 449 51 398 0 81 0",
     "!171 472 190 453 378 453 425 500 425 576 405 596 219 596 171 548",
     "!117 134 145 106 346 106 370 130 191 309 117 235")

# Trim only high-contrast pairs; tabular figures always keep their advance.
kern = {
    "AT": -58, "AV": -65, "AW": -46, "AY": -64, "AC": -11, "AO": -11,
    "FA": -34, "LT": -59, "LV": -58, "LW": -41, "LY": -64, "PA": -33,
    "TA": -55, "TO": -16, "TC": -16, "TG": -16, "VA": -65, "WA": -46,
    "YA": -64, "YC": -19, "YO": -19, "YG": -19,
}


def make():
    order, metrics, cmap, glyphs = [], {}, {}, {}
    for key, (left, advance, paths) in art.items():
        name = ".notdef"
        if key != ".notdef":
            name = agl.UV2AGL.get(ord(key), f"uni{ord(key):04X}")
            cmap[ord(key)] = name
        assert name not in metrics
        order.append(name)
        pen = TTGlyphPen(None)
        for path in paths:
            pts = [(round((x+left)*.95), round(y*1.03)) for x,y in path]
            pen.moveTo(pts[0])
            for pt in pts[1:]:
                pen.lineTo(pt)
            pen.closePath()
        glyphs[name] = pen.glyph()
        metrics[name] = (round(advance*.95), round(left*.95) if paths else 0)
    font = FontBuilder(1000, isTTF=True)
    font.setupGlyphOrder(order)
    font.setupCharacterMap(cmap)
    font.setupGlyf(glyphs)
    font.setupHorizontalMetrics(metrics)
    vertical = dict(ascent=854, descent=-146, lineGap=0)
    font.setupHorizontalHeader(**vertical)
    font.setupNameTable(dict(
        familyName="DW Relay", styleName="Bold", fullName="DW Relay Bold",
        uniqueFontIdentifier="DW Relay Bold 1.000", psName="DWRelay-Bold",
        version="Version 1.000", description="Original display lettering for Deception World.",
    ))
    font.setupOS2(version=4, sTypoAscender=854, sTypoDescender=-146, sTypoLineGap=0,
                  usWinAscent=854, usWinDescent=146, usWeightClass=700, fsType=0,
                  sCapHeight=721, sxHeight=515, fsSelection=0x00A0)
    font.setupPost()
    font.setupMaxp()
    addOpenTypeFeaturesFromString(font.font,
        "languagesystem DFLT dflt; languagesystem latn dflt; feature kern {\n" +
        "".join(f"pos {a} {b} {k};\n" for (a,b),k in kern.items()) +
        "} kern;")
    font.font["head"].macStyle = 1
    font.font["head"].created = font.font["head"].modified = 3849984000
    font.font.recalcTimestamp = False
    font.font.flavor = "woff2"
    buf = BytesIO()
    font.save(buf)
    return buf.getvalue()


def verify(data):
    font = TTFont(BytesIO(data))
    cmap = font.getBestCmap()
    assert set(cmap) == {ord(k) for k in art if k != ".notdef"}
    assert all(ord(c) in cmap for c in "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789")
    assert len({font["hmtx"][cmap[ord(c)]][0] for c in "0123456789"}) == 1
    for name in font.getGlyphOrder():
        g = font["glyf"][name]
        if name == "space":
            continue
        adv, lsb = font["hmtx"][name]
        assert 0 <= lsb == g.xMin < g.xMax <= adv, name
        assert -146 <= g.yMin < g.yMax <= 854, name
    print(f'{len(cmap)} code points; {len(data)} bytes; vertical ink range '
          f'{font["head"].yMin}..{font["head"].yMax}')
    for txt in ["DECEPTION WORLD", "COMMAND DECK", "WORLD ARCHIVE", "EPISODE 01", "01 / 12"]:
        width = sum(font["hmtx"][cmap[ord(c)]][0] for c in txt)
        width += sum(kern.get(txt[i:i+2],0) for i in range(len(txt)-1))
        print(f"{txt}: {width/1000:.3f}em before tracking")


if __name__ == "__main__":
    directory = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parent
    data = make()
    verify(data)
    directory.mkdir(parents=True, exist_ok=True)
    (directory/"dw-relay.woff2").write_bytes(data)
