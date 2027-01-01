/* Local preview stand-in. Official CLI check replaces this file with the platform SDK. */
(function () {
  if (globalThis.dy && typeof globalThis.dy.deferFeedReady === "function" && globalThis.dy.__official) return;
  const listeners = [];
  let scene = new URLSearchParams(location.search).get("scene") === "detail" ? "detail" : "feed";
  const dy = {
    deferFeedReady() {
      let called = false;
      return function ready() {
        called = true;
      };
    },
    onLifecycleChange(fn) {
      listeners.push(fn);
      fn({ visible: document.visibilityState !== "hidden", scene, type: "show" });
    },
    offLifecycleChange(fn) {
      const i = listeners.indexOf(fn);
      if (i >= 0) listeners.splice(i, 1);
    },
    watchSafeArea(fn) {
      fn(null);
      return { unsubscribe() {}, supportsChanges: false };
    },
    refreshSafeArea() {
      return null;
    },
    enterDetail() {
      scene = "detail";
      listeners.forEach((fn) => fn({ visible: true, scene, type: "scene" }));
      return Promise.resolve();
    },
    exitDetail() {
      scene = "feed";
      listeners.forEach((fn) => fn({ visible: true, scene, type: "scene" }));
      return Promise.resolve();
    },
    async loadArchive() {
      try {
        const text = localStorage.getItem("doufu-xishi-archive");
        return text ? { ok: true, exist: true, data: text } : { ok: true, exist: false };
      } catch {
        return { ok: false, exist: false };
      }
    },
    async saveArchive(text) {
      try {
        localStorage.setItem("doufu-xishi-archive", text);
        return { ok: true };
      } catch (error) {
        return { ok: false, message: String(error) };
      }
    },
    vibrateShort() {},
    loadFont() {
      return null;
    },
    setPreferredFramesPerSecond() {},
  };
  globalThis.dy = dy;
  document.addEventListener("visibilitychange", () => {
    listeners.forEach((fn) =>
      fn({
        visible: document.visibilityState !== "hidden",
        scene,
        type: document.visibilityState === "hidden" ? "hide" : "show",
      }),
    );
  });
})();
