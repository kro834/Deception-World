import type { ReactNode } from "react";

export function DreamSectionFold({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <details className="dream-section-fold" data-dream-section-fold={id} suppressHydrationWarning>
      <summary className="dream-annex-heading">
        <h2 id={`${id}-title`}>{title}</h2>
        <i aria-hidden="true" />
      </summary>
      {children}
      <a className="dream-section-fold-return" href={`#${id}`}>
        <span aria-hidden="true">↑</span>
        {title}の先頭へ
      </a>
    </details>
  );
}
