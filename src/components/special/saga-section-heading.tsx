import type { ReactNode } from "react";

interface Props {
  variant: "illusionculum" | "meta-unitas";
  number?: string;
  plate?: "figure" | "helm" | "orb" | "reactor";
  children: ReactNode;
}

export function SagaSectionHeading({ variant, number, plate, children }: Props) {
  const skin = variant === "illusionculum" ? "rxs-section-heading ics-heading" : "mus-head";
  return (
    <header className={skin + " rxs-reveal"}>
      {number && (
        <b className="ics-numeral" aria-hidden="true">
          {number}
        </b>
      )}
      {children}
      {plate && <span className="ics-heading-plate" data-plate={plate} aria-hidden="true" />}
      <i className="rb-ring ring-enter ring-enter-spin ring-bounce" aria-hidden="true">
        <b />
      </i>
    </header>
  );
}
