import { sharedSession } from "../game/session.js";

const TAP_SLOP = 22;
const TAP_TIME = 750;

export function createScene() {
  let app = null;
  let press = null;

  return {
    mount(hostApp) {
      app = hostApp;
      press = null;
      sharedSession.setFeedMode(true, () => {});
      if (app.canvas && app.ctx) sharedSession.attach(app.canvas, app.ctx);
      sharedSession.resize(app.Wview || window.innerWidth, app.Hview || window.innerHeight);
    },
    unmount() {
      sharedSession.setFeedMode(false);
      press = null;
      app = null;
    },
    onLayout() {
      if (!app) return;
      sharedSession.resize(app.Wview || window.innerWidth, app.Hview || window.innerHeight);
    },
    cancelPress() {
      press = null;
    },
    update(dt) {
      sharedSession.step(dt);
      return true;
    },
    onPointer(type, p, e) {
      if (!app) return;
      const x = (p.x / 720) * (app.Wview || window.innerWidth);
      const y = (p.y / 1560) * (app.Hview || window.innerHeight);
      // Feed 只用独立单击：滑动超过阈值就取消，不触发拖动。
      if (type === "pointerdown") {
        press = { id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp, moved: false, px: x, py: y };
        return;
      }
      if (!press || e.pointerId !== press.id) return;
      if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) > TAP_SLOP) press.moved = true;
      let action;
      if (type === "pointerup" && !press.moved && e.timeStamp - press.time <= TAP_TIME) {
        sharedSession.onPointer("pointerup", press.px, press.py, 1);
        const hits = sharedSession.hits();
        const hit = [...hits].reverse().find((h) => press.px >= h.x && press.px <= h.x + h.w && press.py >= h.y && press.py <= h.y + h.h);
        if (hit?.id === "enter-detail") action = "enter-detail";
      }
      if (type === "pointerup" || type === "pointercancel") press = null;
      return action;
    },
    render() {
      if (!app) return;
      sharedSession.resize(app.Wview || window.innerWidth, app.Hview || window.innerHeight);
      sharedSession.paint(app.safeTop || 0);
    },
  };
}
