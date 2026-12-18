import { describe, expect, it } from "vitest";
import { sameKey } from "../src/shared/secret";

describe("sameKey", () => {
  it("同じ鍵だけを通す", async () => {
    const key = "a".repeat(64);
    expect(await sameKey(key, key)).toBe(true);
    expect(await sameKey(`${key}b`, key)).toBe(false);
    expect(await sameKey("", key)).toBe(false);
    expect(await sameKey("b".repeat(64), key)).toBe(false);
  });
});
