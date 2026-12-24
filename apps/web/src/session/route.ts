/**
 * Is a WebRTC connection direct or relayed through TURN? Read from the
 * connection's stats: the selected candidate pair, and whether either end of
 * it is a "relay" candidate.
 */
export type Route = "direct" | "relayed" | "unknown";

interface StatsLike {
  forEach(fn: (report: Record<string, unknown>) => void): void;
}

interface ConnectionLike {
  getStats(): Promise<StatsLike>;
}

function isConnection(pc: unknown): pc is ConnectionLike {
  return (
    typeof pc === "object" && pc !== null && typeof (pc as ConnectionLike).getStats === "function"
  );
}

export async function routeOf(pc: unknown): Promise<Route> {
  if (!isConnection(pc)) return "unknown";
  try {
    const stats = await pc.getStats();
    const reports = new Map<string, Record<string, unknown>>();
    stats.forEach((r) => {
      reports.set(String(r["id"]), r);
    });
    let pair: Record<string, unknown> | undefined;
    // Chrome/Safari: the transport names the selected pair; Firefox: the pair says so itself.
    for (const r of reports.values()) {
      if (r["type"] === "transport" && typeof r["selectedCandidatePairId"] === "string")
        pair = reports.get(r["selectedCandidatePairId"]);
    }
    pair ??= [...reports.values()].find(
      (r) =>
        r["type"] === "candidate-pair" &&
        (r["selected"] === true || (r["nominated"] === true && r["state"] === "succeeded")),
    );
    if (!pair) return "unknown";
    const ends = [pair["localCandidateId"], pair["remoteCandidateId"]].map((id) =>
      reports.get(String(id)),
    );
    if (ends.some((c) => c === undefined)) return "unknown";
    return ends.some((c) => c?.["candidateType"] === "relay") ? "relayed" : "direct";
  } catch {
    return "unknown";
  }
}
