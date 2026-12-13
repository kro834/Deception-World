# DW Relay

Original Latin display lettering for Deception World. The bevelled shoulders
and open counterforms are drawn locally from geometric contours, not copied
from a system font or downloaded asset. The face covers capitals, tabular
digits and common ASCII punctuation. Japanese typography, story art and the
opening sequence are unchanged.

The single WOFF2 is requested on use, without preload or external origin.
It is scoped to the command deck wordmark, titles, plate IDs and frame
numbers, and the World hero's Latin masthead and poster count. No script
loads the font. Very narrow headers retain the existing face to preserve
room for navigation.

The checked-in asset is reproducible using Python 3 with FontTools and
Brotli: `python scripts/build_dw_relay.py public/fonts`. See the script header
for the pinned package versions.
