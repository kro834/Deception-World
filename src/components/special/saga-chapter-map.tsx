import type { ReactNode } from "react";

type Chapter = {
  href: string;
  number: string;
  label: string;
  detail?: string;
};

export function SagaChapterMap({
  chapters,
  className,
  id,
  label,
  chapterArtwork,
}: {
  chapters: readonly Chapter[];
  className: string;
  id?: string;
  label: string;
  chapterArtwork?: (chapter: Chapter) => ReactNode;
}) {
  return (
    <nav className={`rxs-chapter-index ${className}`} id={id} aria-label={label}>
      {chapters.map((chapter) => (
        <a key={chapter.href} href={chapter.href}>
          <b aria-hidden="true">{chapter.number}</b>
          <span>{chapter.label}</span>
          {chapter.detail && <em className="visually-hidden">{chapter.detail}</em>}
          <i aria-hidden="true">↗</i>
          {chapterArtwork?.(chapter)}
        </a>
      ))}
    </nav>
  );
}
