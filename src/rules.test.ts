import { describe, expect, it } from "vitest";
import {
  bladeGap,
  challengeCopy,
  hardBladePair,
  advanceJumpCharge,
  canJump,
  jumpClearsSlash,
  newlyEarned,
  swipeStep,
  JUMP_COOLDOWN,
} from "./rules";

describe("jumpClearsSlash", () => {
  it("lets a high jump clear combo cuts and ultimates only", () => {
    expect(jumpClearsSlash("combo", 0.31)).toBe(true);
    expect(jumpClearsSlash("ult", 0.8)).toBe(true);
    expect(jumpClearsSlash("normal", 0.9)).toBe(false);
  });

  it("does not clear a slash while the tofu is still low", () => {
    expect(jumpClearsSlash("ult", 0.3)).toBe(false);
    expect(jumpClearsSlash("combo", 0)).toBe(false);
  });
});

describe("jump cooldown", () => {
  it("blocks another jump until the charge bar is full", () => {
    expect(canJump(1, false, false)).toBe(true);
    expect(canJump(0.99, false, false)).toBe(false);
    expect(canJump(1, true, false)).toBe(false);
    expect(canJump(1, false, true)).toBe(false);
  });

  it("refills the charge over the cooldown and pauses while airborne", () => {
    expect(advanceJumpCharge(0, JUMP_COOLDOWN, false)).toBe(1);
    expect(advanceJumpCharge(0.2, 0.4, true)).toBe(0.2);
    expect(advanceJumpCharge(0.5, JUMP_COOLDOWN, false)).toBe(1);
  });
});

describe("hardBladePair", () => {
  it("keeps a dodge gap for a full tofu and a shaved tofu", () => {
    for (const half of [0.22, 0.12, 0.05]) {
      for (const through of [-0.6, 0, 0.55]) {
        const [first, second] = hardBladePair(through, half, false);
        expect(bladeGap(first, second, half)).toBeGreaterThan(0.12);
        expect(second).toBeGreaterThanOrEqual(-0.92);
        expect(second).toBeLessThanOrEqual(0.92);
      }
    }
  });
});

describe("swipeStep", () => {
  it("caps a fast swipe so one move cannot cross the board", () => {
    const step = swipeStep(240, 280, 2.1);
    expect(Math.abs(step)).toBeLessThanOrEqual(0.05);
  });

  it("still moves on a short drag", () => {
    expect(swipeStep(12, 280, 2.1)).toBeGreaterThan(0);
  });
});

describe("achievements and share copy", () => {
  it("unlocks the reviewed achievements from one run", () => {
    expect(
      newlyEarned(
        { won: true, percent: 91, bestDodge: 10, bestGraze: 5, ultDodges: 3 },
        [],
      ),
    ).toEqual(["perfect", "dodger", "grazer", "ultbuster"]);
    expect(
      newlyEarned({ won: true, percent: 11.2, bestDodge: 2, bestGraze: 0, ultDodges: 0 }, []),
    ).toEqual(["clutch"]);
  });

  it("writes a challenge line with the remaining tofu", () => {
    expect(challengeCopy(true, 37.8, 300, false)).toContain("只剩下37.8%");
    expect(challengeCopy(true, 37.8, 300, false)).toContain("你能超过我吗");
  });
});
