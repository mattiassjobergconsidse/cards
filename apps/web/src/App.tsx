import type { ReactNode } from "react";
import { HomePage } from "./pages/HomePage";
import { PlaceholderPage } from "./pages/PlaceholderPage";
import { type Route, useLocation } from "./router";

/**
 * Phase 0: every route but home is a placeholder. The real pages arrive with
 * their phases (lobby 7, table 9–10, TV 10b, rules 11, gallery 8, history 10).
 * UI strings move into the sv/en dictionaries when i18n is ported (Phase 7).
 */
const PLACEHOLDERS: Record<Exclude<Route, "home">, { title: string; note: string }> = {
  host: { title: "Skapa spel", note: "Lobbyn byggs i fas 7." },
  join: { title: "Gå med i spel", note: "Att gå med via QR-kod byggs i fas 7." },
  game: { title: "Spelbordet", note: "Spelbordet byggs i fas 9." },
  table: { title: "TV-läge", note: "TV-läget byggs i fas 10b." },
  rules: { title: "Regler", note: "Reglerna i korthet kommer i fas 11." },
  history: { title: "Historik", note: "Spelhistoriken kommer i fas 10." },
  gallery: { title: "Stilgalleri", note: "Kortens utseende tas fram i fas 8." },
  notFound: { title: "404", note: "Den här sidan finns inte." },
};

export function App(): ReactNode {
  const { route } = useLocation();
  if (route === "home") return <HomePage />;
  const { title, note } = PLACEHOLDERS[route];
  return <PlaceholderPage title={title} note={note} />;
}
