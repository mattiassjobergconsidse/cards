/** Command-line options for `pnpm sim` (pure, so it can be tested). */
import { BOT_KINDS } from "../src/index";

export interface SimArgs {
  games: number;
  seed: string;
  game: string;
  check: boolean;
  fuzz: number;
  houseRules: "default" | "random";
  /** Bot kinds per seat; empty = all the game has. */
  bots: string[];
  /** Player counts; empty = the game's whole range. */
  players: number[];
  /** Fail (exit 1) when the timing is over the performance budget. */
  budget: boolean;
  /** Split the games over this many worker processes (CLI only). */
  workers: number;
  /** Internal (workers): index of the first game, and print the report as JSON. */
  offset: number;
  json: boolean;
  help: boolean;
}

export const USAGE = `Usage: pnpm sim [options]

  --games N          games to play (default 1000)
  --seed S           simulation seed (default "sim"); same seed, same games
  --game G           game to simulate (default hollywood; ${Object.keys(BOT_KINDS).join(", ")})
  --no-check         skip the per-action invariant checks and replay (timing only)
  --fuzz R           chance 0–1 of a junk action before each real one (default 0)
  --house-rules M    "default" (the game's defaults) or "random" (every house rule random)
  --bots LIST        bot kinds per seat, e.g. normal,easy (default all the game has)
  --players LIST     player counts, e.g. 4,6 (default the game's range)
  --workers N        run in N processes in parallel (default 1)
  --budget           fail if the timing is over the performance budget (use with --no-check)
  --help             show this text`;

/** Parse argv (without "node script"). Throws an Error with a readable message. */
export function parseArgs(argv: readonly string[]): SimArgs {
  const args: SimArgs = {
    games: 1000,
    seed: "sim",
    game: "hollywood",
    check: true,
    fuzz: 0,
    houseRules: "default",
    bots: [],
    players: [],
    budget: false,
    workers: 1,
    offset: 0,
    json: false,
    help: false,
  };
  const rest = argv.filter((a) => a !== "--");
  for (let i = 0; i < rest.length; i++) {
    const flag = rest[i] as string;
    const value = () => {
      const v = rest[++i];
      if (v === undefined) throw new Error(`${flag} needs a value`);
      return v;
    };
    const positive = (name: string) => {
      const n = Number(value());
      if (!Number.isInteger(n) || n < 1) throw new Error(`${name} must be a positive integer`);
      return n;
    };
    switch (flag) {
      case "--games":
        args.games = positive("--games");
        break;
      case "--workers":
        args.workers = positive("--workers");
        break;
      case "--offset": {
        const n = Number(value());
        if (!Number.isInteger(n) || n < 0) throw new Error("--offset must be a whole number");
        args.offset = n;
        break;
      }
      case "--json":
        args.json = true;
        break;
      case "--seed":
        args.seed = value();
        break;
      case "--game": {
        const g = value();
        if (!Object.hasOwn(BOT_KINDS, g)) throw new Error(`no bots for game "${g}"`);
        args.game = g;
        break;
      }
      case "--no-check":
        args.check = false;
        break;
      case "--fuzz": {
        const r = Number(value());
        if (!(r >= 0 && r <= 1)) throw new Error("--fuzz must be between 0 and 1");
        args.fuzz = r;
        break;
      }
      case "--house-rules": {
        const m = value();
        if (m !== "default" && m !== "random")
          throw new Error('--house-rules is "default" or "random"');
        args.houseRules = m;
        break;
      }
      case "--bots":
        args.bots = value().split(",");
        break;
      case "--players": {
        const counts = value().split(",").map(Number);
        if (counts.some((n) => !Number.isInteger(n) || n < 1))
          throw new Error("--players takes player counts");
        args.players = counts;
        break;
      }
      case "--budget":
        args.budget = true;
        break;
      case "--help":
      case "-h":
        args.help = true;
        break;
      default:
        throw new Error(`unknown option ${flag}`);
    }
  }
  const kinds = BOT_KINDS[args.game] ?? [];
  for (const k of args.bots)
    if (!kinds.includes(k)) throw new Error(`unknown bot "${k}" for ${args.game}`);
  return args;
}
