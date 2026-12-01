import { GuardedLink } from "@/components/load-gate";
import type { IllusionculumFormKey } from "@/lib/illusionculum-saga-artwork";
import type { MetaUnitasStageKey } from "@/lib/meta-unitas-saga-artwork";

type Props =
  | { rider: "illusionculum"; form: IllusionculumFormKey }
  | { rider: "meta-unitas"; form: MetaUnitasStageKey };

export function SagaFormLabLink({ rider, form }: Props) {
  return (
    <GuardedLink
      className="saga-form-lab-link"
      to="/transformation-lab"
      assets={[]}
      search={{ rider, form: form === "middle" ? "standard" : form }}
    >
      変身・フォーム研究室へ
    </GuardedLink>
  );
}
