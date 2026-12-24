/**
 * `pnpm sim --games 1000`: play bot games, check every invariant, print a
 * sanity report. Exits with code 1 on any invariant violation.
 * With `--workers N` the games are split over N processes (same games, same
 * results as one process; only the timing differs).
 */
import { spawn } from "node:child_process";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import {
  formatReport,
  mergeReports,
  overBudget,
  runSimulation,
  type SimReport,
} from "../src/index";
import { parseArgs, type SimArgs, USAGE } from "./args";

/** Timing samples kept per worker report (the JSON would get huge otherwise). */
const MAX_SAMPLES = 50_000;

function thin(values: readonly number[]): number[] {
  if (values.length <= MAX_SAMPLES) return [...values];
  const step = values.length / MAX_SAMPLES;
  return Array.from({ length: MAX_SAMPLES }, (_, i) => values[Math.floor(i * step)] as number);
}

/** Progress goes to stderr: a counting line, or (in a worker) a line every 5 %. */
function simulate(args: SimArgs, progress: "line" | "worker"): SimReport {
  const every = Math.max(1, Math.floor(args.games / 20));
  return runSimulation({
    games: args.games,
    offset: args.offset,
    seed: args.seed,
    game: args.game,
    checkInvariants: args.check,
    checkReplay: args.check,
    fuzzRate: args.fuzz,
    houseRules: args.houseRules,
    ...(args.bots.length > 0 ? { bots: args.bots } : {}),
    ...(args.players.length > 0 ? { playerCounts: args.players } : {}),
    now: () => performance.now(),
    onGame: (run, i) => {
      const done = i + 1 - args.offset;
      if (done % every !== 0 && run.violations.length === 0) return;
      const note = run.violations.length > 0 ? ` (violation in ${run.config.seed})` : "";
      if (progress === "line") process.stderr.write(`\r${done}/${args.games} games${note}   `);
      else process.stderr.write(`worker from game ${args.offset}: ${done}/${args.games}${note}\n`);
    },
  });
}

/** Run one part of the games in a child process; resolves with its report. */
function worker(argv: readonly string[], offset: number, games: number): Promise<SimReport> {
  const script = fileURLToPath(import.meta.url);
  const rest = [...argv];
  const drop = (flag: string) => {
    const i = rest.indexOf(flag);
    if (i >= 0) rest.splice(i, 2);
  };
  drop("--workers");
  drop("--games");
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        ...process.execArgv,
        script,
        ...rest,
        "--games",
        String(games),
        "--offset",
        String(offset),
        "--json",
      ],
      { stdio: ["ignore", "pipe", "inherit"] },
    );
    let out = "";
    child.stdout.on("data", (chunk: Buffer) => {
      out += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", () => {
      try {
        resolve(JSON.parse(out) as SimReport);
      } catch (e) {
        reject(e);
      }
    });
  });
}

async function main(): Promise<number> {
  const argv = process.argv.slice(2);
  let args: SimArgs;
  try {
    args = parseArgs(argv);
  } catch (e) {
    console.error(`${(e as Error).message}\n\n${USAGE}`);
    return 2;
  }
  if (args.help) {
    console.log(USAGE);
    return 0;
  }
  if (args.json) {
    const r = simulate(args, "worker");
    process.stdout.write(
      JSON.stringify({ ...r, applyMs: thin(r.applyMs), gameMs: thin(r.gameMs) }),
    );
    return 0;
  }
  const started = performance.now();
  let report: SimReport;
  if (args.workers > 1) {
    const n = Math.min(args.workers, args.games);
    const parts = Array.from({ length: n }, (_, i) => {
      const from = Math.floor((i * args.games) / n);
      const to = Math.floor(((i + 1) * args.games) / n);
      return worker(argv, args.offset + from, to - from);
    });
    process.stderr.write(`${args.games} games in ${n} processes…\n`);
    report = mergeReports(await Promise.all(parts));
  } else {
    report = simulate(args, "line");
    process.stderr.write("\n");
  }
  console.log(formatReport(report));
  console.log(`\nTotal time: ${((performance.now() - started) / 1000).toFixed(1)} s`);
  if (args.budget) {
    const over = overBudget(report);
    console.log(
      over.length === 0 ? "Performance budget: ✔" : `Performance budget: ✘ ${over.join("; ")}`,
    );
    if (over.length > 0) return 1;
  }
  return report.violationCount === 0 ? 0 : 1;
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (e: unknown) => {
    console.error(e);
    process.exitCode = 2;
  },
);
