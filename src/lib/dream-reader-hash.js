export function parseDreamReaderHash(hash) {
  const match = /^#dream-case-([0-6])-paragraph-([1-9]\d{0,2})$/.exec(hash || "");
  return match ? { caseNo: match[1], paragraph: Number(match[2]) } : null;
}
