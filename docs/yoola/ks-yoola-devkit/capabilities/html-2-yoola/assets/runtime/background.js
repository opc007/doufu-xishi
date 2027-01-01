import { affine } from './matrix.js';
export function splitLayers(text) {
  const result = [];
  let depth = 0,
    quote = "",
    at = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === quote && text[i - 1] !== "\\") quote = "";
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && !depth) {
      result.push(text.slice(at, i).trim());
      at = i + 1;
    }
  }
  result.push(text.slice(at).trim());
  return result;
}
export function gradient(ctx, layer, w, h, px) {
  const start = layer.indexOf("("),
    args = splitLayers(layer.slice(start + 1, -1));
  let direction = "180deg",
    length = h,
    paint;
  if (layer.includes("radial")) {
    if (/^(ellipse|circle|at|closest|farthest)/.test(args[0]))
      direction = args.shift();
    else direction = "ellipse at center";
    const pos = direction.match(/at\s+(.*)/)?.[1]?.split(/\s+/) ?? [
      "50%",
      "50%",
    ];
    const coord = (v, n) =>
      v === "center"
        ? n / 2
        : v === "left" || v === "top"
          ? 0
          : v === "right" || v === "bottom"
            ? n
            : px(v, n);
    const x = coord(pos[0], w),
      y = coord(pos[1] ?? "50%", h);
    length = Math.hypot(Math.max(x, w - x), Math.max(y, h - y));
    paint = ctx.createRadialGradient(x, y, 0, x, y, length);
  } else {
    if (/^(to |[-\d.]+(?:deg|turn|rad))/.test(args[0]))
      direction = args.shift();
    let angle = (parseFloat(direction) * Math.PI) / 180;
    if (direction.includes("turn")) angle = parseFloat(direction) * Math.PI * 2;
    if (direction.includes("rad") && !direction.includes("grad"))
      angle = parseFloat(direction);
    if (direction.startsWith("to ")) {
      const right = direction.includes("right"),
        left = direction.includes("left"),
        top = direction.includes("top"),
        bottom = direction.includes("bottom");
      angle = Math.atan2(right ? 1 : left ? -1 : 0, top ? 1 : bottom ? -1 : 0);
    }
    const dx = Math.sin(angle),
      dy = -Math.cos(angle);
    length = Math.abs(w * dx) + Math.abs(h * dy);
    paint = ctx.createLinearGradient(
      w / 2 - (dx * length) / 2,
      h / 2 - (dy * length) / 2,
      w / 2 + (dx * length) / 2,
      h / 2 + (dy * length) / 2,
    );
  }
  const stops = args.flatMap((arg) => {
    const m = arg.match(/^((?:rgba?|hsla?)\([^)]*\)|#[a-f\d]+|[a-z]+)(.*)$/i);
    if (!m) return [];
    const positions = m[2].trim().split(/\s+/).filter(Boolean);
    return positions.length
      ? positions.map((p) => ({
          color: m[1],
          position: px(p, length) / length,
        }))
      : [{ color: m[1], position: NaN }];
  });
  if (!stops.length) return null;
  if (!Number.isFinite(stops[0].position)) stops[0].position = 0;
  if (!Number.isFinite(stops.at(-1).position)) stops.at(-1).position = 1;
  let last = 0;
  for (let i = 1; i < stops.length; i++)
    if (Number.isFinite(stops[i].position)) {
      const from = stops[last].position,
        to = Math.max(from, stops[i].position);
      for (let j = last + 1; j < i; j++)
        stops[j].position = from + ((to - from) * (j - last)) / (i - last);
      stops[i].position = to;
      last = i;
    }
  for (let i = 0; i < stops.length; i++) {
    const stop = stops[i];
    let color = stop.color;
    if (color === "transparent") {
      const neighbor =
        stops.slice(i + 1).find((s) => s.color !== "transparent") ??
        stops
          .slice(0, i)
          .reverse()
          .find((s) => s.color !== "transparent");
      if (neighbor) {
        ctx.save();
        ctx.fillStyle = neighbor.color;
        const normalized = String(ctx.fillStyle);
        ctx.restore();
        const rgb = normalized.match(/[\d.]+/g);
        if (normalized.startsWith("#")) {
          const h = normalized.slice(1);
          const hex =
            h.length === 3
              ? h
                  .split("")
                  .map((c) => c + c)
                  .join("")
              : h;
          color =
            "rgba(" +
            [0, 2, 4].map((n) => parseInt(hex.slice(n, n + 2), 16)).join(",") +
            ",0)";
        } else if (rgb?.length >= 3)
          color = "rgba(" + rgb.slice(0, 3).join(",") + ",0)";
      }
    }
    try {
      paint.addColorStop(Math.max(0, Math.min(1, stop.position)), color);
    } catch {}
  }
  return paint;
}
export function transform(ctx, value, w, h, px) {
  ctx.transform(...affine(value,w,h,px));
}
