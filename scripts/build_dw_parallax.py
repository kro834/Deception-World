#!/usr/bin/env python3
"""Original, two-script display lettering for Deception World.

python scripts/build_dw_parallax.py public/fonts
Python 3.12, fonttools 4.61.1, Brotli 1.2.1, skia-pathops 0.9.2.
No source font, network access or platform font lookup. Paths use screen
coordinates. Latin caps run from 0 to 710, Japanese em boxes from 0 to 1000.
"""
from io import BytesIO
from pathlib import Path
import sys

import pathops
from fontTools import agl
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.svgLib.path import parse_path
from fontTools.ttLib import TTFont


def outline(svg):
    path = pathops.Path()
    parse_path(svg, path.getPen())
    return path


def stroke(svg, width):
    path = outline(svg)
    path.stroke(width, pathops.LineCap.BUTT_CAP, pathops.LineJoin.MITER_JOIN, 1.65)
    path.convertConicsToQuads(0.25)
    return path


def join(*parts):
    path = pathops.Path()
    for part in parts:
        if isinstance(part, str):
            part = outline(part)
        elif isinstance(part, tuple):
            part = stroke(*part)
        path = pathops.op(path, part, pathops.PathOp.UNION, clockwise=True)
    return path


def cut(path, svg):
    return pathops.op(path, outline(svg), pathops.PathOp.DIFFERENCE, clockwise=True)


def polygon(*points):
    return "M" + " ".join(map(str, points)) + "Z"


art = {}
spacing = {}


def letter(char, *parts, left=50, right=50, advance=None):
    """Use optical side bearings. Keep figures on a fixed pitch."""
    assert char not in art
    path = join(*parts)
    x, _, edge, _ = path.bounds
    if advance is None:
        advance = round(edge - x + left + right)
    else:
        left = (advance - edge + x) / 2
    art[char] = (advance, path.transform(1, 0, 0, -1, left - x, 710))


# Paired shoulders: a smooth entry and exit on one diagonal, an exposed
# facet on the other. Short bars and terminals repeat the angle of the cuts.
letter(".notdef", "M0 0H470V710H0Z M90 90V620H380V90Z")
art[" "] = (290, pathops.Path())
letter("A", "M0 710L283 46Q303 0 353 0H427L729 710H603L372 139L139 710Z",
       "M208 455H550L596 554H165Z", left=18, right=18)
letter("B", "M0 0H392Q592 0 592 169V198Q592 299 508 338Q622 375 622 498V522"
       "Q622 710 400 710H0Z M116 101V296H364Q476 296 476 202V183Q476 101 373 101Z"
       "M116 393V608H386Q505 608 505 509V491Q505 393 377 393Z", right=36)
letter("C", "M622 236H504V212Q504 101 383 101H248Q118 101 118 236V514L207 605H389"
       "Q509 605 509 494V473H628V506Q628 710 393 710H155L0 556V231Q0 0 245 0H396"
       "Q622 0 622 209Z", right=35)
letter("D", "M0 0H367Q646 0 646 255V437Q646 710 371 710H0Z"
       "M118 105V605H357Q527 605 527 437V260Q527 105 363 105Z", right=41)
letter("E", "M0 0H576L517 104H117V296H523L467 395H117V606H579V710H0Z", right=28)
letter("F", "M0 0H578L519 105H117V314H504L446 415H117V710H0Z", right=14)
letter("G", "M633 211H517Q510 102 386 102H248Q118 102 118 237V514L208 606H393"
       "Q521 606 521 485V418H297L353 320H637V499Q637 710 397 710H155L0 556V231"
       "Q0 0 246 0H397Q629 0 633 211Z", right=43)
letter("H", "M0 0H118V296H510V0H628V710H510V402H118V710H0Z")
letter("I", "M0 0H120V710H0Z", left=72, right=72)
letter("J", "M0 494H118Q118 606 230 606H342L429 516V0H547V556L394 710H217"
       "Q0 710 0 500Z", left=14)
letter("K", "M0 0H118V296H207L479 0H629L316 339L649 710H490L216 401H118V710H0Z", right=15)
letter("L", "M0 0H118V604H567L506 710H0Z", right=1)
letter("M", "M0 710V0H139L408 449L674 0H811V710H697V199L454 596H358L114 199V710Z")
letter("N", "M0 710V0H108Q137 0 161 32L528 528V0H642V710H536Q502 710 483 682L114 183V710Z")
oval = ("M0 231Q0 0 239 0H478L642 162V477Q642 710 403 710H164L0 548Z"
        "M119 235V504L218 605H393Q523 605 523 475V206L423 105H249Q119 105 119 235Z")
letter("O", oval, left=43, right=43)
bowl = ("M0 0H389Q617 0 617 202V243Q617 449 391 449H118V710H0Z"
        "M118 103V346H379Q499 346 499 239V206Q499 103 379 103Z")
letter("P", bowl, right=28)
letter("Q", oval, "M326 460H467L685 741H541Z", left=43, right=12)
letter("R", bowl, "M301 387H439L660 710H513Z", right=15)
letter("S", "M584 104H213Q116 104 116 189V203Q116 270 202 283L425 316Q605 344 605 495"
       "V524Q605 710 390 710H0L59 606H382Q488 606 488 520V506Q488 435 394 420"
       "L171 387Q0 361 0 209V183Q0 0 214 0H643Z", left=35, right=15)
letter("T", "M0 0H655L596 105H367V710H249V105H0Z", left=20, right=17)
letter("U", "M0 0H118V505L216 605H388Q513 605 513 470V0H631V476Q631 710 392 710"
       "H163L0 548Z", left=48, right=48)
letter("V", "M0 0H131L359 562L590 0H716L430 667Q413 710 366 710H305Z", left=17, right=17)
letter("W", "M0 0H123L254 552L417 79H524L687 552L818 0H938L750 710H625L470 258"
       "L314 710H188Z", left=17, right=17)
letter("X", "M0 0H144L333 261L524 0H666L401 347L678 710H530L331 435L132 710H-11L262 348Z",
       left=17, right=17)
letter("Y", "M0 0H138L345 315L556 0H689L403 423V710H285V423Z", left=17, right=17)
letter("Z", "M12 0H610V95L157 606H611V710H0V616L451 104H12Z", left=30, right=30)


def figure(char, *parts):
    letter(char, *parts, advance=638)


figure("0", "M0 218Q0 0 215 0H332Q546 0 546 218V492Q546 710 332 710H215Q0 710 0 492Z"
       "M113 218V491Q113 609 223 609H323Q433 609 433 491V218Q433 101 323 101H223Q113 101 113 218Z",
       "M188 406L253 299H359L296 406Z")
figure("1", "M0 605H186V136L18 226V110L218 0H302V605H461V710H0Z")
figure("2", "M0 203Q0 0 212 0H326Q536 0 536 180V215Q536 331 414 387L164 500"
       "Q115 522 115 578V606H539V710H0V567Q0 466 111 413L366 294Q421 268 421 209V190"
       "Q421 102 318 102H218Q114 102 114 203Z")
figure("3", "M0 0H523V93L315 295H352Q534 295 534 476V526Q534 710 320 710H0L58 607H307"
       "Q418 607 418 519V481Q418 391 316 391H137V309L352 103H0Z")
figure("4", "M331 0H461V459H560V561H461V710H348V561H0V465L236 0Z"
       "M120 459H348V131H300Z")
figure("5", "M20 0H531L474 103H129V278H333Q537 278 537 467V518Q537 710 323 710H0L58 607"
       "H318Q421 607 421 512V474Q421 379 318 379H20Z")
figure("6", "M503 0L446 101H245Q114 101 114 236V291Q160 255 250 255H340Q539 255 539 447"
       "V512Q539 710 333 710H210Q0 710 0 501V228Q0 0 229 0Z M114 446V507Q114 609 220 609"
       "H325Q425 609 425 511V452Q425 356 325 356H215Q114 356 114 446Z")
figure("7", "M0 0H554V88L258 710H129L424 105H0Z")
figure("8", "M11 178Q11 0 218 0H333Q540 0 540 178V203Q540 292 468 340Q551 382 551 481"
       "V519Q551 710 337 710H214Q0 710 0 519V481Q0 383 83 340Q11 291 11 203Z"
       "M125 182V207Q125 292 222 292H329Q426 292 426 207V182Q426 99 325 99H226Q125 99 125 182Z"
       "M114 478V520Q114 611 221 611H330Q437 611 437 520V478Q437 390 330 390H221Q114 390 114 478Z")
advance6, six = art["6"]
art["9"] = (advance6, six.transform(-1, 0, 0, -1, advance6, 710))


# Lowercase. A taller x height preserves counters on the smaller cards.
letter("a", "M51 177H349Q536 177 536 361V710H168Q0 710 0 553Q0 389 171 389H427V365"
       "Q427 271 335 271H0Z M427 477H179Q108 477 108 548Q108 618 181 618H427Z", left=30, right=41)
letter("b", "M0 -19H110V217Q150 177 241 177H320Q524 177 524 381V497Q524 710 314 710H0Z"
       "M110 385V614H307Q414 614 414 492V387Q414 273 306 273H224Q110 273 110 385Z", right=36)
letter("c", "M502 374H392Q390 273 290 273H216Q110 273 110 385V550L175 614H294Q392 614 396 513"
       "H505Q504 710 300 710H126L0 585V381Q0 177 211 177H299Q502 177 502 374Z", left=33, right=28)
letter("d", "M414 -19H524V710H210Q0 710 0 497V381Q0 177 204 177H283Q376 177 414 217Z"
       "M414 385Q414 273 300 273H218Q110 273 110 387V492Q110 614 217 614H414Z", left=36)
letter("e", "M517 488H109V509Q109 617 225 617H495L444 710H212Q0 710 0 503V381"
       "Q0 177 207 177H313Q517 177 517 381Z M109 401H408V377Q408 270 302 270H214Q109 270 109 377Z",
       left=34, right=31)
letter("f", "M0 177H90V141Q90 -24 270 -24H405L354 66H284Q200 66 200 144V177H358L306 269"
       "H200V710H90V269H0Z", left=16, right=2)
letter("g", "M514 177V666Q514 866 307 866H50L104 771H300Q406 771 406 670V624Q361 665 278 665H207"
       "Q0 665 0 463V379Q0 177 210 177Z M406 273H217Q110 273 110 385V455Q110 569 217 569H292"
       "Q406 569 406 459Z", left=34)
letter("h", "M0 -19H110V221Q166 177 241 177H305Q508 177 508 380V710H398V386Q398 273 290 273"
       "H224Q110 273 110 384V710H0Z")
letter("i", "M0 177H110V710H0Z M0 -19H121L84 85H0Z", left=54, right=43)
letter("j", "M100 177H210V690Q210 866 37 866H0V770H26Q100 770 100 687Z M100 -19H221L184 85H100Z",
       left=5, right=43)
letter("k", "M0 -19H110V390H161L346 177H484L256 431L508 710H363L165 484H110V710H0Z", right=13)
letter("l", "M0 -19H110V560Q110 616 171 616H208L159 710Q0 710 0 565Z", left=51, right=11)
letter("m", "M0 177H95L107 224Q151 177 237 177H272Q381 177 428 242Q479 177 585 177H632"
       "Q819 177 819 375V710H709V380Q709 273 612 273H570Q463 273 463 382V710H354V380"
       "Q354 273 262 273H215Q110 273 110 382V710H0Z")
letter("n", "M0 177H95L107 224Q155 177 242 177H305Q508 177 508 380V710H398V386"
       "Q398 273 290 273H224Q110 273 110 384V710H0Z")
letter("o", "M0 383Q0 177 209 177H400L526 303V505Q526 710 315 710H125L0 585Z"
       "M110 388V545L180 614H307Q416 614 416 498V342L346 273H218Q110 273 110 388Z", left=34, right=34)
letter("p", "M0 177H313Q524 177 524 388V506Q524 710 319 710H240Q151 710 110 669V866H0Z"
       "M110 273V502Q110 614 224 614H306Q414 614 414 500V395Q414 273 307 273Z", right=36)
letter("q", "M524 177V866H414V669Q373 710 284 710H205Q0 710 0 506V388Q0 177 211 177Z"
       "M414 273H217Q110 273 110 395V500Q110 614 218 614H300Q414 614 414 502Z", left=36)
letter("r", "M0 177H96L108 236Q161 177 257 177H384L328 276H243Q110 276 110 411V710H0Z", right=3)
letter("s", "M457 268H184Q109 268 109 326Q109 372 173 382L339 408Q491 431 491 555"
       "Q491 710 310 710H0L51 619H307Q382 619 382 561Q382 516 318 505L152 479"
       "Q0 456 0 332Q0 177 181 177H508Z", left=26, right=18)
letter("t", "M0 177H86V45L196 7V177H372L320 271H196V533Q196 615 274 615H372L319 710H260"
       "Q86 710 86 543V271H0Z", left=15, right=4)
letter("u", "M0 177H110V497Q110 614 217 614H285Q398 614 398 499V177H508V710H413L400 664"
       "Q352 710 266 710H203Q0 710 0 506Z")
letter("v", "M0 177H120L278 585L439 177H555L332 710H220Z", left=4, right=4)
letter("w", "M0 177H112L221 571L352 217H446L577 571L686 177H799L631 710H526L397 361"
       "L269 710H163Z", left=8, right=8)
letter("x", "M0 177H133L267 361L400 177H531L331 435L543 710H409L264 512L121 710H-10L200 437Z",
       left=7, right=7)
letter("y", "M0 177H120L280 569L435 177H550L319 733Q267 866 143 866H55L106 773H139"
       "Q196 773 222 700Z", left=6, right=4)
letter("z", "M12 177H484V263L145 616H488V710H0V626L341 271H12Z", left=27, right=27)
for plain, marked in zip("AEIOUaeiou", "ĀĒĪŌŪāēīōū"):
    advance, base = art[plain]
    if plain == "i":
        base = cut(base, "M0 570H300V850H0Z")
    length = min(330, advance - 30)
    x = (advance - length) / 2
    y = 776 if plain.isupper() else 610
    art[marked] = (advance, join(base, polygon(x,y, x+length-29,y, x+length,y+64, x,y+64)))


dot = "M0 580H127V665L81 710H0Z"
letter(".", dot, left=52, right=52)
letter(",", "M0 580H129V679L58 806H-8L27 710H0Z", left=42, right=47)
letter(":", dot, "M0 206H127V291L81 336H0Z", left=67, right=67)
letter(";", "M0 206H127V291L81 336H0Z M0 580H129V679L58 806H-8L27 710H0Z", left=59, right=67)
letter("!", dot, "M0 0H127L106 485H20Z", left=75, right=75)
letter("?", "M0 205Q0 0 212 0H303Q513 0 513 177V194Q513 291 396 357L338 390"
       "Q288 418 288 485H182Q182 373 263 324L345 274Q403 238 403 195V184Q403 100 299 100"
       "H212Q111 100 111 205Z", "M172 580H299V665L253 710H172Z", left=22, right=30)
letter("-", "M0 327H338L287 418H0Z")
letter("_", "M0 738H575V821H0Z", left=0, right=0)
letter("/", "M0 782L337 -36H442L103 782Z", left=17, right=17)
letter("\\", "M442 782L105 -36H0L339 782Z", left=17, right=17)
letter("|", "M0 -70H86V838H0Z", left=98, right=98)
letter("+", ("M0 373H504M252 121V625", 90))
letter("=", ("M0 271H501M0 473H501", 88))
letter("<", ("M420 130L60 364L420 598", 90))
letter(">", ("M0 130L360 364L0 598", 90))
letter("(", ("M290 -35Q62 27 62 357Q62 687 290 749", 98), left=43, right=35)
letter(")", ("M0 -35Q228 27 228 357Q228 687 0 749", 98), left=35, right=43)
letter("[", ("M260 -18H48V758H260", 92))
letter("]", ("M0 -18H212V758H0", 92))
letter("'", "M0 0H118L86 228H0Z")
letter('"', "M0 0H118L86 228H0Z M194 0H312L280 228H194Z")
letter("#", ("M13 237H611M0 473H598M236 0L121 710M492 0L377 710", 83), left=26, right=26)
letter("*", ("M192 0V410M18 98L367 313M18 313L367 98", 82), left=34, right=34)
letter("%", ("M22 710L568 0", 88),
       "M0 135Q0 0 135 0Q270 0 270 135V177Q270 312 135 312Q0 312 0 177Z"
       "M82 129V183Q82 238 135 238Q188 238 188 183V129Q188 74 135 74Q82 74 82 129Z"
       "M320 533Q320 398 455 398Q590 398 590 533V575Q590 710 455 710Q320 710 320 575Z"
       "M402 527V581Q402 636 455 636Q508 636 508 581V527Q508 472 455 472Q402 472 402 527Z")
letter("&", "M576 710L218 354Q102 237 102 160Q102 0 277 0H361Q527 0 527 149"
       "Q527 246 388 319L181 427Q111 463 111 516Q111 612 223 612H312"
       "Q427 612 482 523L599 330H718L570 575Q486 710 322 710H216Q0 710 0 521"
       "Q0 409 131 341L333 235Q419 190 419 149Q419 92 351 92H280Q210 92 210 156"
       "Q210 203 293 285L728 710Z", left=32, right=18)


letter("$", ("M564 123H192Q58 123 58 239Q58 317 171 335L392 371Q525 393 525 489"
       "Q525 600 384 600H8", 96), ("M283 -45V763", 83))
letter("@", ("M652 691Q541 767 386 767Q43 767 43 387Q43 21 405 21Q748 21 748 325"
       "Q748 555 629 555Q531 555 531 455V246H397Q263 246 263 405Q263 549 379 549Q531 549 531 430", 85))
letter("^", ("M0 312L217 35L435 312", 94))
letter("\x60", "M0 -30H138L252 134H153Z")
letter("{", ("M298 -24Q154 -24 154 119V218Q154 351 3 351Q154 351 154 484V594Q154 737 298 737", 88))
letter("}", ("M0 -24Q144 -24 144 119V218Q144 351 295 351Q144 351 144 484V594Q144 737 0 737", 88))
letter("~", ("M17 451Q64 264 232 361L298 402Q466 499 517 309", 93))



# Katakana. A long, oblique cut on the right balances the short horizontal
# strokes. The quadratic turns retain a clear distinction between シ/ツ,
# ソ/ン and small kana even at card sizes.
kana = {}


def rail(x, y, end, bold=104):
    return polygon(x, y, end, y, end - round(bold * .54), y + bold, x, y + bold)


def k(char, *parts):
    assert char not in kana
    kana[char] = join(*parts)


k("ア", "M95 160H835L913 232Q853 424 650 579L590 481Q715 386 765 270H95Z",
  "M413 358H532V464Q532 736 272 901L185 814Q413 681 413 457Z")
k("イ", "M78 481Q520 348 784 79L870 160Q725 308 588 383V911H465V451"
  "Q309 530 135 587Z")
k("ウ", "M97 232H440V90H561V232H833L900 297Q879 774 349 920L279 819"
  "Q715 704 766 341H213V530H97Z")
k("エ", rail(163, 193, 871, 111), "M439 261H560V774H439Z", rail(67, 716, 961, 112))
k("オ", rail(79, 239, 946), "M565 85H683L700 779L601 878H393L343 768H581Z",
  "M561 302L650 347Q451 632 158 789L80 697Q370 548 561 302Z")
k("カ", "M106 259H829L895 326L849 791L742 898H527L472 787H679L736 730L771 367H106Z",
  "M386 85H504L487 299Q459 680 160 909L75 824Q337 627 370 286Z")
k("キ", ("M104 315L838 231M83 624L923 526", 104), ("M406 83L573 919", 118))
k("ク", "M90 456Q287 309 355 70L480 96L436 216H833L901 281Q776 745 275 930L193 833"
  "Q632 680 757 323H386Q299 461 181 544Z")
k("ケ", "M59 492Q258 316 312 72L434 95L384 255H953L893 364H332"
  "Q249 494 152 577Z", "M566 328H687Q663 717 325 922L233 835Q535 668 566 328Z")
k("コ", "M153 183H794L862 251V859H742V800H134V689H742V294H153Z")
k("サ", rail(52, 286, 978), "M222 118H338V598H222Z",
  "M656 86H777V414Q777 771 389 920L310 818Q656 706 656 407Z")
k("シ", ("M206 138L478 264M82 373L351 499", 110),
  "M147 788Q616 711 828 235L914 333Q686 798 206 912Z")
k("ス", "M151 153H767L842 219Q647 696 151 904L72 806Q498 634 685 264H151Z",
  ("M565 533Q746 671 902 843", 121))
k("セ", "M58 368L838 241L915 303Q823 501 661 642L563 566Q683 466 742 368L77 481Z",
  "M266 93H383V705L435 757H872L814 869H378L266 757Z")
k("ソ", ("M119 194L285 501", 118),
  "M750 110L874 142Q817 657 320 916L227 825Q686 615 750 110Z")
k("タ", "M72 461Q267 319 364 71L487 99L437 213H840L910 280Q766 744 256 933L175 835"
  "Q648 670 765 316H374Q279 453 164 540Z", ("M335 440L708 662", 107))
k("チ", ("M184 248Q530 225 793 123", 104), rail(65, 410, 958),
  "M464 227L584 197V432Q584 761 265 922L180 834Q464 698 464 443Z")
k("ツ", ("M103 217L216 505M395 135L490 429", 110),
  "M785 152L904 184Q845 716 351 921L266 824Q710 648 785 152Z")
k("テ", rail(156, 130, 868), rail(59, 383, 959, 107),
  "M475 449H596Q590 767 290 921L195 833Q467 704 475 449Z")
k("ト", "M270 85H393V319Q637 402 837 513L771 627Q603 523 393 448V861L270 925Z")
k("ナ", rail(69, 323, 959, 110), "M468 78H592V346Q592 729 246 915L153 822Q468 687 468 363Z")
k("ニ", rail(174, 207, 853, 113), rail(70, 689, 956, 114))
k("ヌ", "M144 155H769L843 220Q671 713 165 913L78 816Q531 648 694 263H144Z",
  ("M263 387Q614 538 862 757", 116))
k("ネ", ("M367 72L637 162", 109),
  "M128 258H789L858 336Q560 638 108 785L52 679Q422 562 664 364H128Z",
  "M437 547L554 499V925H437Z", ("M677 571L907 718", 110))
k("ノ", "M695 86L824 127Q691 677 225 921L134 824Q559 622 695 86Z")
k("ハ", "M275 191L397 223Q339 609 160 846L51 775Q215 571 275 191Z",
  "M567 229L681 181Q849 448 953 785L827 835Q739 507 567 229Z")
k("ヒ", "M148 104H268V380Q585 310 817 209L887 319Q585 432 268 495V698L331 761H913"
  "L854 871H274L148 745Z")
k("フ", "M104 164H821L893 234Q802 718 303 914L218 815Q659 660 753 275H104Z")
k("ヘ", "M38 546L308 225Q383 136 474 230L955 707L878 817L396 335L131 638Z")
k("ホ", rail(86, 256, 941), "M441 78H559V811L456 914H318L266 803H441Z",
  ("M290 487Q225 674 95 791M717 483L894 765", 111))
k("マ", "M74 176H842L917 257Q753 521 514 667L427 580Q652 447 748 286H74Z",
  ("M245 471Q520 661 676 868", 117))
k("ミ", ("M200 140L849 284M233 423L773 541M138 710L877 880", 111))
k("ム", "M464 79L590 124L275 740L770 689L806 796L106 874L53 753L140 747Z",
  ("M631 438Q812 630 914 865", 115))
k("メ", "M715 76L839 119Q657 659 163 916L75 821Q535 607 715 76Z",
  ("M214 299Q566 478 829 726", 116))
k("モ", rail(149, 150, 869, 108), rail(76, 404, 950, 106),
  "M337 213H455V712L504 761H871L815 871H450L337 758Z")
k("ヤ", "M35 387L833 217L918 284Q843 490 677 652L575 581Q691 474 754 348L63 503Z",
  ("M277 100L469 910", 117))
k("ユ", "M192 248H721L792 316L705 800H581L665 357H192Z", rail(65, 713, 951, 110))
k("ヨ", "M152 144H780L852 216V866H733V824H132V716H733V531H189V425H733V251H152Z")
k("ラ", rail(183, 122, 852, 104), "M100 368H840L902 428Q797 792 329 932L254 832"
  "Q635 731 755 474H100Z")
k("リ", "M184 126H307V568L184 633Z",
  "M690 86H813V440Q813 794 369 929L288 827Q690 726 690 440Z")
k("ル", "M238 178H356V401Q355 728 136 896L46 811Q238 673 238 401Z",
  "M503 106H622V736Q795 639 876 427L960 528Q864 761 577 896L503 841Z")
k("レ", "M158 112H282V744Q625 641 841 305L914 419Q689 756 239 896L158 830Z")
k("ロ", "M112 162H818L891 235V862H773V810H229V862H112Z"
  "M229 270V700H773V270Z")
k("ワ", "M115 141H820L892 213Q866 728 347 914L263 817Q721 658 761 251H235V520H115Z")
k("ヰ", rail(104, 250, 946), rail(43, 598, 975, 107),
  "M596 72H712V917H596Z M209 301H324V651H209Z")
k("ヱ", "M142 163H821L888 230Q816 387 651 490L581 399Q672 345 734 267H142Z"
  "M421 353H536V789H421Z", rail(64, 728, 956, 108))
k("ヲ", "M134 144H837L899 206Q850 727 336 915L254 819Q707 661 765 248H134Z", rail(155, 392, 798))
k("ン", ("M139 173L407 357", 116),
  "M111 783Q590 705 829 205L922 299Q678 793 177 906Z")
k("ー", rail(64, 428, 960, 112))
k("・", "M391 379H616V526L538 604H391Z")

for small, large in zip("ァィゥェォッャュョヮヵヶ", "アイウエオツヤユヨワカケ"):
    kana[small] = kana[large].transform(.77, 0, 0, .77, 115, 210)

# Leave the upper right clear for the two voice marks, including on フ and ツ.
voiced = join(("M681 65L759 224M837 33L913 187", 83))
semi = join("M674 149Q674 22 803 22Q933 22 933 149Q933 277 803 277Q674 277 674 149Z"
            "M748 149Q748 204 803 204Q859 204 859 149Q859 94 803 94Q748 94 748 149Z")
for plain, marked in zip("カキクケコサシスセソタチツテトハヒフヘホウワヰヱヲ",
                         "ガギグゲゴザジズゼゾダヂヅデドバビブベボヴヷヸヹヺ"):
    # High right stems need a little extra clearance under the dakuten.
    sy, dy = {"ザ": (.75, 235), "ヂ": (.75, 235), "ゾ": (.783, 203), "デ": (.797, 193)}.get(
        marked, (.82, 170))
    base = kana[plain].transform(.94, 0, 0, sy, -5, dy)
    kana[marked] = join(base, voiced)
    assert len(list(kana[marked].contours)) == len(list(base.contours)) + 2, marked
for plain, marked in zip("ハヒフヘホ", "パピプペポ"):
    kana[marked] = join(kana[plain].transform(.91, 0, 0, .75, 0, 239), semi)


def japanese(char, path):
    # 350 above baseline at the centre of the em square. Feature palt
    # only changes widths when the consuming Japanese layout asks for it.
    glyph = path.transform(1, 0, 0, -1, 0, 850)
    art[char] = (1000, glyph)
    left, _, right, _ = glyph.bounds
    spacing[char] = (round(39 - left), round(78 + right - left - 1000))


for char, shape in kana.items():
    japanese(char, shape)


# Additional lettering is only selected on the three Japanese mastheads.
# The dense kanji get narrower strokes and deeper traps than the kana.
def title(char, *parts):
    japanese(char, join(*parts))


title("世", rail(42, 291, 973, 100), ("M206 84V834H934", 111),
      "M150 816H262V910L150 967Z", ("M469 53V604H739V53", 100),
      "M419 554H519V702H419Z M689 554H789V702H689Z")
title("界", ("M161 109H793L837 153V468H161Z M161 287H837 M498 94V462", 88),
      ("M401 458Q290 628 55 674 M600 458Q712 628 945 674", 101),
      ("M338 555Q338 832 119 907M662 555V958", 111))
title("は", "M153 104H275Q174 531 219 684L264 542L318 610L236 896H137"
      "Q52 619 153 104Z",
      "M341 259H616L872 231V341L639 368H341Z",
      ("M660 88L680 703Q681 850 523 850Q381 850 381 736"
       "Q381 629 528 629Q718 629 896 791", 107))
title("、", "M90 621L159 559Q304 648 423 817L329 902Q222 753 90 666Z")
title("欺", rail(42, 144, 518, 86), "M112 48H202V645H112Z M347 48H438V645H347Z",
      ("M152 327H412M152 485H412", 83), rail(28, 595, 569, 87),
      ("M192 750L70 918 M326 748L394 836", 93),
      ("M655 59Q629 292 519 457", 98), "M572 225H918L964 270L887 517L793 482L854 320H572Z",
      ("M697 304V440Q697 770 456 914 M697 440Q720 779 937 911", 102))
title("瞞", ("M93 132H297V760H93Z M97 338H294M97 544H294", 82),
      "M52 744H134V862H52Z", rail(379, 126, 971, 83),
      ("M499 52V320H816V52M658 328V950", 83),
      ("M416 958V470H902V862L856 909H780", 81),
      ("M537 559Q537 731 447 812 M537 559Q540 734 609 791"
       "M779 559Q776 712 709 791 M779 559Q785 737 868 803", 58))
title("て", "M75 166L857 109V225Q696 221 588 284Q394 396 394 562Q394 761 780 793"
      "L723 916Q276 875 276 576Q276 371 467 249L75 284Z")
title("で", art["て"][1].transform(1, 0, 0, -1, 0, 850), ("M664 351L758 522M806 300L902 465", 80))
title("き", ("M145 239Q583 278 840 163M104 452Q589 510 890 366", 101),
      "M387 81L502 56Q562 349 763 591L689 679L515 647L474 555L600 568Q462 347 387 81Z",
      ("M209 602Q69 862 490 862Q650 862 787 831", 107))
title("い", "M81 149H205Q178 740 357 740Q404 740 480 527L569 635"
      "Q480 868 359 868Q51 868 81 149Z",
      "M629 213L744 167Q906 384 945 698L819 749Q788 433 629 213Z")
title("る", "M201 129L724 109L778 190L482 400Q590 374 656 389Q898 423 898 623"
      "Q898 911 482 911Q261 911 261 747Q261 599 427 599Q584 599 633 790"
      "Q780 748 780 631Q780 490 587 490Q373 490 154 687L75 598L578 222"
      "L201 240Z M433 691Q363 691 363 749Q363 821 532 811Q512 691 433 691Z")
title("。", "M76 718Q76 535 258 535Q439 535 439 718Q439 897 258 897"
      "Q76 897 76 718Z M163 718Q163 813 258 813Q352 813 352 718Q352 623 258 623"
      "Q163 623 163 718Z")
title("記", "M102 74H400V155H102Z M103 349H400V429H103Z M103 482H400V562H103Z",
      rail(38, 209, 455, 87), ("M144 658H357V876H144Z", 87), "M101 850H188V954H101Z",
      ("M499 142H841V488 M840 418H552V807Q552 883 624 883H809Q896 883 896 731", 109))
title("録", ("M68 334Q167 240 232 95L390 272", 88), rail(117, 306, 415, 82),
      ("M240 365V837M54 523H390M62 874L388 809", 88), ("M91 616L127 762M390 608L351 720", 70),
      ("M467 119H812V404 M458 269H806 M416 413H960", 88),
      ("M660 423V864L607 917H516 M654 515Q742 757 929 865", 95),
      ("M466 523L544 644M463 852L635 738 M909 515L811 624", 83))
title("の", ("M521 188Q439 767 268 767Q120 767 120 530Q120 373 248 266"
      "Q365 165 532 165Q705 165 799 257Q887 346 887 504Q887 776 553 859", 116))
title("先", ("M263 83Q211 271 95 385", 104), rail(215, 198, 904, 101), rail(42, 444, 987, 104),
      ("M485 51V513 M347 507Q338 830 77 912M626 505V817Q626 892 702 892H835Q902 892 902 738", 112))
title("へ", "M34 545L303 232Q397 128 486 238L693 468L959 713L868 824L618 559"
      "L394 321L131 648Z")
title("を", ("M111 231Q527 259 839 194", 102),
      "M388 62L505 77Q459 259 378 378Q648 294 639 725H529Q540 431 437 456"
      "Q334 458 164 670L73 590Q320 356 388 62Z",
      ("M902 381Q379 558 379 723Q379 852 610 852Q753 852 859 836", 102))
title("辿", ("M124 80L299 201M85 267L255 385", 98),
      ("M48 522H221V783L60 904M220 784Q311 888 486 888H953", 102),
      ("M422 222V700H863V222M644 52V689", 103),
      "M371 687H474V777H371Z M812 687H915V756H812Z")
title("資", ("M104 88L315 143M60 333L305 270", 94),
      ("M515 44Q480 160 377 222", 84),
      "M462 97H911L945 139L849 271L768 239L819 173H462Z",
      ("M639 163Q624 301 365 326M641 191Q699 318 946 338", 85),
      ("M199 450H801V797H199Z M205 567H791 M204 681H791", 75),
      ("M372 827Q255 902 76 932 M626 833L899 938", 80))
title("料", ("M266 58V956 M50 421H447 M250 435Q163 677 57 762M282 478L425 623", 99),
      ("M81 106L136 326M455 108L398 327", 80),
      ("M546 148L652 251M514 370L652 488", 94),
      ("M782 52V956M466 716L962 616", 108))
title("見", ("M207 114H750L795 159V626H207Z M207 288H795 M207 458H795", 96),
      ("M376 629Q353 871 68 914 M608 620V813Q608 894 687 894H834Q904 894 904 742", 106))
title("つ", ("M75 387Q429 251 602 251Q881 251 881 501Q881 778 398 815", 119))
title("け", "M132 105H251Q163 475 215 706L272 559L336 632L236 909H128"
      "Q43 541 132 105Z", "M347 300H599L920 276V388L614 410H347Z",
      ("M691 84L702 478Q710 761 479 885", 117))



# Pair adjustments are deliberately small. No ligature substitution or
# case conversion: selecting and reading the copy uses the original string.
kern = {
    "AV": -84, "AW": -69, "AY": -83, "AT": -62, "TA": -67, "TO": -21,
    "VA": -80, "WA": -64, "YA": -69, "PA": -52, "RA": 12, "LT": -50,
    "LY": -57, "LV": -45, "LA": -11, "Te": -37, "Ta": -40, "To": -38,
    "Wo": -21, "Yo": -42, "Ye": -37, "Ya": -40, "Va": -19, "Vo": -19,
    "FA": -43, "Ty": -26, "RY": -19, "RV": -20, "RT": -12,
}


def build():
    metrics, cmap, outlines = {}, {}, {}
    for char, (advance, path) in art.items():
        name = ".notdef"
        if len(char) == 1:
            name = agl.UV2AGL.get(ord(char), f"uni{ord(char):04X}")
            cmap[ord(char)] = name
        assert name not in outlines
        # Align the Latin measure to the existing compact chapter labels.
        if len(char) == 1 and ord(char) < 0x3000:
            path = path.transform(.955, 0, 0, 1)
            advance = round(advance * .955)
        pen = TTGlyphPen(None)
        simplified = pathops.simplify(path, clockwise=True)
        simplified.draw(pen)
        outlines[name] = pen.glyph()
        metrics[name] = advance, min((x for x, _ in outlines[name].coordinates), default=0)
    builder = FontBuilder(1000, isTTF=True)
    builder.setupGlyphOrder(list(outlines))
    builder.setupCharacterMap(cmap)
    builder.setupGlyf(outlines)
    builder.setupHorizontalMetrics(metrics)
    builder.setupHorizontalHeader(ascent=890, descent=-180, lineGap=0)
    builder.setupNameTable(dict(
        familyName="DW Parallax", styleName="Bold", fullName="DW Parallax Bold",
        uniqueFontIdentifier="DW Parallax Bold 1.000", psName="DWParallax-Bold",
        version="Version 1.000", description="Original headline lettering for Deception World.",
    ))
    builder.setupOS2(version=4, sTypoAscender=890, sTypoDescender=-180, sTypoLineGap=0,
                     usWinAscent=890, usWinDescent=180, usWeightClass=700, fsType=0,
                     sCapHeight=710, sxHeight=533, fsSelection=0x00A0)
    builder.setupPost()
    builder.setupMaxp()
    pairs = "".join(f"pos {a} {b} {n};\n" for (a, b), n in kern.items())
    alt = "".join(f"pos {cmap[ord(c)]} <{x} 0 {w} 0>;\n" for c, (x, w) in spacing.items())
    addOpenTypeFeaturesFromString(builder.font,
        "languagesystem DFLT dflt; languagesystem latn dflt;\n"
        "languagesystem kana dflt; languagesystem hani dflt;\n"
        f"feature kern {{\n{pairs}}} kern;\nfeature palt {{\n{alt}}} palt;")
    builder.font["head"].macStyle = 1
    builder.font["head"].created = builder.font["head"].modified = 3886358400
    builder.font.recalcTimestamp = False
    builder.font.flavor = "woff2"
    buf = BytesIO()
    builder.save(buf)
    return buf.getvalue()


def verify(data):
    font = TTFont(BytesIO(data))
    cmap = font.getBestCmap()
    assert set(cmap) == {ord(k) for k in art if len(k) == 1}
    assert set(range(0x20, 0x7F)) <= set(cmap)
    assert set(map(ord, "世界は、欺瞞でできている。記録の先へ。世界を辿る、資料を見つける。")) <= set(cmap)
    assert set(range(0x30A1, 0x30FD)) <= set(cmap)
    assert len({font["hmtx"][cmap[ord(c)]][0] for c in "0123456789"}) == 1
    for point, name in cmap.items():
        if name == "space":
            continue
        g = font["glyf"][name]
        advance, lsb = font["hmtx"][name]
        assert 0 <= lsb == g.xMin < g.xMax <= advance, (chr(point), g.xMin, g.xMax, lsb)
        assert -180 <= g.yMin < g.yMax <= 890, (chr(point), g.yMin, g.yMax)
        if point >= 0x3000:
            assert advance == 1000, name
    print(f"DW Parallax: {len(cmap)} characters, {len(data)} bytes")


if __name__ == "__main__":
    directory = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parent.parent / "public/fonts"
    output = build()
    verify(output)
    directory.mkdir(parents=True, exist_ok=True)
    (directory / "dw-parallax.woff2").write_bytes(output)
