/**
 * Any prompt a game raises (PLAN.md Phase 9: "a prompt sheet for any
 * remaining prompt kinds"), drawn generically: choose one, a number, cards
 * or a zone, or confirm. Hollywood raises none; later games will.
 */
import { asFace } from "@cards/cardlib";
import type { Json, Prompt, PromptAnswer, ZoneView } from "@cards/engine";
import { type ReactNode, useState } from "react";
import { Card } from "../cards/Card";
import { cardName } from "../cards/names";
import { Button } from "../components/ui";
import { useT } from "../i18n";

const label = (j: Json): string =>
  typeof j === "string" || typeof j === "number" ? String(j) : JSON.stringify(j);

export function PromptSheet({
  prompt,
  zones,
  onAnswer,
}: {
  prompt: Prompt;
  zones: Readonly<Record<string, ZoneView>>;
  onAnswer: (answer: PromptAnswer) => void;
}): ReactNode {
  const { t } = useT();
  const [picked, setPicked] = useState<string[]>([]);
  const [n, setN] = useState(prompt.kind === "chooseNumber" ? prompt.min : 0);
  const faceOf = (id: string) => {
    for (const z of Object.values(zones))
      for (const c of z.cards) if (c?.id === id) return asFace(c.face);
    return null;
  };
  let body: ReactNode;
  switch (prompt.kind) {
    case "chooseOne":
      body = prompt.options.map((o) => (
        <Button key={JSON.stringify(o)} variant="secondary" onClick={() => onAnswer(o)}>
          {label(o)}
        </Button>
      ));
      break;
    case "confirm":
      body = <Button onClick={() => onAnswer(true)}>{t("prompt.confirm")}</Button>;
      break;
    case "chooseNumber":
      body = (
        <>
          <input
            type="number"
            aria-label={t("prompt.title")}
            min={prompt.min}
            max={prompt.max}
            value={n}
            onChange={(e) => setN(Number(e.target.value))}
            className="min-h-11 w-24 rounded-lg border-2 border-rail-700 bg-card-face px-2 text-card-ink"
          />
          <Button onClick={() => onAnswer(n)}>{t("prompt.confirm")}</Button>
        </>
      );
      break;
    case "chooseZone":
      body = prompt.zones.map((z) => (
        <Button key={z} variant="secondary" onClick={() => onAnswer(z)}>
          {z}
        </Button>
      ));
      break;
    case "chooseCards":
      body = (
        <>
          {prompt.cards.map((id) => {
            const on = picked.includes(id);
            return (
              <button
                data-card-control
                key={id}
                type="button"
                aria-pressed={on}
                aria-label={(() => {
                  const face = faceOf(id);
                  return face ? cardName(t, face) : t("card.back");
                })()}
                className="border-0 bg-transparent p-0"
                onClick={() => setPicked((p) => (on ? p.filter((x) => x !== id) : [...p, id]))}
              >
                <Card face={faceOf(id)} size={48} selected={on} decorative />
              </button>
            );
          })}
          <Button
            disabled={picked.length < prompt.min || picked.length > prompt.max}
            onClick={() => onAnswer(picked)}
          >
            {t("prompt.confirm")}
          </Button>
        </>
      );
      break;
  }
  return (
    <section
      aria-label={t("prompt.title")}
      data-testid="prompt"
      className="rail-panel flex flex-col gap-2 p-3"
    >
      <h2 className="m-0 font-display text-xl font-normal text-cream-100">{t("prompt.title")}</h2>
      <div className="flex flex-wrap items-center gap-2">{body}</div>
    </section>
  );
}
