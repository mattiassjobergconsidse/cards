import type { ReactNode } from "react";
import { href } from "../router";
import { Shell } from "./Shell";

/**
 * Phase 0 placeholder start page: a smoke test of the tokens on the felt.
 * The fanned cards are a temporary sketch; real card art comes from the art
 * pack in Phase 8.
 */
const FAN = [
  { label: "A", suit: "♠", red: false, turn: -14 },
  { label: "7", suit: "♥", red: true, turn: 0 },
  { label: "K", suit: "♦", red: true, turn: 14 },
] as const;

export function HomePage(): ReactNode {
  return (
    <Shell>
      <div className="flex justify-center py-4" aria-hidden="true">
        {FAN.map((c) => (
          <div
            key={c.label}
            className="-mx-3 flex h-36 w-24 origin-bottom flex-col justify-between rounded-xl border border-card-edge bg-card-face p-2 shadow-lg"
            style={{ transform: `rotate(${c.turn}deg)` }}
          >
            <span
              className={`font-ui text-2xl leading-none font-bold ${c.red ? "text-suit-red" : "text-suit-black"}`}
            >
              {c.label}
              <br />
              {c.suit}
            </span>
            <span className={`self-center text-4xl ${c.red ? "text-suit-red" : "text-suit-black"}`}>
              {c.suit}
            </span>
          </div>
        ))}
      </div>

      <section className="rail-panel p-6 text-center">
        <h2 className="m-0 mb-2 font-display text-3xl font-normal">Första spelet: Hollywood</h2>
        <p className="m-0 mb-5 text-lg text-cream-300">
          4–6 spelare, sex omgångar med olika mål. Under uppbyggnad.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <a
            href={href("host")}
            className="rounded-full bg-brass-400 px-6 py-3 font-ui text-lg font-bold text-felt-950 no-underline"
          >
            Skapa spel
          </a>
          <a
            href={href("join")}
            className="rounded-full border-2 border-brass-400 px-6 py-3 font-ui text-lg font-bold text-brass-400 no-underline"
          >
            Gå med i spel
          </a>
        </div>
      </section>
    </Shell>
  );
}
