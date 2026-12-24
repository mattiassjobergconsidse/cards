/**
 * A plain table for games without their own screen yet: the player's legal
 * actions as buttons and any open prompt. Useful for engine checks; Hollywood
 * has `hollywood/HollywoodTable`.
 */
import type { Action, Json } from "@cards/engine";
import type { ClientSnapshot } from "@cards/net";
import type { ReactNode } from "react";
import { Button, Panel } from "../components/ui";
import { useT } from "../i18n";
import { PromptSheet } from "./PromptSheet";

export function GenericTable({
  snap,
  act,
}: {
  snap: ClientSnapshot;
  act: (action: Action) => Promise<string | null>;
}): ReactNode {
  const { t } = useT();
  const me = snap.seat ?? "";
  const prompt = snap.view?.prompts[0];
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 p-3">
      {prompt && snap.view ? (
        <PromptSheet
          prompt={prompt}
          zones={snap.view.zones}
          onAnswer={(answer) =>
            void act({ type: "answerPrompt", player: me, prompt: prompt.id, answer })
          }
        />
      ) : null}
      <Panel title={t("generic.actions")}>
        <div className="flex flex-wrap gap-2">
          {snap.actions.flatMap((a) => {
            if (a.type === "step")
              return (a.payloads ?? [null]).map((p: Json) => (
                <Button
                  key={`${a.name}:${JSON.stringify(p)}`}
                  variant="secondary"
                  onClick={() => void act({ type: "step", player: me, name: a.name, payload: p })}
                >
                  {a.name} {p === null ? "" : JSON.stringify(p)}
                </Button>
              ));
            if (a.type === "react")
              return a.options.map((o) => (
                <Button
                  key={`${a.reaction}:${JSON.stringify(o)}`}
                  variant="secondary"
                  onClick={() =>
                    void act({ type: "react", player: me, reaction: a.reaction, answer: o })
                  }
                >
                  {JSON.stringify(o)}
                </Button>
              ));
            return [];
          })}
        </div>
      </Panel>
    </div>
  );
}
