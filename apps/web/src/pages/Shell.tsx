import type { ReactNode } from "react";
import { href } from "../router";

/** Page frame: the title over the felt, content in a panel. */
export function Shell({ children }: { children: ReactNode }): ReactNode {
  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col px-4 pt-8 pb-12">
      <header className="mb-6 text-center">
        <a href={href("home")} className="no-underline">
          <h1 className="m-0 font-display text-6xl font-bold tracking-wide text-brass-400 sm:text-7xl">
            Kort
          </h1>
        </a>
        <p className="mt-1 text-lg text-cream-300 italic">Kortspel med vänner, runt samma bord</p>
      </header>
      <main className="flex flex-col gap-5">{children}</main>
    </div>
  );
}
