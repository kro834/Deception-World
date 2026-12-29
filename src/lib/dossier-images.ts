import { rexonanceImage } from "./rexonance-images.ts";
import { CIEL_PORTRAIT_SIZES, PORTRAIT_THUMBNAILS } from "./thumbnail-images.ts";

// Shared delivery choice for navigation warmup and visible image elements.
export const dossierImageSources = [
  "/civilian-yuma-20260826.jpeg",
  "/civilian-bell-20260826.jpeg",
  "/civilian-lore.jpeg",
  "/civilian-vandal.jpeg",
  "/civilian-leddic.jpeg",
  "/civilian-argenome.jpeg",
  "/civilian-cipher.jpeg",
  "/episode-01-hide-and-seek.jpeg",
  "/episode-02-legends.jpeg",
  "/episode-03-deception-world.jpeg",
  "/episode-04-kill.jpeg",
  "/episode-05-farce.jpeg",
  // The Saga file's nightmare pickup (and its Final Stage card): 721 KB as
  // supplied, for a card that stays under 600 px.
  "/nightmare-machiavel-gore.jpeg",
  "/rider-profile-saga.jpeg",
  "/rider-profile-realm.jpeg",
  "/rider-profile-lore.jpeg",
  "/rider-profile-vandal.jpeg",
  "/rider-profile-leddic.jpeg",
  "/rider-profile-argenome.jpeg",
  "/rider-profile-over-zeztz.jpeg",
  "/rider-over-zeztz-explom-20261019-v2.jpeg",
  "/overzetts-custom-20261024/rider-over-zeztz-custom.jpeg",
  "/overzetts-custom-20261024/rider-over-zeztz-custom-action.jpeg",
  "/rider-leddic-ishihen.jpeg",
  "/rider-leddic-hoko.jpeg",
  "/rider-leddic-rekka-20260829.jpeg",
  "/rider-leddic-kemonohen-9237.jpeg",
  "/rider-cipher.jpeg",
  "/rider-cipher-blacksite.jpeg",
  // The owner's two pictures of サイファー ラグナロク and its ガン・ユニファイド
  // (2026-12-04; 23-24 MB PNGs at 4096 x 6144 as supplied), kept at
  // 1280 x 1920: the record's figure is 356 px wide on a phone, 1068 px at 3x.
  "/rider-cipher-ragnarok.jpeg",
  "/rider-cipher-ragnarok-gun-unified.jpeg",
  "/rider-vandal-20260826.jpeg",
  // The 六詠 riders' and Realm's Earth/Moon form pickups (their files, the
  // World's episode pickups and their warm-ups): 451-761 KB as supplied.
  "/manager-shuza-rider.jpeg",
  "/manager-lejas-rider.jpeg",
  "/manager-opus-rider.jpeg",
  "/manager-reemu-rider.jpeg",
  "/rider-realm-earth.jpeg",
  "/rider-realm-moon.jpeg",
  "/character-luna-thumb.jpeg",
  "/character-terra-thumb.jpeg",
  "/dream-chapter-ciel.jpeg",
  "/dream-chapter-keiya.jpeg",
  "/dream-chapter-keiya-awakened.jpeg",
  "/dream-chapter-kaisaku.jpeg",
  "/dream-chapter-nihil.jpeg",
  "/dream-chapter-lord-knight.jpeg",
  "/dream-chapter-lord-chaos.jpeg",
  "/dream-chapter-lord-chaos-spec.jpeg",
  "/dream-chapter-dread.jpeg",
  "/dream-chapter-lupin.jpeg",
  // The Saga file's ULTRA step in the record's gallery and the Rexonance
  // record's five armaments (214-426 KB as supplied): WebP delivery like
  // the other form art (2026-10-21).
  "/saga-extreme-ultra-20261006.jpeg",
  "/weapon-realm-slayer-mark-vi.jpeg",
  "/weapon-realm-slayer-mark-xiv.jpeg",
  "/weapon-axis-raker-mark-vii-arcs.jpeg",
  "/weapon-axis-raker-mark-vii-launcher.jpeg",
  "/weapon-unite-edge-lancer.jpeg",
  // The owner's 『テルサークセイバー』 (2026-12-04, 228 KB as supplied): the
  // S-Quasar record and the Rexonance armaments, delivered the same way.
  "/weapon-telsark-saber.jpeg",
  // The owner's 『ユナイトエッジ・マークⅡ＆Ⅲ（ソード／ランサーモード）』, the two
  // modes (2026-12-04, 2.0-2.1 MB PNGs as supplied).
  "/weapon-unite-edge-mk2-3-sword.png",
  "/weapon-unite-edge-mk2-3-lancer.png",
] as const;
const sources = new Set<string>(dossierImageSources);
// レジャス's page draws its own two-layer hero (lejas-page.tsx, a 72 KB WebP):
// its warm-up keeps asking for that one file.
const managerWebp = new Set(["/manager-lejas.jpeg"]);

type HeroVariant = { path: string; width: number; build?: boolean };
type HeroImage = { source: string; variants: HeroVariant[]; aspect: number; sizes?: string };

// The rider dossier's compact opening portrait and the orbit's decorative
// form preview are not the full pictures in the identity and form records.
// Keep each artwork's canonical src and full delivery candidate; only these
// two small surfaces and their navigation warmups ask for the smaller files.
export const RIDER_PORTRAIT_IMAGES: Record<string, Pick<HeroImage, "source" | "variants">> = {};
for (const key of [
  "/civilian-yuma-20260826.jpeg",
  "/civilian-bell-20260826.jpeg",
  "/civilian-lore.jpeg",
  "/civilian-leddic.jpeg",
  "/civilian-argenome.jpeg",
  "/character-james-20260829.webp",
]) {
  const { source, variants } = PORTRAIT_THUMBNAILS[key];
  RIDER_PORTRAIT_IMAGES[source] = { source, variants };
}
for (const [source, full, width] of [
  ["/civilian-cipher.jpeg", "/civilian-cipher-delivery.webp", 960],
  ["/rider-cipher.jpeg", "/rider-cipher-delivery.webp", 1024],
  ["/rider-profile-leddic.jpeg", "/rider-profile-leddic-delivery.webp", 1200],
  ["/rider-profile-realm.jpeg", "/rider-profile-realm-delivery.webp", 1221],
  ["/saga-extreme-middle-20261006.jpeg", "/saga-extreme-middle-20261006.webp", 1023],
] as const) {
  RIDER_PORTRAIT_IMAGES[source] = {
    source,
    variants: [
      { path: full.replace(/\.webp$/, "-640.webp"), width: 640, build: true },
      { path: full, width },
    ],
  };
}

// Match the person in the ring (styles-people-plate.css): the slot is the
// figure's width at each width of the window. The ring clears the picture on
// every side, so the figure is the stage less its buttons. The seven civilian
// pictures stop at 240px (900-1100px, 3x screens) and at 360px (1280-1599px,
// 2x screens), where a smaller file than the full one still covers them;
// サイファー's, 640 wide, at 213px and 320px. These two stand here for all
// seven: from them the others pick their 720. From 1600px the figure grows to
// the source's own width.
export const RIDER_CIVILIAN_SIZES =
  "(max-width: 560px) min(240px, calc(100vw - 140px)), (min-width: 1600px) and (min-height: 540px) min(544px, calc(40vw - 156px)), (min-width: 1280px) and (min-height: 540px) 320px, (min-width: 1101px) and (min-height: 540px) calc(40vw - 156px), (min-width: 1100px) and (min-height: 540px) 213px, (min-width: 900px) and (min-height: 600px) and (orientation: landscape) 213px, 360px";
// The form in the ring and the same picture at the end of the file (the door
// to 変身記録) are one file and one string: the door is close enough to the first
// screen to be read with it, and two strings would send the picture twice. The
// door is the larger of the two: as high as the window less its header, and on a
// phone as wide as the screen. 320px there: a 3x phone reads the full file for
// both, a 2x phone stays with the 640.
export const RIDER_PORTRAIT_SIZES =
  "(max-width: 560px) 320px, (min-width: 1100px) and (min-height: 540px) max(412px, calc(68vh - 52px)), (min-width: 900px) and (min-height: 600px) and (orientation: landscape) 412px, 384px";

export function riderPortraitImage(source: string): { srcSet?: string; sizes?: string } {
  // James's navigation and cast tile name the WebP, his file the supplied JPG.
  const path = source.split("?")[0];
  const picture = RIDER_PORTRAIT_IMAGES[PORTRAIT_THUMBNAILS[path]?.source ?? path];
  if (!picture) return {};
  const civilian =
    picture.source.startsWith("/civilian-") || picture.source === "/character-james-20260829.jpg";
  return {
    srcSet: picture.variants.map(({ path, width }) => `${path} ${width}w`).join(", "),
    sizes: civilian ? RIDER_CIVILIAN_SIZES : RIDER_PORTRAIT_SIZES,
  };
}

// The character files' hero portraits (five managers, テラ and ルナ) loaded
// their full delivery file at every size (up to 362 KB for a 517 px frame).
// They gain a 720 px candidate (テラ and ルナ reuse the cast wall's 360 and
// 720 px files); the full file stays the largest, except テラ's, whose
// supplied JPEG (1470 px) is wider than its old delivery file. Keyed by the
// URL the page and its navigation warm-ups (MANAGER_ASSETS, dossier-nav, the
// World's cards) name.
const managerHero = (stem: string, width: number, height: number): HeroImage => ({
  source: `${stem}.jpeg`,
  variants: [
    { path: `${stem}-720.webp`, width: 720, build: true },
    { path: `${stem}.webp`, width },
  ],
  aspect: width / height,
});
const portraitHero = (full: string, height: number): HeroImage => {
  const set = PORTRAIT_THUMBNAILS[full];
  // The aspect is the full delivery file's (its height is given), even when a
  // wider step drawn from the supplied file follows it.
  const width = (set.variants.find((variant) => variant.path === full) ?? set.variants[0]).width;
  const aspect = width / height;
  return {
    source: set.source,
    variants: set.variants.map(({ path, width: size }) => ({ path, width: size })),
    aspect,
    // Bound the phone slot by the ring's --d1-room-w (styles-people-plate.css).
    sizes: `(max-width: 560px) min(240px, calc(100vw - 144px)), ${dossierHeroSizes(aspect)}`,
  };
};
export const DOSSIER_HERO_IMAGES: Record<string, HeroImage> = {
  "/manager-zeus-detail.jpeg": managerHero("/manager-zeus-detail", 1080, 1350),
  "/manager-opus.jpeg": managerHero("/manager-opus", 1080, 1435),
  "/manager-rex-loi.jpeg": managerHero("/manager-rex-loi", 1024, 1536),
  "/manager-shuza.jpeg": managerHero("/manager-shuza", 1050, 1498),
  "/manager-reemu.jpeg": managerHero("/manager-reemu", 941, 1672),
  "/character-luna.jpeg": portraitHero("/character-luna.webp", 1800),
  "/character-terra.jpeg": portraitHero("/character-terra.webp", 1431),
};

// The hero frame (the STAGE dossier, re-measured 2026-10-15 at 320-2560 x
// 390-1366 px): the screen's width on phones, about 54vh tall; on the split
// stage (1100 px and up and 540 px tall, or a landscape 900 px and 600 px
// tall) min(46vw, 820px) wide by 100vh - 76px; otherwise a stacked frame 0.92
// as wide as tall, at most 353 px or 49vh. The old 517 px desktop frame is
// 662 px at 1440 x 900 and 820 px at 1920 x 1080, where a 1x screen took the
// 720 px file. It crops with object-fit: cover, so a portrait narrower than
// the frame needs the frame's height times its aspect. Phones ask for 92vw
// (within the site's 0.9 rule), so a 2x phone keeps the 720 px file and a 3x
// phone the full one, as before.
export function dossierHeroSizes(aspect: number) {
  const a = +aspect.toFixed(3);
  const split = `max(min(46vw, 820px), calc((100vh - 76px) * ${a}))`;
  return `(max-width: 760px) max(92vw, ${+(55 * a).toFixed(1)}vh), (min-width: 1100px) and (min-height: 540px) ${split}, (min-width: 900px) and (min-height: 600px) and (orientation: landscape) ${split}, min(100vw, max(353px, 49vh))`;
}

// The Rexonance pickup card on the Saga and シエル files loads eagerly, and
// its record opens from the same file: 382 KB as supplied. The card, the
// record and the gate's warm-up ask with the special site's candidates and
// the card's sizes, so each device fetches one file. The STAGE card's figure
// is min(stage width, 0.8 x stage height) (styles-stage-dossier.css): the
// screen's width on phones, up to 699 px on portrait tablets (0.8 x 64svh),
// then min(46vw, 0.8 x (100svh - header)), 659 px at 1440 x 900. The old
// 46vw/570 px cap had a 2x iPad portrait take the 960 px step for a 699 px
// figure.
const FORM_PICKUP_IMAGES = new Set(["/rider-rexonance-saga-pickup-20261221.webp"]);
export const FORM_PICKUP_SIZES =
  "(max-width: 760px) 100vw, (orientation: portrait) min(100vw, 720px), min(46vw, 820px, 80vh)";
export function formPickupImage(source: string): { srcSet?: string; sizes?: string } {
  if (!FORM_PICKUP_IMAGES.has(source)) return {};
  return { srcSet: rexonanceImage(source).srcSet, sizes: FORM_PICKUP_SIZES };
}

export function dossierImage(source: string): { srcSet?: string; sizes?: string } {
  const path = source.split("?")[0];
  if (sources.has(path)) return { srcSet: path.replace(/\.(?:jpeg|png)$/, "-delivery.webp") };
  if (managerWebp.has(path)) return { srcSet: path.replace(/\.jpeg$/, ".webp") };
  const hero = DOSSIER_HERO_IMAGES[path];
  if (hero) {
    return {
      srcSet: hero.variants.map(({ path: file, width }) => `${file} ${width}w`).join(", "),
      sizes: hero.sizes ?? dossierHeroSizes(hero.aspect),
    };
  }
  // Partner/related slots. The rider portraits are selected separately above.
  const portrait =
    path === "/civilian-naikami-chigiri.jpeg" || path === "/character-yoake-mamori.jpeg"
      ? PORTRAIT_THUMBNAILS[path]
      : undefined;
  if (portrait)
    return {
      srcSet: portrait.variants.map(({ path: file, width }) => `${file} ${width}w`).join(", "),
      sizes: CIEL_PORTRAIT_SIZES,
    };
  if (path === "/saga-extreme-middle-20261006.jpeg") {
    return { srcSet: "/saga-extreme-middle-20261006.webp" };
  }
  // 刂フォーム's existing delivery WebP (975b4832) is 750 x 1125 rather than the
  // 1024 x 1536 JPEG's full resolution; dossierImageSources stays 1:1.
  if (path === "/rider-leddic-rittou.jpeg") {
    return { srcSet: "/rider-leddic-rittou-delivery.webp" };
  }
  return {};
}
