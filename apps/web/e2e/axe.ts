/** Axe-core (WCAG 2 A/AA) on the current page; fails with every violation listed (ported from brew). */
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/**
 * A card control (a card in the hand, a pile, a meld to lay off on) shows a
 * card face: the rank letters drawn on it are part of a picture, not a text
 * label, and its spoken name already names the card in full ("hjärter tre").
 * axe's "label in name" check would want the drawn "3" in the name, so it is
 * skipped for these controls only (they carry `data-card-control`).
 */
function pictureLabel(rule: string, html: string): boolean {
  return rule === "label-content-name-mismatch" && html.includes("data-card-control");
}

export async function scan(page: Page, what: string): Promise<void> {
  // Let entry animations (fades) finish so colours are measured as shown.
  await page.waitForTimeout(700);
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const problems = result.violations
    .map((v) => ({ ...v, nodes: v.nodes.filter((n) => !pictureLabel(v.id, n.html)) }))
    .filter((v) => v.nodes.length > 0)
    .map(
      (v) =>
        `${what}: ${v.id} (${v.impact}) ${v.help} → ${v.nodes
          .slice(0, 3)
          .map(
            (n) =>
              `${n.target.join(" ")} [${(n.failureSummary ?? "").replace(/\s+/g, " ").slice(0, 200)}]`,
          )
          .join(" | ")}`,
    );
  expect(problems, problems.join("\n")).toEqual([]);
}
