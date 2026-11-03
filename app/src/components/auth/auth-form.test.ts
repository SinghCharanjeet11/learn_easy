import { describe, expect, it } from "vitest";

import { safeNextPath } from "./auth-form";

describe("post-login redirect", () => {
  it("only follows same-site relative paths", () => {
    expect(safeNextPath("?next=%2Fnotes")).toBe("/notes");
    expect(safeNextPath("?next=https%3A%2F%2Fevil.example")).toBe("/dashboard");
    expect(safeNextPath("?next=%2F%2Fevil.example")).toBe("/dashboard");
    expect(safeNextPath("?next=%2Flogin")).toBe("/dashboard");
    expect(safeNextPath("")).toBe("/dashboard");
  });
});
