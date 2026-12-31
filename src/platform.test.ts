import { describe, expect, it } from "vitest";
import { getClientVersion, isClientVersionAtLeast, readBuildVersion } from "./platform";

describe("client version", () => {
  it("reads buildVersion and ignores the last three digits", () => {
    expect(readBuildVersion({ miniToolEnv: { buildVersion: 9462004 } })).toBe(9462004);
    expect(getClientVersion(9462004)).toBe(9462);
    expect(isClientVersionAtLeast(9462004, 9460)).toBe(true);
    expect(isClientVersionAtLeast(9459999, 9460)).toBe(false);
  });

  it("treats missing or malformed versions as unknown", () => {
    expect(readBuildVersion(undefined)).toBe(null);
    expect(readBuildVersion({ miniToolEnv: { buildVersion: "abc" } })).toBe(null);
    expect(isClientVersionAtLeast(null, 9460)).toBe(false);
  });
});
