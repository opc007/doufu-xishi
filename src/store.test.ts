import { afterEach, describe, expect, it, vi } from "vitest";

describe("xiaohongshu storage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("does not read or write localStorage when the client version is unknown", async () => {
    const localStorage = {
      getItem: vi.fn(() => "1"),
      setItem: vi.fn(),
    };
    vi.stubGlobal("localStorage", localStorage);
    vi.stubGlobal("window", { xhs: undefined });
    vi.stubGlobal("__XHS__", true);

    vi.resetModules();
    vi.doMock("./platform", async () => {
      const actual = await vi.importActual<typeof import("./platform")>("./platform");
      return { ...actual, XHS: true };
    });

    const { store } = await import("./store");
    await store.init();
    expect(store.muted()).toBe(false);
    store.setMuted(true);
    expect(store.muted()).toBe(true);
    expect(localStorage.getItem).not.toHaveBeenCalled();
    expect(localStorage.setItem).not.toHaveBeenCalled();
  });
});
