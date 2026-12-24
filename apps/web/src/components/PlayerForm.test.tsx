/** The name form: a taken name can't be used. */
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../i18n";
import { PlayerForm } from "./PlayerForm";

afterEach(() => setLanguage("sv"));

describe("PlayerForm", () => {
  it("a taken name (any case) shows an error and blocks joining", () => {
    setLanguage("en");
    const html = renderToStaticMarkup(
      <PlayerForm
        initial={{ name: " ada" }}
        submitLabel="Join"
        takenNames={["Ada"]}
        onSubmit={() => {}}
      />,
    );
    expect(html).toContain("That name is already taken in this game.");
    expect(html).toContain('aria-invalid="true"');
    expect(html).toMatch(/<button type="submit"[^>]*disabled=""/);
  });

  it("a free name can be sent; an empty one can't", () => {
    const free = renderToStaticMarkup(
      <PlayerForm
        initial={{ name: "Bo" }}
        submitLabel="Gå med"
        takenNames={["Ada"]}
        onSubmit={() => {}}
      />,
    );
    expect(free).not.toMatch(/<button type="submit"[^>]*disabled=""/);
    const empty = renderToStaticMarkup(
      <PlayerForm initial={{ name: "  " }} submitLabel="Gå med" onSubmit={() => {}} />,
    );
    expect(empty).toMatch(/<button type="submit"[^>]*disabled=""/);
  });
});
