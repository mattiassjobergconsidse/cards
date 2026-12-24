/**
 * Small styled building blocks (ported from brew, in the felt-table tokens:
 * panels edged like a table rail, brass accents, buttons ≥ 48 px high).
 * Phase 8 replaces the look; these stay the layout primitives.
 */
import type { ComponentProps, ReactNode } from "react";

type Variant = "primary" | "secondary" | "quiet" | "danger";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-brass-400 text-felt-950 shadow-md hover:bg-brass-300 disabled:opacity-50",
  secondary:
    "border-2 border-brass-400 bg-transparent text-brass-400 hover:bg-brass-400/10 disabled:opacity-50",
  quiet: "bg-transparent text-brass-400 underline underline-offset-4 hover:text-brass-300",
  danger: "bg-transparent text-suit-red underline underline-offset-4",
};

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<"button"> & { variant?: Variant }): ReactNode {
  return (
    <button
      type="button"
      {...props}
      className={`min-h-12 rounded-full px-5 py-2 font-ui text-lg font-bold disabled:cursor-not-allowed ${VARIANTS[variant]} ${className}`}
    />
  );
}

export function Panel({
  title,
  children,
  className = "",
}: {
  title?: ReactNode;
  children: ReactNode;
  className?: string;
}): ReactNode {
  return (
    <section className={`rail-panel p-5 sm:p-6 ${className}`}>
      {title ? (
        <h2 className="m-0 mb-3 font-display text-2xl font-normal text-cream-100">{title}</h2>
      ) : null}
      <div>{children}</div>
    </section>
  );
}

/** Connection dot: green when connected, grey when not. */
export function StatusDot({ online, label }: { online: boolean; label: string }): ReactNode {
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`inline-block h-3 w-3 shrink-0 rounded-full ${online ? "bg-ok-400" : "bg-cream-300/40"}`}
    />
  );
}

export function Notice({
  tone = "info",
  children,
}: {
  tone?: "info" | "warn" | "error";
  children: ReactNode;
}): ReactNode {
  const tones = {
    info: "border-felt-500 bg-felt-700/60 text-cream-100",
    warn: "border-brass-400 bg-brass-700/40 text-cream-100",
    error: "border-suit-red bg-card-face text-card-ink",
  };
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-xl border-2 px-4 py-3 font-ui text-base ${tones[tone]}`}
    >
      {children}
    </div>
  );
}

export const selectClass =
  "min-h-11 rounded-lg border-2 border-rail-700 bg-card-face px-3 font-ui text-base text-card-ink";
export const inputClass =
  "min-h-12 w-full rounded-lg border-2 border-rail-700 bg-card-face px-3 font-ui text-lg text-card-ink";
export const labelClass = "font-ui text-base font-bold text-cream-100";
export const noteClass = "m-0 font-body text-sm text-cream-300";
