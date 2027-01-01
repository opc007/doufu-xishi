import { UiEvent } from "./tree.js";
export function dialogs(tree) {
  const queue = [];
  let active = null;
  const node = (tag, text, css) => {
    const n = tree.createNode(tag);
    if (text) n.text = text;
    n.paint.cssText = css;
    return n;
  };
  const advance = () => {
    if (active || !queue.length) return;
    const previousFocus = tree.activeElement,
      item = (active = queue.shift()),
      overlay = node(
        "div",
        "",
        "position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:rgba(20,44,50,.48);padding:20px;box-sizing:border-box;",
      );
    overlay.id = "canvasSystemDialog";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    const panel = node(
      "div",
      "",
      "width:350px;max-width:100%;max-height:80vh;padding:20px;border-radius:18px;border:1px solid #a6bfc1;background:#fcfaf0;box-sizing:border-box;overflow-y:auto;",
    );
    panel.append(
      node(
        "h3",
        item.kind === "select" ? "请选择" : "游戏提示",
        "font:800 17px/1.5 sans-serif;color:#355b68;margin:0 0 12px;",
      ),
    );
    const finish = (value) => {
      overlay.remove();
      if (previousFocus?.isConnected) previousFocus.focus();
      active = null;
      item.resolve(value);
      tree.invalidate();
      advance();
    };
    if (item.kind === "select") {
      const list = node(
        "div",
        "",
        "display:flex;flex-direction:column;gap:8px;",
      );
      for (const option of item.target.options) {
        const b = node(
          "button",
          option.text,
          "min-height:42px;padding:10px;border:1px solid #a6bfc1;border-radius:10px;background:#e6f1ef;font:14px/1.5 sans-serif;",
        );
        b.disabled = option.disabled;
        b.addEventListener("click", () => {
          item.target.value = option.attribs.value ?? option.text;
          item.target.fire(new UiEvent("input"));
          item.target.fire(new UiEvent("change"));
          finish(true);
        });
        list.append(b);
      }
      panel.append(list);
    } else
      panel.append(
        node(
          "p",
          item.message,
          "margin:0 0 18px;font:14px/1.65 sans-serif;color:#355b68;white-space:pre-wrap;",
        ),
      );
    const actions = node(
      "div",
      "",
      "display:flex;gap:10px;justify-content:flex-end;",
    );
    if (item.kind !== "alert") {
      const cancel = node(
        "button",
        "取消",
        "padding:10px 20px;min-height:42px;border:1px solid #a6bfc1;border-radius:10px;background:#e6f1ef;font:14px/1.4 sans-serif;",
      );
      cancel.id = "canvasDialogCancel";
      cancel.addEventListener("click", () => finish(false));
      actions.append(cancel);
    }
    if (item.kind !== "select") {
      const accept = node(
        "button",
        "确定",
        "padding:10px 20px;min-height:42px;border:1px solid #78b4bd;border-radius:10px;background:#cde9ec;font:700 14px/1.4 sans-serif;",
      );
      accept.id = "canvasDialogConfirm";
      accept.addEventListener("click", () => finish(true));
      actions.append(accept);
    }
    panel.append(actions);
    overlay.append(panel);
    tree.body.append(overlay);
    overlay.find("button")?.focus();
    overlay.addEventListener("keydown", (e) => {
      if (e.key === "Escape") finish(false);
    });
    tree.invalidate();
  };
  const open = (kind, message, target) =>
    new Promise((resolve) => {
      queue.push({ kind, message, target, resolve });
      advance();
    });
  return {
    confirm: (message) => open("confirm", message),
    alert: (message) => open("alert", message),
    select: (target) => open("select", "", target),
  };
}
