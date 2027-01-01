import { sharedSession } from "../game/session.js";

export async function prepareScene() {
  return;
}

export function createScene() {
  let app = null;
  let pointerId = 1;

  function toView(p) {
    const w = app.Wview || window.innerWidth;
    const h = app.Hview || window.innerHeight;
    return { x: (p.x / 720) * w, y: (p.y / 1560) * h };
  }

  return {
    mount(hostApp) {
      app = hostApp;
      sharedSession.setFeedMode(false);
      if (app.canvas && app.ctx) sharedSession.attach(app.canvas, app.ctx);
      sharedSession.resize(app.Wview || window.innerWidth, app.Hview || window.innerHeight);
    },
    unmount() {
      sharedSession.pauseIfPlaying();
      app = null;
    },
    onLayout() {
      if (!app) return;
      sharedSession.resize(app.Wview || window.innerWidth, app.Hview || window.innerHeight);
    },
    cancelPress() {},
    update(dt) {
      sharedSession.step(dt);
      return true;
    },
    onPointer(type, p, e) {
      if (!app) return;
      const v = toView(p);
      pointerId = e.pointerId || 1;
      sharedSession.onPointer(type, v.x, v.y, pointerId);
    },
    render() {
      if (!app) return;
      sharedSession.resize(app.Wview || window.innerWidth, app.Hview || window.innerHeight);
      sharedSession.paint(app.safeTop || 0);
    },
  };
}
