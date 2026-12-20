import { describe, expect, it } from "vitest";
import { BUILD_ID } from "./build";

describe("BUILD_ID", () => {
  it('is a non-empty string ("test" outside a Vite build)', () => {
    expect(BUILD_ID).toBe("test");
  });
});
