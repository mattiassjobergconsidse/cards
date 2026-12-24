import type { ReactNode } from "react";
import { useT } from "../i18n";
import { href } from "../router";
import { Shell } from "./Shell";

export function PlaceholderPage({ title, note }: { title: string; note: string }): ReactNode {
  const { t } = useT();
  return (
    <Shell>
      <section className="rail-panel p-6">
        <h2 className="m-0 mb-2 font-display text-3xl font-normal text-cream-100">{title}</h2>
        {note ? <p className="m-0 mb-4 text-lg text-cream-300">{note}</p> : null}
        <a href={href("home")} className="font-ui font-bold text-brass-400">
          {t("app.toHome")}
        </a>
      </section>
    </Shell>
  );
}
