"""Subset a pinned OFL source supplied by build-font-subsets.mjs --extend."""
from io import BytesIO
from pathlib import Path
import sys

from fontTools import subset
from fontTools.ttLib import TTFont


source, slug, chars = sys.argv[1:]
font = TTFont(source, recalcTimestamp=False)
directory = Path(__file__).resolve().parents[2] / "public/fonts/subsets"
base = TTFont(next(directory.glob(f"{slug}.0.*.woff2")))


def metrics(face):
    return (
        face["name"].getDebugName(1), face["name"].getDebugName(5),
        face["head"].unitsPerEm, face["OS/2"].usWeightClass,
        face["hhea"].ascent, face["hhea"].descent, face["hhea"].lineGap,
        face["OS/2"].sTypoAscender, face["OS/2"].sTypoDescender,
        [(a.axisTag, a.minValue, a.defaultValue, a.maxValue) for a in face["fvar"].axes]
        if "fvar" in face else [],
    )


opts = subset.Options()
opts.layout_features = ["*"]
opts.name_IDs += [13, 14]  # Keep the OFL notice and URL.
opts.hinting = False
cutter = subset.Subsetter(options=opts)
cutter.populate(text=chars)
cutter.subset(font)
font.flavor = "woff2"
out = BytesIO()
font.save(out)

# Google CSS ranges sometimes include code points the font does not contain.
# Check the compressed file's real mapping, not just the requested characters.
result = TTFont(BytesIO(out.getvalue()))
if metrics(result) != metrics(base):
    raise ValueError(f"{slug}: the supplemental font does not match the base face")
if set(result.getBestCmap()) != set(map(ord, chars)):
    raise ValueError(f"{slug}: missing or unexpected glyphs in WOFF2")
sys.stdout.buffer.write(out.getvalue())
