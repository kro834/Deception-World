import type { ReactNode } from "react";

interface Props {
  variant: "illusionculum" | "meta-unitas";
  number?: string;
  children: ReactNode;
}

export function SagaSectionHeading({ variant, number, children }: Props) {
  const skin = variant === "illusionculum" ? "rxs-section-heading ics-heading" : "mus-head";
  return (
    <header className={skin + " rxs-reveal"}>
      {number && (
        <b className="ics-numeral" aria-hidden="true">
          {number}
        </b>
      )}
      {children}
      <i className="rb-ring ring-enter ring-enter-spin ring-bounce" aria-hidden="true">
        <b />
      </i>
    </header>
  );
}
