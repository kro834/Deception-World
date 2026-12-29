import assert from "node:assert/strict";
import { worldViewContract, worldArtworkBoundaryContract } from "./helpers/world-view-contract.mjs";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import {
  WORLD_BRIEF,
  WORLD_CAST_ROSTER,
  WORLD_EPISODE_NOTES,
  WORLD_GLOSSARY,
  WORLD_LOCATIONS,
  WORLD_QUOTES,
} from "../src/components/world/world-annex-data.ts";

/* World annex (資料目次, 世界と組織, 人物一覧, エピソードの記録, 用語集,
   名台詞). The additions come from the owner's story source; the existing
   /world page is unchanged apart from the three places that render them. */

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const home = read("src/components/world/world-home.tsx");
// The columns render from their own data module (rx6); the contract reads both.
// 2026-12-23: the World as a wall of pictures (styles-world-wall.css) adds only
// these: the front that holds the title and the first actions together, 01's
// own picture (no text), the OP's still, and the mark on pictures that build.
// Exactly those are taken out here, so every pin below still reads the page.
const stageFront = / {10}<div className="world-stage-front">\n([\s\S]*?)\n {10}<\/div>\n(?= {10}<div className="world-stage-context">)/;
const storyArt = / {10}<div className="story-art" aria-hidden="true">\n {12}<img\n[^<>]*alt=""[^<>]*\/>\n {10}<\/div>\n/;
const opStill = '        still={{ ...posterImage("/poster-card-16.jpeg"), width: 1672, height: 941 }}\n';
const buildMark = /\n +data-build=(?:"gold"|\{i === riderTab \? "ice" : undefined\})(?=\n)/g;
assert.equal(home.split(storyArt).length, 2, "01's picture, once");
assert.equal(home.split(opStill).length, 2, "the OP's still, once");
const wall = home.match(stageFront);
assert.ok(wall, "one front");
const homeBeforeWall = home
  .replace(stageFront, `${wall[1].replace(/^ {2}/gm, "")}\n`)
  .replace(storyArt, "")
  .replace(opStill, "");
assert.equal(homeBeforeWall.match(buildMark)?.length, 2, "the shown rider and the finale");
const homeView = `${homeBeforeWall.replace(buildMark, "")}\n${read("src/components/world/world-columns-data.ts")}`;
const annex = read("src/components/world/world-annex.tsx") + read("src/components/world/world-annex-sections.tsx");
const data = read("src/components/world/world-annex-data.ts");
const route = read("src/routes/world.tsx");
const css = read("src/styles-world-annex.css").replace(/\/\*[\s\S]*?\*\//g, "");

test("world-home preserves its layout and copy outside explicitly approved edits", () => {
  // Reviewed 2026-10-06: the requested rider hold guide and decorative
  // WorldAtmosphere and shared name-break markup, plus the source-led
  // synopsis expansion requested on 2026-10-06. Reviewed 2026-10-09:
  // the owner requested Column 05 and its two control labels. The first
  // four columns are additionally pinned in world-mystery.test.mjs;
  // the follow-up reading edition adds semantic chapters only to Column 05.
  // records, artwork and displayed spelling remain pinned here.
  // Re-pinned in rx6 (merged over 2026-10-09): the columns moved to
  // world-columns-data.ts (same text, Column 05 appended from
  // world-mystery-data.ts) and each column heading gained an id for
  // /world#world-column-NN search links.
  // Owner-approved renewal adds one standalone exploration navigation after contents.
  // Keep the original content/markup pins intact outside that explicit new component.
  assert.match(home, /<WorldContents \/>\s*<WorldExploration \/>/);
  assert.equal((home.match(/<WorldExploration \/>/g) || []).length, 1);
  // Owner (2026-11-20): 残っていた英字ラベルを削除（10-23「セカンダリラベルを置かない」）。
  // The cue names its destination for assistive tech. The OP now follows the
  // hero, while the main story action retains its own destination.
  const scrollCue = '        <a className="scroll-cue" href="#op" aria-label="オープニング">\n';
  assert.equal(homeView.split(scrollCue).length, 2, "the scroll cue, once, without its English words");
  assert.doesNotMatch(home, /SCROLL TO DESCEND/);
  const themeVideo =
    /^ {6}<ThemeVideo\n {8}theme="(op|ed)"\n {8}title="[^"\n]+"\n {8}videoId="[\w-]{11}"\n {6}\/>\n\n/gm;
  const themeVideos = [...homeView.matchAll(themeVideo)];
  assert.deepEqual(themeVideos.map((match) => match[1]), ["op", "ed"]);
  const [[openingTheme], [endingTheme]] = themeVideos;
  assert.match(endingTheme, /videoId="fglwAtunAj4"/);
  assert.ok(
    homeView.includes(`      </section>\n\n${openingTheme}      <section className="story-section" id="story">`),
    "the OP sits between the hero and story",
  );
  assert.ok(
    homeView.includes(`      <WorldAnnexRecords />\n\n${endingTheme}      <section className="finale-section" data-performance-region>`),
    "the ED sits between records and the finale",
  );
  // The original eight-position dial is now in the copy panel, in place
  // of its decorative line. Normalize that slot for the historical pins.
  const ringDial = / {14}\{\/\* The ring system: the eight riders[\s\S]*?\n {14}<\/span>\n/;
  assert.equal(homeView.split(ringDial).length, 2, "the rider ring, once");
  const dialBlock = homeView.match(ringDial)[0];
  assert.match(dialBlock, /className="rider-ring-dial" aria-hidden="true"/);
  assert.doesNotMatch(dialBlock.replace(/\{\/\*[\s\S]*?\*\/\}/, ""), />[^<>{}\s][^<>{}]*</, "the ring carries no text");
  assert.match(dialBlock, /RIDERS\.map\(\(r, i\) =>/);
  assert.match(dialBlock, /\["--ring-turn" as string\]: riderTab/);
  assert.match(dialBlock, /className=\{i === riderTab \? "is-on" : undefined\}/);
  // Owner (2026-12-03): 「案３と案５を実装して」 (案５, 手首で裏返す) — the
  // 六詠 ring's portraits II to VI each gain one rider face after their name
  // (<CastTurnFace member=… />) and the ring gains its turn edges after VI
  // (<CastTurnEdges group="rikuei" />). ゼウス has no rider art and no face.
  // Exactly those six lines are removed here, so every pin below still reads
  // the page as it was; scripts/cast-turn.test.mjs covers the faces.
  const castTurnFace = / {20}<CastTurnFace member="(rex-loi|shuza|lejas|opus|reemu)" \/>\n/g;
  const castTurnEdges = / {18}<CastTurnEdges group="rikuei" \/>\n/;
  assert.deepEqual(
    [...homeView.matchAll(castTurnFace)].map((match) => match[1]),
    ["rex-loi", "shuza", "lejas", "opus", "reemu"],
    "one rider face each for II to VI, in ring order",
  );
  assert.equal(homeView.split(castTurnEdges).length, 2, "the ring's turn edges, once");
  assert.doesNotMatch(homeView, /CastTurnFace member="zeus"/);
  // Owner (2026-12-03): 「案３と案５を実装して」 (案５) — the 六詠 copy keeps
  // the approved picture's phrase lines in WebKit too: the same text, given
  // to <RingCopy> (src/components/turn-card/ring-copy.tsx: <wbr> at its
  // phrase seams, no new text). Exactly that ternary is restored here.
  const ringCopy =
    '              {managerTab === 0 ? (\n' +
    '                <RingCopy text="最上位管理人、六詠。六つの個体記録を照合できます。" />\n' +
    '              ) : managerTab === 1 ? (\n' +
    '                "六詠にも通常の管理人体系にも属さない、ダンテ／ヴァルグの人物資料を閲覧できます。"\n' +
    '              ) : managerTab === 2 ? (\n' +
    '                "物語に関わる、その他の人物資料を閲覧できます。"\n' +
    '              ) : (\n' +
    '                "終の来訪者『犬』の個体記録を閲覧できます。"\n' +
    '              )}\n';
  assert.equal(homeView.split(ringCopy).length, 2, "the 六詠 copy through RingCopy, once");
  // Owner (2026-11-30): 「第五の"犬"シエルを追加して」 — the Dogs tab gains one
  // artwork card for the fifth Dog, after Varg's (his page was then removed
  // whole: the card opens his original form enlarged). Exactly that block is
  // removed here, so every pin below still reads the page as it was.
  const fifthDog = / {18}\{\/\* The fifth Dog \(owner, 2026-11-30\)[\s\S]*?\n {18}<OtherArtworkCard artwork=\{DOG_ARTWORK\} \/>\n/;
  assert.equal(homeView.split(fifthDog).length, 2, "the fifth Dog's card, once");
  const fifthDogBlock = homeView.match(fifthDog)[0];
  assert.match(fifthDogBlock, /<OtherArtworkCard artwork=\{DOG_ARTWORK\} \/>/);
  assert.doesNotMatch(fifthDogBlock, /GuardedLink|\/characters\/ciel/, "a card that opens an image, not a page");
  // In the Dogs tab (panel 3), after Varg's card.
  const dogsPanel = homeView.slice(homeView.indexOf('id="manager-panel-3"'));
  assert.ok(dogsPanel.includes(fifthDogBlock), "the fifth Dog's card is in the Dogs tab");
  const vargAt = dogsPanel.indexOf("<b>ダンテ／ヴァルグ</b>");
  assert.ok(
    vargAt > 0 && vargAt < dogsPanel.indexOf(fifthDogBlock),
    "the fifth Dog's card follows Varg's",
  );
  // The card is the artwork card of other-artwork-card.tsx: FIFTH DOG / 05,
  // 第五の犬・シエル, and the dialog's original-form image.
  const dogArtwork = read("src/components/world/other-artwork-card.tsx");
  const dog = dogArtwork.slice(dogArtwork.indexOf("export const DOG_ARTWORK"));
  assert.match(dog, /codeLabel: "FIFTH DOG \/ 05"/);
  assert.match(dog, /kicker: "第五の犬・シエル"/);
  assert.match(dog, /name: "シエル"/);
  assert.match(dog, /image: "\/character-ciel-dog-20261130\.webp"/);
  assert.match(dog, /imageSrcSet:\s*"[^"]*\/character-ciel-dog-20261130-original\.webp 2048w"/);
  assert.match(dog, /imageAlt: "第五の犬・シエルの本来形態"/);
  const storyNavigation =
    / {8}<div className="world-story-navigation">\n([\s\S]*?)\n {8}<\/div>\n\n/;
  const navigation = homeView.match(storyNavigation);
  assert.ok(navigation, "the navigation block follows the narrative opening");
  assert.match(
    homeView.replace(openingTheme, ""),
    /<\/section>\s*<section className="story-section" id="story">/,
  );
  assert.match(
    navigation[1],
    /<MirageTicker variant="open" records=\{EPISODES.length\} \/>\s*<WorldContents \/>\s*<WorldExploration \/>/,
  );
  assert.ok(homeView.indexOf('className="story-copy"') < navigation.index);
  assert.ok(navigation.index < homeView.indexOf('id="manager-archive"'));
  // Owner (2026-12-01): 「EPごとの特設ページも作成し」 — each episode card gains
  // one link to its feature page (/world/ep/NN), after the pickup button.
  // Exactly that block is removed here, so every pin below still reads the
  // page as it was; scripts/episode-pages.test.mjs covers the link itself.
  const episodePageLink =
    / {16}\{\/\* The episode's feature page \(\/world\/ep\/NN\)[\s\S]*?\n {16}<\/GuardedLink>\n/;
  assert.equal(homeView.split(episodePageLink).length, 2, "the feature-page link, once");
  assert.match(homeView.match(episodePageLink)[0], /to=\{`\/world\/ep\/\$\{ep\.no\}`\}/);
  // EP.07 now has a public synopsis and uses the same selectable rail as EP.01–06.
  assert.doesNotMatch(homeView, /SEALED_EPISODE|episode-card is-sealed/);
  // Ignore only the SSR skip fallback's new attributes on the existing hero
  // target. The actual fallback and focusability are pinned in skip-link-fallback.test.mjs.
  const nativeSkipHero = [
    '      <section',
    '        ref={openingHeroRef}',
    '        className="hero world-artwork-hero"',
    '        id="top" tabIndex={-1} data-skip-native-target=""',
    '        data-performance-region',
    '      >',
  ].join("\n");
  assert.equal(homeView.split(nativeSkipHero).length, 2, "the World hero skip target, once");
  // Restore the approved changes before applying the historical markup pins.
  // The poster readout now docks its image discussion outside the print.
  // Compare the original counter (including all its attributes and content).
  const dockedReadout = /<div className="world-stage-readout">\s*(<output[\s\S]*?<\/output>)\s*<PosterDiscussionSlot \/>\s*<\/div>/;
  assert.equal(homeView.split(dockedReadout).length, 3, "one docked counter");
  // 02 shares only the image delivery attributes with its warm-up. Pin the
  // exact slot, then compare all other markup against the original hashes.
  const riderDelivery = "src={r.img}\n                    {...riderArtCandidates(r.img)}";
  assert.equal(homeView.split(riderDelivery).length, 2, "one rider image delivery slot");
  // Before the other manager groups mount, their placeholder tabs cannot
  // point to absent panels. Account only for those three missing IDREFs,
  // leaving both historical markup hashes and all other attributes intact.
  const placeholderTabs = /id="manager-tab-([123])"\s+type="button"\s+role="tab"\s+tabIndex=\{-1\}\s+aria-selected="false"(?=\s+style=)/g;
  assert.deepEqual([...homeView.matchAll(placeholderTabs)].map((m) => m[1]), ["1", "2", "3"]);
  assert.equal(homeView.split('aria-controls="manager-panel-0"').length, 2);
  // The finale retains the old wide image slot even where the first
  // framed poster is smaller. Pin exactly this delivery-only argument,
  // then compare the markup and copy against both unchanged fingerprints.
  const finaleDelivery = "{...posterImage(WORLD_ENTER_ASSETS[0], WORLD_FINALE_SIZES)}";
  assert.equal(homeView.split(finaleDelivery).length, 2, "one finale slot");
  assert.ok(homeView.includes('className="finale-backdrop" aria-hidden="true">\n            <img\n              ' + finaleDelivery));
  // Only the print's delivery URLs can change on retry. Keep the existing
  // markup pin, with the responsive candidates checked by the browser verifier.
  const posterRetryDelivery = "{...worldPosterImage(art.src, frame.retryAt)}";
  assert.equal(homeView.split(posterRetryDelivery).length, 2, "one World poster delivery slot");
  // The redesigned World adds direct cast links after the story heading and
  // in-place rider browsing. Check those additions before retaining the
  // existing fingerprint for all of the original content and layout.
  const storyPaths = /^ {12}<nav className="world-story-paths"[^\n]*>\n[\s\S]+?^ {12}<\/nav>\n/gm;
  const [castPaths, ...otherStoryPaths] = [...homeView.matchAll(storyPaths)];
  assert.ok(castPaths, "one cast navigation is adjacent to the story heading");
  assert.equal(otherStoryPaths.length, 0);
  assert.ok(homeView.slice(0, castPaths.index).trimEnd().endsWith("</h2>"));
  assert.deepEqual(
    [...castPaths[0].matchAll(/href="(#(?:riders|manager-archive|cast-roster))"/g)].map(([, hash]) => hash),
    ["#riders", "#manager-archive", "#cast-roster"],
  );
  assert.match(castPaths[0], /href="#manager-archive"[\s\S]*setManagerTab\(0\);\s*syncRail\(managerRail.current, 0\);/);
  const riderBrowse = /^ {14}<div className="world-rider-browse"[^\n]*>\n[\s\S]+?^ {14}<\/div>\n/gm;
  const [riderControls, ...otherRiderControls] = [...homeView.matchAll(riderBrowse)];
  assert.ok(riderControls, "one pair of adjacent rider controls");
  assert.equal(otherRiderControls.length, 0);
  assert.match(riderControls[0], /\(\[-1, 1\] as const\)\.map/);
  assert.match(riderControls[0], /\(riderTab \+ step \+ RIDERS.length\) % RIDERS.length/);
  assert.match(riderControls[0], /aria-controls="rider-active-panel"\s+onClick=\{\(\) => selectRider\(target\)\}/);
  const riderLiveHeading = 'aria-label={`仮面ライダー${rider.ja}`} aria-live="polite" aria-atomic="true"';
  assert.equal(homeView.split(riderLiveHeading).length, 2, "the current rider is announced once");
  // Pin both optional breaks in the title, then compare the original
  // characters and every other tag against the unchanged historical view.
  const wrappedTitle = '<i className="mr-redact">欺瞞</i>で<wbr />できて<wbr />いる。';
  assert.equal(homeView.split(wrappedTitle).length, 2, "one title with two phrase boundaries");
  const preservedHomeView = homeView
    .replace(wrappedTitle, wrappedTitle.replaceAll("<wbr />", ""))
    .replace(storyPaths, "")
    .replace(riderBrowse, "")
    .replace(riderLiveHeading, 'aria-label={`仮面ライダー${rider.ja}`}')
    .replace(finaleDelivery, "{...posterImage(WORLD_ENTER_ASSETS[0])}")
    .replace(posterRetryDelivery, "{...posterImage(art.src)}")
    .replace(placeholderTabs, '$&\n          aria-controls="manager-panel-$1"')
    .replace(
      riderDelivery,
      String.raw`src={r.img}
                    srcSet={r.img.replace(/\.jpe?g$/i, ".webp")}
                    sizes="(max-width: 760px) 92vw, (max-width: 1120px) 48vw, 560px"`,
    )
    .replace('import { ThemeVideo } from "@/components/cinematic/theme-video";\n', "")
    .replace(themeVideo, "")
    .replace(nativeSkipHero, nativeSkipHero.replace(' tabIndex={-1} data-skip-native-target=""', ""))
    .replace(dockedReadout, (_match, counter) => counter.replaceAll("\n  ", "\n"))
    .replace('data-failed={brokenPosterKey === frame.key || undefined}', "")
    .replace(storyNavigation, "")
    .replace(
      '      <section className="story-section" id="story">',
      '      <MirageTicker variant="open" records={EPISODES.length} />\n\n' +
        '      <WorldContents />\n      <WorldExploration />\n\n' +
        '      <section className="story-section" id="story">',
    )
    .replace('className="world-section-nav" aria-label="世界の章"', 'aria-label="メインメニュー"')
    .replace(
      /<b className="world-stage-state-label" aria-hidden="true">\s*<span data-inactive=\{shuffling \|\| undefined\}>SHUFFLE POSTER<\/span>\s*<span data-inactive=\{!shuffling \|\| undefined\}>SHUFFLING\.\.\.<\/span>\s*<\/b>/,
      '<b>{shuffling ? "SHUFFLING..." : "SHUFFLE POSTER"}</b>',
    )
    .replace(
      /<b className="world-stage-state-label" aria-hidden="true">\s*<span data-inactive=\{locked \|\| undefined\}>自動切替<\/span>\s*<span data-inactive=\{!locked \|\| undefined\}>固定中<\/span>\s*<\/b>/,
      '<b>{locked ? "固定中" : "自動切替"}</b>',
    )
    .replace(
      ringDial,
      '              <div className="rider-line" aria-hidden="true">\n                <span />\n              </div>\n',
    )
    .replace(fifthDog, "")
    .replace(castTurnFace, "")
    .replace(castTurnEdges, "")
    .replace(
      ringCopy,
      "              {managerTab === 0\n" +
        '                ? "最上位管理人、六詠。六つの個体記録を照合できます。"\n' +
        "                : managerTab === 1\n" +
        '                  ? "六詠にも通常の管理人体系にも属さない、ダンテ／ヴァルグの人物資料を閲覧できます。"\n' +
        "                  : managerTab === 2\n" +
        '                    ? "物語に関わる、その他の人物資料を閲覧できます。"\n' +
        '                    : "終の来訪者『犬』の個体記録を閲覧できます。"}\n',
    )
    .replace(episodePageLink, "")
    // Only the first offscreen portrait's network timing changed.
    .replace(
      'loading={i === riderTab && previousRiderTab !== null ? "eager" : "lazy"}',
      'loading={i === riderTab ? "eager" : "lazy"}',
    )
    .replace("      <WorldExploration />\n", "")
    .replace(
      scrollCue,
      '        <a className="scroll-cue" href="#story">\n          <span>SCROLL TO DESCEND</span>\n',
    );
  assert.deepEqual(worldViewContract(preservedHomeView), {
    // 2026-10-12: three owner-requested EP4 pickups; all other records retained.
    // 2026-10-17: the owner's column 06 『？？？』 (a spoiler warning, the 『犬』
    // dossier behind its plus slider); all other records retained.
    // 2026-10-19: remove 06 from the ordinary columns; preserve it in the RE DIVE book.
    // Owner 2026-10-19: only EP6's title, thumbnail and alt change to 来訪 / ERROR; markup stays pinned.
    // Owner 2026-10-26: EP4 title becomes 癒えぬ傷を負った者共.
    // Owner 2026-10-31: remove FARCE and move 来訪 to EP5; finale is EP6 REXONANCE.
    // Owner 2026-11-01: restore the EP4 rider name to ファルス.
    // 2026-11-28: owner supplied EP5's thumbnail (EP5 art and alt) and EP6 REXONANCE's card (title, art, alt).
    // 2026-12-15: EP7 RAGNAROK uses the supplied jacket and Cipher pickup.
    // 2026-12-20: the owner supplied a new portrait for Saga in Eight Riders.
    // 2026-12-21: new Rexonance High portrait in the episode pickup and its warmup.
    // 2026-12-23: the owner supplied another portrait for Saga.
    // Owner removal: only the seated portrait (poster 18) left the shuffle deck.
    records: "5f733a21e0a53116bb07372643eb23ea6de0d07ca459910c0b8cd76e876d2ea6",
    // rx14 F3/F29: responsive poster and WebP related-image attributes only.
    // The owner's records and exact copy above remain unchanged.
    // Each pickup may now land on its matching form's hash via GuardedLink.
    // 2026-10-17: column 06's slider label and its dialog pane (gate, then dossier).
    // Owner 2026-10-21: Other becomes Dogs; add second Dog Dante/Varg,
    // preserving the related-person cards as a distinct labelled group.
    // Owner supplied Varg's artwork: responsive, uncropped, distinct from Dante.
    // Owner: Dogs is the fourth tab; Related remains the third tab.
    // Owner (2026-10-21): the hero gains an aria-hidden light layer (.zn-hero-light: two streamline trails and a bloom, styles-world-zenith.css); copy and records unchanged.
    // Owner (2026-10-23): the special sites' grammar on /world — the CONTENTS map (chapter headings moved, not reworded), "0N / 06" slate counts, the hero HUD layer, the footer billing and SPECIAL SITES doors, the chapter rail (world-special.tsx); copy and records unchanged.
    // Owner (2026-10-23): 不要なセカンダリラベルを削除（レイアウトで説明） — the chapter map keeps only the chapters' own headings and numerals (no readouts, codes or counts), the slates lose their "0N / 06", the doors their captions, the footer its END OF RECORD endmark and the title stage its SYNC readout.
    // Owner (2026-10-23): 不要なセカンダリラベルを削除（レイアウトで説明） — the UI label layer (hero 02 mark, KEY VISUAL caption, AUTO/LOCKED, faux metadata; chapter captions and English eyebrows; MANAGER ARCHIVE, tab codes, OPEN DOSSIER/ACCESS captions, card codes, English name duplicates, UNRESOLVED; WORLD COLUMN; RIDER / NN and the English name line; EPISODE ARCHIVE, RECORDS FOUND, IDENTIFIED RECORD, the card kicker; the pickups' PICKUP codes and captions; THE WORLD IS WAITING.) is gone; the rider note speaks only while a hold runs.
    // Owner (2026-10-23, ruling): the cards' RELATED / 01·02·05 and SECOND DOG / 02 codes and the archive slots' numbers stay (they pair with the artwork cards' RELATED / 03·04); the column pickup shows its own kicker (data) without the ARCHIVE prefix.
    // Owner (2026-10-30): film composition removes two decorative HUD layers; original copy and records stay.
    // Owner 2026-10-31: original artwork stage replaces the hero composition only.
    // 2026-11-25: focus and retry are scoped to the decoded poster layers.
    // 2026-12-20: remove the pointer overlays and use the plain rail indicator.
    // World poster reel, projected light and decoded frame transition.
    markup: "a3a6728afd96c99fa7d504331d5fe50a2642e5dfde6e1a13060b914b1dd042a6",
  });
  // Hero words retain the baseline; the surrounding controls no longer include the decorative overlay.
  // The new error status is functional copy. All previously visible hero words
  // and every JSX node outside the hero keep their independent pins.
  const posterError = '<span role="status">画像を読み込めませんでした。</span>';
  assert.equal(preservedHomeView.split(posterError).length, 2);
  assert.deepEqual(worldArtworkBoundaryContract(preservedHomeView.replace(posterError, "")), {
    outsideHero: "d7154742016b12921968043890f23d23b5c3e8dc4b5011f6534c963ca6a2323a",
    heroWords: "2f6895ba018c5cf288f07508185eb1498d475b231a0930f85540b12d7f4d2825",
  });
  // The WorldAnnexRiders hook stays where it was (this file is pinned), but
  // renders nothing: 02 RIDERS and 03 RECORDS sit back to back, and the
  // annex follows RECORDS as chapters 04-06. Nothing sits between the column
  // rail and the riders heading (verify-world-reveal presses the rail beside
  // that part-lit heading on a 412px phone).
  assert.match(annex, /export function WorldAnnexRiders\(\)\s*\{\s*return null;/);
  assert.match(home, /<\/section>\s*<\/section>\s*<section className="riders-section"/);
  assert.match(home, /<\/section>\s*<WorldAnnexRiders \/>\s*<section className="records-section"/);
  assert.match(
    homeView.replace(endingTheme, ""),
    /<\/section>\s*<\/section>\s*<WorldAnnexRecords \/>\s*<section className="finale-section"/,
  );
});

test("the annex data is complete", () => {
  assert.deepEqual(
    WORLD_BRIEF.map(({ id }) => id),
    ["rikuei", "kanri", "realms", "code"],
  );
  assert.equal(WORLD_LOCATIONS.length, 6);
  assert.equal(WORLD_CAST_ROSTER.length, 14);
  assert.equal(new Set(WORLD_CAST_ROSTER.map(({ id }) => id)).size, 14);
  for (const entry of WORLD_CAST_ROSTER) {
    assert.ok(entry.name && entry.role && entry.profile.length, entry.id);
    if (entry.to) assert.match(entry.to, /^\/(?:riders|managers|characters)\/[\w-]+$/, entry.id);
  }
  assert.deepEqual(
    WORLD_EPISODE_NOTES.map(({ no, title }) => `${no} ${title}`),
    ["01 HIDE-AND-SEEK", "02 LEGENDS", "03 DECEPTION WORLD", "04 癒えぬ傷を負った者共", "05 来訪", "06 REXONANCE", "07 RAGNAROK"],
  );
  assert.deepEqual(
    WORLD_EPISODE_NOTES.map(({ lines }) => lines.length),
    [3, 3, 5, 3, 3, 0, 0],
  );
  assert.deepEqual(
    WORLD_EPISODE_NOTES.map(({ synopsis }) => synopsis.length),
    [3, 3, 9, 16, 27, 14, 22],
  );
  assert.equal(WORLD_GLOSSARY.length, 16);
  for (const entry of WORLD_GLOSSARY) assert.ok(entry.body.length || entry.said.length, entry.term);
  assert.equal(WORLD_QUOTES.length, 17);
  // In-story text only: no chat handles, no ideographic indent spaces.
  assert.doesNotMatch(data, /@|\u3000/);
  // Conflicting or undecided facts stay out until the owner settles them.
  // November 1 EP4 now explicitly connects 慶弥 and シエル to the Dream story.
  for (const held of [
    "採録制",
    "モスコ",
    "ニヒル",
    "ワンコ",
    "プロヴァンス",
    "冤罪",
  ]) {
    assert.ok(!data.includes(held), held);
  }
});

test("the view contract still detects changes to story data, copy and layout", () => {
  const original = worldViewContract(homeView);
  assert.notEqual(
    worldViewContract(homeView.replace('title: "脚本制と採録制"', 'title: "変更"')).records,
    original.records,
  );
  assert.notEqual(
    worldViewContract(homeView.replace("救うべき世界は、目の前にある。", "変更")).markup,
    original.markup,
  );
  assert.notEqual(
    worldViewContract(homeView.replace('className="riders-section"', 'className="changed"')).markup,
    original.markup,
  );
  assert.deepEqual(
    worldViewContract(homeView.replace("onClick={shufflePoster}", "onClick={revisedHandler}")),
    original,
  );
  assert.notEqual(
    worldViewContract(
      homeView.replace(
        'className="riders-section"',
        'className="riders-section" data-unreviewed-layout="true"',
      ),
    ).markup,
    original.markup,
  );
});

test("each annex is its own section, listed in the contents", () => {
  // The annex now follows 03 RECORDS in chapter order 04-06.
  const ids = ["cast-roster", "world-brief", "episode-notes", "glossary", "quotes"];
  for (const id of ids) {
    assert.match(annex, new RegExp(`<section\\s+id="${id}"\\s+className="world-annex[ "]`), id);
    assert.match(annex, new RegExp(`aria-labelledby="${id}-title"`), id);
  }
  const hrefs = [...annex.matchAll(/href: "#([\w-]+)"/g)].map((match) => match[1]);
  assert.deepEqual(hrefs, ids);
  assert.match(annex, /<nav className="wa-contents" aria-labelledby="wa-contents-title">/);
  // Static documents: the typed reveal and film reveal stay on their blocks.
  assert.doesNotMatch(
    annex,
    /data-text-reveal|data-film-reveal|RevealText|data-performance-region/,
  );
  // The topbar keeps its three chapter links.
  assert.equal(home.match(/<a\s+href="#(?:story|riders|records)"\s+aria-label=/g)?.length, 3);
  assert.match(annex, /aria-label=\{`\$\{entry\.name\}の個別資料を開く`\}/);
});

test("the annex sheet sits before Mirage", () => {
  const links = route.slice(route.search(/stylesheetLinks:\s*\[/));
  const order = [
    "href: worldReDiveCssUrl",
    "href: worldAnnexCssUrl",
    "href: worldMirageCssUrl",
  ].map((needle) => links.indexOf(needle));
  assert.ok(
    order.every((index, i) => index > 0 && (i === 0 || index > order[i - 1])),
    String(order),
  );
});

test("the annex sheet keeps the page rules", () => {
  for (const size of css.matchAll(/font-size:\s*([^;]+);/g)) {
    const minimum = size[1].match(/^clamp\(([\d.]+)px/)?.[1] ?? size[1].match(/^([\d.]+)px$/)?.[1];
    assert.ok(minimum != null && Number(minimum) >= 12, size[1]);
  }
  assert.doesNotMatch(css, /animation|@keyframes|view-timeline|scroll-timeline|transition/);
  assert.doesNotMatch(css, /touch-action:|overscroll-behavior:|backdrop-filter:|!important/);
  assert.match(css, /@media \(forced-colors: active\)[\s\S]*-webkit-text-fill-color: CanvasText;/);
  assert.match(
    css,
    /\.wa-contents a:focus-visible,\s*\.site-shell\.film-edition\.mirage-edition \.wa-open:focus-visible \{\s*outline: 2px solid var\(--mr-focus\);/,
  );
  assert.match(
    css,
    /\.wa-contents a,\s*\.site-shell\.film-edition\.mirage-edition \.wa-open \{[^}]*min-height: 44px;/,
  );
  const selectors = [...css.matchAll(/(?:^|[{};])\s*([^{};@\s][^{};]*)\{/g)]
    .map((match) => match[1].trim())
    .filter((selector) => !/^(?:from|to|\d+%)$/.test(selector));
  for (const group of selectors) {
    // Split on top-level commas only (not those inside :is()).
    for (const part of group.split(/,\s*(?![^()]*\))/)) {
      assert.match(
        part,
        /^(?:html\[data-world-effects="economy"\]\s+)?\.site-shell\.film-edition\.mirage-edition\b/,
        part,
      );
    }
  }
});

test("the annex presentation: chapter openers, portraits, disclosures, the quote rail", () => {
  // Chapter openers are a still clone, never the choreographed class.
  assert.doesNotMatch(annex, /className="section-index"/);
  // Every image is decorative and lazy.
  const imgs = [...annex.matchAll(/<img\b[\s\S]*?\/>/g)].map((match) => match[0]);
  assert.ok(imgs.length >= 4, String(imgs.length));
  for (const img of imgs) {
    assert.match(img, /alt=""/, img);
    assert.match(img, /loading="lazy"/, img);
  }
  // Portrait and episode art: existing site files only.
  const paths = [...annex.matchAll(/"(\/[\w-]+\.(?:jpe?g|webp|png))"/g)].map((match) => match[1]);
  assert.ok(paths.length >= 13, String(paths.length));
  for (const path of paths) {
    assert.ok(existsSync(new URL(`../public${path}`, import.meta.url)), path);
  }
  for (const key of ["rex-loi", "reemu", "shuza"]) {
    assert.ok(existsSync(new URL(`../public/manager-${key}-thumb.jpeg`, import.meta.url)), key);
  }
  // 2026-09-30: the rail is a keyboard stop only while it scrolls (below
  // 700px); the still desktop list is no longer an empty Tab stop.
  assert.match(
    annex,
    /<div\s+ref=\{railRef\}\s+className="wa-quote-rail"\s+role="region"\s+tabIndex=\{scrolls \? 0 : undefined\}\s+aria-labelledby="quotes-title"\s+id="world-quotes-rail"/,
  );
  assert.match(annex, /setScrolls\(rail\.scrollWidth > rail\.clientWidth \+ 1\)/);
  assert.match(annex, /const \[scrolls, setScrolls\] = useState\(true\);/);
  assert.match(css, /scroll-margin-top: calc\(\s*var\(--film-topbar-height/);
  assert.match(css, /summary:focus-visible \{\s*outline: 2px solid var\(--mr-focus\);/);
  // REALMS documents keep the office as their accessible name (it was the
  // old section's aria-label), and no heading sits inside a summary.
  assert.match(
    annex,
    /<details key=\{doc\.office\} className="wa-doc" aria-label=\{doc\.office\}>/,
  );
  assert.doesNotMatch(annex, /<summary>\s*<h\d/);
  // An opened profile takes the next row; dense packing closes the cell it left.
  assert.match(css, /\.wa-roster \{[^}]*grid-auto-flow: row dense;/);
});

test("the PROFILE switch reads as a control and stays under the finger", () => {
  // Native disclosure and its naming stay as they were (find-in-page opens it).
  assert.match(
    annex,
    /<details className="wa-profile" onToggle=\{keepProfileInPlace\}>\s*<summary onClick=\{noteProfileTop\}>\s*<span className="wa-sr">\{entry\.name\}<\/span> <span lang="en">PROFILE<\/span>\s*<\/summary>/,
  );
  // Opening moves the tile to the next row: the summary's top is noted on
  // click and restored with an instant scroll (no smooth scroll, no motion),
  // only after a click, and never above the topbar (its scroll-margin-top).
  assert.match(
    annex,
    /profileTops\.set\(event\.currentTarget, event\.currentTarget\.getBoundingClientRect\(\)\.top\)/,
  );
  assert.match(annex, /if \(!summary \|\| before === undefined\) return;/);
  assert.match(annex, /window\.scrollBy\(\{ top: shift, behavior: "instant" \}\)/);
  assert.match(annex, /getComputedStyle\(summary\)\.scrollMarginTop/);
  // The disclosure retains a 44px hit area and a reversed open chevron.
  // CLOSE is generated with an empty alt so the accessible name stays
  // "<name> PROFILE"; its quiet reading row is distinct from the file exit.
  assert.match(
    css,
    /\.wa-profile > summary,\s*\.site-shell\.film-edition\.mirage-edition \.wa-doc > summary \{[^}]*min-height: 44px;/,
  );
  assert.match(css, /\.wa-profile\[open\] > summary::before,[^{]*\{[^}]*rotate: -135deg;/);
  assert.match(
    css,
    /@container \(min-width: 196px\) \{[^}]*content: "CLOSE" \/ "";[^}]*font-size: 12px;/,
  );
  assert.match(
    css,
    /@media \(forced-colors: active\)[\s\S]*\.wa-profile\[open\] > summary::after,[^{]*\{\s*background: Highlight;/,
  );
});
