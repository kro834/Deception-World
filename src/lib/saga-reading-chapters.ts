export type SagaReadingSite = "illusionculum" | "meta-unitas";

interface Chapter {
  hash: string;
  label: string;
  through?: string;
}

export function sagaReadingChapters(site: SagaReadingSite) {
  const illusion = site === "illusionculum";
  const chapters: Chapter[] = [
    {
      hash: "overview",
      label: "概要",
      through: illusion ? "specs comparison" : "specs performance",
    },
    {
      hash: "suitup",
      label: "変身",
      through: illusion ? "illusionculum-assembly-runway" : "meta-unitas-runway",
    },
    { hash: illusion ? "forms" : "stages", label: "形態" },
    { hash: illusion ? "armour" : "armor", label: "装甲" },
    { hash: "arsenal", label: "武装" },
    { hash: "abilities", label: "能力", through: illusion ? "finishers" : "system finishers" },
  ];
  return chapters.map((chapter, index) => ({
    ...chapter,
    number: String(index + 1).padStart(2, "0"),
  }));
}
