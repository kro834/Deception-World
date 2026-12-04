// Reads the person ↔ rider pairs of the cast turn (手首で裏返す, owner
// 2026-12-03) out of the site's own records with the TypeScript AST, so the
// generated table (src/lib/cast-side-pairs.generated.ts) never holds a hand
// copy. Only static literals are read; anything else throws, so a record
// that stops being a literal fails the generator instead of drifting.
import { readFileSync } from "node:fs";
import ts from "typescript";

const root = new URL("../../", import.meta.url);
export const read = (path) => readFileSync(new URL(path, root), "utf8");

const parse = (path) =>
  ts.createSourceFile(path, read(path), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

const fail = (path, what) => {
  throw new Error(`cast-side sources: ${path}: ${what} is not a static literal`);
};

/** A literal expression as a plain value; null for anything that is not one. */
function literal(node) {
  if (!node) return null;
  if (ts.isAsExpression(node) || ts.isSatisfiesExpression?.(node) || ts.isParenthesizedExpression(node))
    return literal(node.expression);
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (ts.isArrayLiteralExpression(node)) return node.elements.map((item) => literal(item));
  if (ts.isObjectLiteralExpression(node)) {
    const out = {};
    for (const property of node.properties) {
      if (!ts.isPropertyAssignment(property)) continue;
      const key = property.name.getText().replace(/^["']|["']$/g, "");
      out[key] = literal(property.initializer);
    }
    return out;
  }
  return null;
}

function walk(node, visit) {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
}

function exportedConst(file, name) {
  let found = null;
  walk(file, (node) => {
    if (found || !ts.isVariableDeclaration(node) || node.name.getText() !== name) return;
    found = node.initializer;
  });
  return found;
}

function jsxElements(file, tag) {
  const out = [];
  walk(file, (node) => {
    if ((ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) && node.tagName.getText() === tag)
      out.push(node);
  });
  return out;
}

function jsxAttribute(element, name) {
  const attribute = element.attributes.properties.find(
    (item) => ts.isJsxAttribute(item) && item.name.getText() === name,
  );
  if (!attribute || !attribute.initializer) return undefined;
  const init = attribute.initializer;
  if (ts.isStringLiteral(init)) return { node: init, value: init.text };
  if (ts.isJsxExpression(init)) return { node: init.expression, value: literal(init.expression) };
  return undefined;
}

const text = (value, path, what) => {
  if (typeof value !== "string" || !value) fail(path, what);
  return value;
};

const MANAGER_STUB = "src/components/world/manager-stub.tsx";
const LEJAS_PAGE = "src/components/world/lejas-page.tsx";
const RIDER_PAGE = "src/components/world/rider-page.tsx";
export const EPISODE_PAGES_DATA = "src/components/world/episode-pages-data.ts";

/** The 六詠 in ring order (II to VI). ゼウス (I) has no rider and never turns. */
export const RING_ORDER = ["rex-loi", "shuza", "lejas", "opus", "reemu"];
const MANAGER_CONSTS = { "rex-loi": "REX_LOI", shuza: "SHUZA", opus: "OPUS", reemu: "REEMU" };

function managerFromStub(file, key) {
  const node = exportedConst(file, MANAGER_CONSTS[key]);
  const record = literal(node);
  if (!record || typeof record !== "object") fail(MANAGER_STUB, MANAGER_CONSTS[key]);
  const where = `${MANAGER_CONSTS[key]}`;
  if (record.id !== key) fail(MANAGER_STUB, `${where}.id`);
  const rider = record.rider;
  if (!rider || typeof rider !== "object") fail(MANAGER_STUB, `${where}.rider`);
  return {
    person: text(record.name, MANAGER_STUB, `${where}.name`),
    personImg: text(record.image, MANAGER_STUB, `${where}.image`),
    personPos: text(record.pos, MANAGER_STUB, `${where}.pos`),
    riderName: text(rider.name, MANAGER_STUB, `${where}.rider.name`),
    riderPrefix: rider.prefix == null ? "仮面ライダー" : text(rider.prefix, MANAGER_STUB, `${where}.rider.prefix`),
    riderImg: text(rider.img, MANAGER_STUB, `${where}.rider.img`),
    riderPos: text(rider.pos, MANAGER_STUB, `${where}.rider.pos`),
    route: `/managers/${key}`,
  };
}

function lejasFromPage(file) {
  const reader = jsxElements(file, "DossierReader")[0];
  if (!reader) fail(LEJAS_PAGE, "<DossierReader>");
  const person = text(jsxAttribute(reader, "name")?.value, LEJAS_PAGE, "<DossierReader name>");
  const hero = jsxElements(file, "img").find((element) => jsxAttribute(element, "ref")?.node?.getText() === "wideRef");
  if (!hero) fail(LEJAS_PAGE, "<img ref={wideRef}>");
  const personImg = text(jsxAttribute(hero, "src")?.value, LEJAS_PAGE, "hero src");
  const personPos = text(jsxAttribute(hero, "style")?.value?.objectPosition, LEJAS_PAGE, "hero objectPosition");
  const pickup = jsxElements(file, "FormPickup")[0];
  if (!pickup) fail(LEJAS_PAGE, "<FormPickup>");
  const rider = jsxAttribute(pickup, "rider")?.value;
  if (!rider || typeof rider !== "object") fail(LEJAS_PAGE, "<FormPickup rider>");
  return {
    person,
    personImg,
    personPos,
    riderName: text(rider.name, LEJAS_PAGE, "rider.name"),
    riderPrefix: rider.prefix == null ? "仮面ライダー" : text(rider.prefix, LEJAS_PAGE, "rider.prefix"),
    riderImg: text(rider.img, LEJAS_PAGE, "rider.img"),
    riderPos: text(rider.pos, LEJAS_PAGE, "rider.pos"),
    route: "/managers/lejas",
  };
}

export function readManagers() {
  const stub = parse(MANAGER_STUB);
  const lejas = parse(LEJAS_PAGE);
  const out = {};
  for (const key of RING_ORDER) out[key] = key === "lejas" ? lejasFromPage(lejas) : managerFromStub(stub, key);
  // ゼウス stays out: no rider record, so no second side.
  const zeus = literal(exportedConst(stub, "ZEUS"));
  if (zeus?.rider) throw new Error("cast-side sources: ZEUS gained a rider; review the ring before turning it");
  return out;
}

export function readRiders() {
  const file = parse(RIDER_PAGE);
  const list = literal(exportedConst(file, "RIDER_DOSSIERS"));
  if (!Array.isArray(list) || !list.length) fail(RIDER_PAGE, "RIDER_DOSSIERS");
  const out = {};
  for (const rider of list) {
    const id = text(rider?.id, RIDER_PAGE, "RIDER_DOSSIERS[].id");
    const where = `RIDER_DOSSIERS[${id}]`;
    out[id] = {
      person: text(rider.civilian?.name, RIDER_PAGE, `${where}.civilian.name`),
      personImg: text(rider.civilianImg, RIDER_PAGE, `${where}.civilianImg`),
      personPos: text(rider.civilianPos, RIDER_PAGE, `${where}.civilianPos`),
      riderName: text(rider.ja, RIDER_PAGE, `${where}.ja`),
      riderImg: text(rider.img, RIDER_PAGE, `${where}.img`),
      riderPos: text(rider.pos, RIDER_PAGE, `${where}.pos`),
      // forms[].img in order (never partner forms, nightmares or specials),
      // with the flag rider-page's pickupForms reads for the saga file. A
      // file whose forms are not a literal list (ヴァンダール borrows
      // REX_LOI.rider) gets null: its cards turn only on the file's own art.
      forms: Array.isArray(rider.forms)
        ? rider.forms.map((form, index) => ({
            img: text(form?.img, RIDER_PAGE, `${where}.forms[${index}].img`),
            ...(form.featuredPickup === true ? { featured: true } : {}),
          }))
        : null,
      route: `/riders/${id}`,
    };
  }
  return out;
}

/** The EP feature pages' 登場キャラクター rows, in page order (for tests). */
export function readEpisodeCast() {
  const file = parse(EPISODE_PAGES_DATA);
  const records = exportedConst(file, "EPISODE_PAGE_RECORDS");
  if (!records || !ts.isArrayLiteralExpression(ts.isAsExpression(records) ? records.expression : records))
    fail(EPISODE_PAGES_DATA, "EPISODE_PAGE_RECORDS");
  const list = ts.isAsExpression(records) ? records.expression : records;
  const rows = [];
  for (const record of list.elements) {
    if (!ts.isObjectLiteralExpression(record)) continue;
    const no = literal(record.properties.find((item) => item.name?.getText() === "no")?.initializer);
    const cast = record.properties.find((item) => item.name?.getText() === "cast");
    if (!cast || !ts.isArrayLiteralExpression(cast.initializer)) continue;
    for (const member of cast.initializer.elements) {
      const row = literal(member);
      rows.push({
        no,
        label: row.label,
        src: row.src,
        pos: row.pos,
        ...(row.to ? { to: row.to } : {}),
        ...(row.hash ? { hash: row.hash } : {}),
      });
    }
  }
  return rows;
}
