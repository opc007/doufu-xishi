import { describe, expect, it } from "vitest";
import {
  bladeGap,
  challengeCopy,
  comboMultiplier,
  dishesFor,
  finalScore,
  starsFor,
  hardBladePair,
  advanceJumpCharge,
  canJump,
  dishName,
  grazeCharge,
  jumpClearsSlash,
  newlyEarned,
  swipeJumpReady,
  swipeStep,
  JUMP_COOLDOWN,
} from "./rules";

describe("jumpClearsSlash", () => {
  it("lets a high jump clear sweeps only", () => {
    expect(jumpClearsSlash("combo", 0.31)).toBe(true);
    expect(jumpClearsSlash("ult", 0.8)).toBe(true);
    expect(jumpClearsSlash("normal", 0.9)).toBe(false);
  });

  it("does not clear a slash while the tofu is still low", () => {
    expect(jumpClearsSlash("ult", 0.3)).toBe(false);
    expect(jumpClearsSlash("combo", 0)).toBe(false);
  });

  it("still clears a sweep after an earlier jump has already landed", () => {
    const peakDuringWarning = 0.92;
    expect(jumpClearsSlash("ult", peakDuringWarning)).toBe(true);
    expect(jumpClearsSlash("combo", peakDuringWarning)).toBe(true);
    expect(jumpClearsSlash("normal", peakDuringWarning)).toBe(false);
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

describe("rewards and names", () => {
  it("adds half a jump charge after a graze", () => {
    expect(grazeCharge(0.1)).toBeCloseTo(0.6);
    expect(grazeCharge(0.8)).toBe(1);
  });

  it("names the leftover tofu", () => {
    expect(dishName(94, true)).toBe("水灵整豆腐");
    expect(dishName(72, true)).toBe("麻婆小方块");
    expect(dishName(41, true)).toBe("家常碎豆腐");
    expect(dishName(18, true)).toBe("葱花豆腐渣");
    expect(dishName(8, false)).toBe("豆腐汤");
  });

  it("recognizes an upward swipe before the finger lifts", () => {
    expect(swipeJumpReady(4, -48)).toBe(true);
    expect(swipeJumpReady(30, -20)).toBe(false);
  });
});

describe("score and recipes", () => {
  it("raises the multiplier with the dodge streak", () => {
    expect([0, 3, 7, 12].map(comboMultiplier)).toEqual([1, 2, 3, 4]);
  });

  it("pays more for a whole tofu and for hard mode", () => {
    expect(finalScore(500, false, 5, false)).toBe(500);
    expect(finalScore(500, true, 90, false)).toBe(4200);
    expect(finalScore(500, true, 90, true)).toBe(6300);
    expect([starsFor(false, 5), starsFor(true, 20), starsFor(true, 60), starsFor(true, 95)]).toEqual([0, 1, 2, 3]);
  });

  it("adds hidden dishes on top of the main one", () => {
    expect(dishesFor({ won: false, percent: 6, hard: true, cuts: 12, counters: 5 })).toEqual(["soup"]);
    expect(dishesFor({ won: true, percent: 72, hard: true, cuts: 9, counters: 3 })).toEqual(["mapo", "crab", "threads", "stinky"]);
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
    expect(Math.abs(step)).toBeLessThanOrEqual(0.16);
  });

  it("still moves on a short drag", () => {
    expect(swipeStep(12, 280, 2.1)).toBeGreaterThan(0);
  });
});

describe("achievements and share copy", () => {
  it("unlocks the reviewed achievements from one run", () => {
    expect(
      newlyEarned(
        { won: true, percent: 91, bestDodge: 10, bestGraze: 5, ultDodges: 3, counters: 4, dishCount: 8 },
        [],
      ),
    ).toEqual(["perfect", "dodger", "grazer", "ultbuster", "slapper", "gourmet"]);
    expect(
      newlyEarned({ won: true, percent: 11.2, bestDodge: 2, bestGraze: 0, ultDodges: 0, counters: 0, dishCount: 1 }, []),
    ).toEqual(["clutch"]);
  });

  it("writes a challenge line with the remaining tofu", () => {
    expect(challengeCopy(true, 37.8, 300, false)).toContain("只剩下38%");
    expect(challengeCopy(true, 37.8, 300, false)).toContain("你能超过我吗");
  });
});
