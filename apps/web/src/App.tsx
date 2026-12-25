import { lazy, type ReactNode, Suspense } from "react";
import { type StringKey, useT } from "./i18n";
import { HomePage } from "./pages/HomePage";
import { PlaceholderPage } from "./pages/PlaceholderPage";
import { UpdateNotice } from "./pwa/PwaUi";
import { type Route, useLocation } from "./router";

/** Hosting and joining bring the engine and the network code: loaded when opened. */
const HostPage = lazy(() => import("./pages/HostPage").then((m) => ({ default: m.HostPage })));
const JoinPage = lazy(() => import("./pages/JoinPage").then((m) => ({ default: m.JoinPage })));

/** TV mode: a spectator screen, loaded when opened. */
const TablePage = lazy(() => import("./pages/TablePage").then((m) => ({ default: m.TablePage })));

/** Past games and stats: only loaded when opened. */
const HistoryPage = lazy(() =>
  import("./pages/HistoryPage").then((m) => ({ default: m.HistoryPage })),
);

/** The style gallery: a developer page with every card and table piece, loaded when opened. */
const GalleryPage = lazy(() =>
  import("./pages/GalleryPage").then((m) => ({ default: m.GalleryPage })),
);

/** Pages where switching to a new version can't interrupt a game. */
const SAFE_TO_UPDATE: ReadonlySet<Route> = new Set([
  "home",
  "rules",
  "history",
  "gallery",
  "notFound",
]);

/** Pages that arrive with later phases (the rules screen, Phase 11); anything else is not found. */
const LATER: ReadonlySet<Route> = new Set(["rules"]);

export function App(): ReactNode {
  return (
    <>
      <Page />
      <Updates />
    </>
  );
}

function Updates(): ReactNode {
  return SAFE_TO_UPDATE.has(useLocation().route) ? <UpdateNotice /> : null;
}

function Page(): ReactNode {
  const { route, params } = useLocation();
  const { t } = useT();
  switch (route) {
    case "home":
      return <HomePage params={params} />;
    case "host":
      return (
        <Suspense fallback={null}>
          <HostPage params={params} />
        </Suspense>
      );
    case "join":
      return (
        <Suspense fallback={null}>
          <JoinPage params={params} />
        </Suspense>
      );
    case "table":
      return (
        <Suspense fallback={null}>
          <TablePage params={params} />
        </Suspense>
      );
    case "history":
      return (
        <Suspense fallback={null}>
          <HistoryPage />
        </Suspense>
      );
    case "gallery":
      return (
        <Suspense fallback={null}>
          <GalleryPage />
        </Suspense>
      );
    default: {
      const page = LATER.has(route) ? route : "notFound";
      return (
        <PlaceholderPage
          title={t(`soon.${page}.title` as StringKey)}
          note={t(`soon.${page}.note` as StringKey)}
        />
      );
    }
  }
}
