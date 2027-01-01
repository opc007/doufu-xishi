const $ = (id) => document.getElementById(id);
let token,
  state,
  busy = false,
  selectedCheckpoint,
  frameUrls = [];
const setNotice = (text, error = false) => {
  $("notice").textContent = text;
  $("notice").style.color = error ? "#f2b09a" : "#9eb5b7";
};
async function api(path, data) {
  const response = await fetch(
    "/api/" + path,
    data === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Lab-Token": token },
          body: JSON.stringify(data),
        },
  );
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}
async function updateFrames() {
  const urls = await Promise.all(
    ["reference", "candidate"].map(async (side) => {
      const response = await fetch("/api/frame?side=" + side);
      if (!response.ok) throw new Error((await response.json()).error);
      return URL.createObjectURL(await response.blob());
    }),
  );
  const previous = frameUrls;
  frameUrls = urls;
  ["reference", "candidate"].forEach((side, i) => {
    $(side).src = urls[i];
    $(side).style.display = "block";
  });
  previous.forEach((url) => URL.revokeObjectURL(url));
  $("placeholder").hidden = true;
  $("placeholder").style.display = "none";
}
const percent = (n) => (n * 100).toFixed(3) + "%";
function update(next) {
  state = next;
  if (!state.active) return;
  $("environment").textContent =
    state.clock === "controlled"
      ? "时间受控 · 独立存储"
      : "实时模式 · 独立存储";
  $("size").textContent = state.viewport.width + " × " + state.viewport.height;
  $("timeline").textContent =
    state.steps.length + " 步操作 · " + state.elapsedMs + " ms";
  $("report").hidden = false;
  $("report").href = state.reportUrl;
  const list = $("checkpoints");
  list.className = "";
  list.replaceChildren();
  if (!state.checkpoints.length) {
    list.className = "empty";
    list.textContent = "还没有检查点。完成一次操作后，截取两边的当前画面。";
  }
  state.checkpoints.forEach((c) => {
    const row = document.createElement("div");
    row.className = "checkpoint-row";
    const index = document.createElement("span");
    index.className = "index";
    index.textContent = c.id;
    const title = document.createElement("span");
    title.textContent = c.name;
    const sub = document.createElement("small");
    sub.textContent =
      c.elapsedMs +
      " ms · " +
      (c.stateEqual === null
        ? "业务状态未接入"
        : c.stateEqual
          ? "业务状态一致"
          : "业务状态不同") +
      (c.runtimeErrors ? " · " + c.runtimeErrors + " 条运行异常" : "");
    title.append(sub);
    const score = document.createElement("span");
    score.textContent = percent(c.metrics.diffRatio);
    score.className = c.metrics.passed ? "pass" : "fail";
    const outcome = document.createElement("span");
    outcome.textContent = c.passed ? "通过 ↗" : "待修复 ↗";
    outcome.className = c.passed ? "pass" : "fail";
    row.append(index, title, score, outcome);
    row.onclick = () => showDetail(c);
    list.append(row);
  });
}
async function work(fn, message) {
  if (busy) return;
  busy = true;
  document
    .querySelectorAll("button,input,select")
    .forEach((b) => (b.disabled = true));
  setNotice(message || "正在同步操作与画面…");
  try {
    const result = await fn();
    if (result?.active) update(result);
    if (state?.active) await updateFrames();
    const errors = state?.diagnostics
      ? Object.values(state.diagnostics)
          .flat()
          .filter((d) => d.kind !== "warning").length
      : 0;
    setNotice(
      errors
        ? `操作完成；发现 ${errors} 条运行或资源异常，请在报告中查看。`
        : state?.active
          ? "两边画面已同步。可以继续操作，或截取关键检查点。"
          : "选择页面配置，点击「载入页面」开始。",
      errors > 0,
    );
  } catch (error) {
    setNotice(error.message, true);
  } finally {
    busy = false;
    document
      .querySelectorAll("button,input,select")
      .forEach((b) => (b.disabled = false));
  }
}
const step = (data) => work(() => api("step", data));
$("start").onclick = () =>
  work(
    () => api("start", { config: $("config").value }),
    "正在创建两个隔离浏览器环境并载入资源…",
  );
$("reset").onclick = () =>
  work(() => api("reset", {}), "正在清空存储并重新载入…");
$("wait").onclick = () => step({ type: "wait", ms: 500 });
$("sendText").onclick = () => step({ type: "text", text: $("text").value });
$("sendKey").onclick = () => step({ type: "press", key: $("key").value });
$("checkpoint").onclick = () =>
  step({
    type: "checkpoint",
    name:
      $("checkpointName").value.trim() ||
      `检查点 ${state?.checkpoints.length + 1 || 1}`,
  });
$("export").onclick = () => {
  if (!state?.active) return;
  const blob = new Blob(
    [
      JSON.stringify(
        {
          version: 1,
          name: state.name,
          viewport: {
            width: state.viewport.width,
            height: state.viewport.height,
          },
          steps: state.steps,
        },
        null,
        2,
      ),
    ],
    { type: "application/json" },
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "fidelity-flow.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$("import").onchange = async () => {
  const file = $("import").files[0];
  if (!file) return;
  await work(
    async () => api("replay", JSON.parse(await file.text())),
    "正在从初始状态回放导入路径…",
  );
  $("import").value = "";
};
$("replay").onclick = () => {
  if (!state?.active) return;
  const flow = { version: 1, viewport: state.viewport, steps: state.steps };
  work(() => api("replay", flow), "正在清空存储并从头回放…");
};
let gesture = null;
function position(event) {
  const r = $("reference").getBoundingClientRect();
  return {
    x: Math.max(
      0,
      Math.min(
        state.viewport.width - 0.01,
        ((event.clientX - r.left) / r.width) * state.viewport.width,
      ),
    ),
    y: Math.max(
      0,
      Math.min(
        state.viewport.height - 0.01,
        ((event.clientY - r.top) / r.height) * state.viewport.height,
      ),
    ),
  };
}
$("reference").onpointerdown = (event) => {
  if (busy || !state?.active) return;
  event.preventDefault();
  $("reference").setPointerCapture(event.pointerId);
  gesture = {
    points: [{ ...position(event), dt: 0 }],
    time: performance.now(),
    start: performance.now(),
  };
};
$("reference").onpointermove = (event) => {
  if (!gesture) return;
  const now = performance.now();
  if (now - gesture.time < 16 || gesture.points.length >= 498) return;
  gesture.points.push({
    ...position(event),
    dt: Math.round(now - gesture.time),
  });
  gesture.time = now;
};
$("reference").onpointerup = (event) => {
  if (!gesture) return;
  const last = position(event),
    first = gesture.points[0],
    duration = performance.now() - gesture.start;
  const current = gesture;
  gesture = null;
  if (
    Math.hypot(last.x - first.x, last.y - first.y) < 5 &&
    duration < 400 &&
    current.points.every((p) => Math.hypot(p.x - first.x, p.y - first.y) < 5)
  ) {
    step({ type: "tap", x: last.x, y: last.y, input: $("input").value });
  } else {
    current.points.push({
      ...last,
      dt: Math.round(performance.now() - current.time),
    });
    step({ type: "drag", points: current.points, input: $("input").value });
  }
};
$("reference").onpointercancel = () => {
  gesture = null;
};
let wheel = null,
  wheelTimer;
$("reference").addEventListener(
  "wheel",
  (event) => {
    event.preventDefault();
    if (busy || !state?.active) return;
    const factor =
      event.deltaMode === 1
        ? 16
        : event.deltaMode === 2
          ? state.viewport.height
          : 1;
    wheel = {
      type: "wheel",
      ...position(event),
      deltaX: Math.max(
        -5000,
        Math.min(5000, (wheel?.deltaX || 0) + event.deltaX * factor),
      ),
      deltaY: Math.max(
        -5000,
        Math.min(5000, (wheel?.deltaY || 0) + event.deltaY * factor),
      ),
    };
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => {
      const action = wheel;
      wheel = null;
      step(action);
    }, 100);
  },
  { passive: false },
);
function showDetail(c) {
  selectedCheckpoint = c;
  $("detailTitle").textContent = c.name;
  $("detailMetrics").textContent =
    "差异像素 " +
    percent(c.metrics.diffRatio) +
    " · 差异包围盒 " +
    JSON.stringify(c.metrics.bounds);
  $("detailState").textContent = JSON.stringify(
    {
      reference: c.reference.state,
      candidate: c.candidate.state,
      regions: c.metrics.regions,
    },
    null,
    2,
  );
  showView("heatmap");
  $("detail").showModal();
}
function showView(view) {
  $("detailImage").src =
    `/artifacts/${state.runId}/${selectedCheckpoint.files[view]}`;
}
document
  .querySelectorAll("[data-view]")
  .forEach((b) => (b.onclick = () => showView(b.dataset.view)));
$("closeDetail").onclick = () => $("detail").close();
await work(async () => {
  const initial = await api("bootstrap");
  token = initial.token;
  for (const item of initial.configs) {
    const option = document.createElement("option");
    option.value = item.id;
    option.textContent = item.name;
    $("config").append(option);
  }
  $("config").value =
    initial.configs.find((c) => c.name === initial.status.name)?.id ??
    (initial.configs.some((c) => c.id === "__custom__")
      ? "__custom__"
      : "demo.json");
  return initial.status;
}, "正在连接本机预览环境…");
