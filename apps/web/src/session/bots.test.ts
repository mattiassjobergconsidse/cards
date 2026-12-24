/** Computer players on the host's device: one brain per seat, from @cards/bots. */
import { createGame, legalActions, viewFor } from "@cards/engine";
import { describe, expect, it } from "vitest";
import { REGISTRY } from "../games";
import { computerPlayers } from "./session";

describe("computerPlayers", () => {
  it("picks one of the listed actions from the bot's own view", () => {
    const players = ["p1", "p2", "p3", "p4"].map((id) => ({ id, name: id }));
    const state = createGame(
      { game: "hollywood", players, dealer: "p1", options: { houseRules: {} } },
      REGISTRY,
      "seed",
    );
    const player = state.turn ?? "p2";
    const actions = legalActions(state, player, REGISTRY);
    const move = computerPlayers("ROOM");
    for (const level of ["easy", "normal"] as const) {
      const action = move({
        game: "hollywood",
        view: viewFor(state, player, REGISTRY),
        player,
        level,
        actions,
      });
      expect(action).not.toBeNull();
      expect(actions.some((a) => a.type === action?.type)).toBe(true);
    }
  });
});
