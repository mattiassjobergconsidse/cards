/** Move one item to another position (seat order drag and up/down buttons). */
export function moved<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  if (from < 0 || from >= next.length) return next;
  const [item] = next.splice(from, 1) as [T];
  next.splice(Math.max(0, Math.min(to, next.length)), 0, item);
  return next;
}

/** Which slot a pointer at `y` falls in, given each row's vertical middle. */
export function slotAt(y: number, middles: readonly number[]): number {
  const i = middles.findIndex((m) => y < m);
  return i === -1 ? middles.length - 1 : i;
}
