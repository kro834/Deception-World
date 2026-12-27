# DW Parallax

The display face pairs diagonal terminals and clipped corners with open
counters. Its Latin capitals sit inside the Japanese line box and its digits
share one advance. Katakana have full-width advances, including the small kana.
The slash in the zero distinguishes a frame number from the letter O.

Two CSS families share the same local WOFF2 file.

- `DW Parallax` covers printable ASCII, ten macron vowels and katakana from
  U+30A1 through U+30FC. Use it for short names and display labels.
- `DW Parallax Title` adds the kanji, hiragana and punctuation of the World,
  Search and Library mastheads. Keep this face on complete phrases. Check
  every character when the wording changes.

Story text, quotes and search result excerpts retain their reading faces. The
cinematic opening loads its own fonts. Both display families use `font-display: swap`
and carry local fallbacks in their stacks.

## Rebuild the type

The artwork lives in `scripts/build_dw_parallax.py`. It draws the contours,
adjusts kerning and validates the encoded glyphs and bounds. From the
repository root, with Python 3.12 in an isolated environment, run

```sh
python3 -m pip install fonttools==4.61.1 Brotli==1.2.1 skia-pathops==0.9.2
python3 scripts/build_dw_parallax.py
node --test scripts/dw-parallax.test.mjs
```

The font is checked in. Normal builds need no Python packages or font downloads.
The separately licensed Japanese reading faces are documented in
`public/fonts/OFL.txt`. After a copy change, `node scripts/build-font-subsets.mjs --extend`
can add missing kanji from the pinned OFL sources while keeping the existing
chunk URLs. The command checks metrics and the encoded character set before
appending chunks. It needs network access for any missing source files.

## Check the rendering

The common harness selects `verify-display-typography` and its WebKit variant
for display font edits. To reproduce the viewport checks against an existing
production preview, set the URL and a private screenshot directory.

```sh
export BASE_URL=http://127.0.0.1:8087
export AUDIT_OUT=/tmp/dw-display
PW_ENGINE=webkit node scripts/verify-display-typography.mjs
PW_ENGINE=chromium node scripts/verify-display-typography.mjs
```

| Profile | CSS viewport | Device scale | Input |
| --- | --- | --- | --- |
| Phone | 440 × 956 | 3 | Mobile touch |
| Phone, landscape (World masthead) | 956 × 440 | 3 | Mobile touch |
| Tablet | 1032 × 1376 | 2 | Mobile touch |
| Desktop | 1736 × 1133 | 2 | Desktop |

The harness runs both engines for each of two groups. `TYPE_PROFILES=phone`
includes landscape at 956 × 440 and the 320px reading flow. `TYPE_PROFILES=wide`
checks tablet and desktop. Omitting the variable runs all profiles.

Each profile first blocks the display file on World. The check measures the
fallback layout, confirms rejection of both faces, then verifies delivery and
line breaks after restoring the file. The title and logo must scale both up
and back down, preserving whole phrases. In phone landscape, Ciel must stay
clickable without covering either title, the lead or the poster controls.
The same page resizes to 844 × 510, where the larger button sits beside
the lead. It must keep the full width of a 4:5 poster clear.

The check reads the story heading at 100%, 150%
and 200% text size after the individual letters reach the heading size.
It checks the accessible name and phrase boundaries and
confirms that the contents and lab links remain under the story heading.
The remaining checks cover Search, Library, a manager name and the seventh
episode. The desktop Library sidebar permits a third line at the existing
word break. The episode lead must stay in its reading face and fit inside
the page.

At 320px, the check taps the Story link in the unfiltered index at its
on-screen center and verifies focus on the destination heading. The Search
heading, result labels, titles, excerpts and highlights grow to twice
their normal size. The result text moves below the artwork when
it needs more width, preserving the link to the matched paragraph. The check
opens the reading room and verifies the punctuation around long equipment
names in Ciel’s portrait notes. It scrolls to both ends of that paragraph
and checks their visibility at double size. In the Library, the work and driver names
break between words at 320px. The driver name fits on a single line at
440px.

Playwright simulates viewport size, density and input. Confirm system text
settings, Safari toolbars, CoreText rasterization and VoiceOver on Apple
hardware separately.
