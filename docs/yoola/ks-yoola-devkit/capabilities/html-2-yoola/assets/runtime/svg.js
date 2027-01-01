import { affine, multiply } from "./matrix.js";
import { transform } from "./background.js";
function arc(c, x, y, rx, ry, rotation, large, sweep, ex, ey) {
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (!rx || !ry) {
    c.lineTo(ex, ey);
    return;
  }
  const phi = (rotation * Math.PI) / 180,
    cos = Math.cos(phi),
    sin = Math.sin(phi),
    dx = (x - ex) / 2,
    dy = (y - ey) / 2,
    xp = cos * dx + sin * dy,
    yp = -sin * dx + cos * dy;
  const scale = (xp * xp) / (rx * rx) + (yp * yp) / (ry * ry);
  if (scale > 1) {
    rx *= Math.sqrt(scale);
    ry *= Math.sqrt(scale);
  }
  const factor =
      (large === sweep ? -1 : 1) *
      Math.sqrt(
        Math.max(
          0,
          (rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp) /
            (rx * rx * yp * yp + ry * ry * xp * xp || 1),
        ),
      ),
    cxp = (factor * rx * yp) / ry,
    cyp = (-factor * ry * xp) / rx,
    cx = cos * cxp - sin * cyp + (x + ex) / 2,
    cy = sin * cxp + cos * cyp + (y + ey) / 2;
  const angle = (ux, uy, vx, vy) =>
      Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy),
    ux = (xp - cxp) / rx,
    uy = (yp - cyp) / ry,
    vx = (-xp - cxp) / rx,
    vy = (-yp - cyp) / ry,
    start = angle(1, 0, ux, uy);
  let delta = angle(ux, uy, vx, vy);
  if (!sweep && delta > 0) delta -= Math.PI * 2;
  if (sweep && delta < 0) delta += Math.PI * 2;
  c.ellipse(cx, cy, rx, ry, phi, start, start + delta, !sweep);
}
function path(c, data) {
  const tokens =
    String(data).match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?/g) ??
    [];
  let at = 0,
    cmd = "",
    x = 0,
    y = 0,
    sx = 0,
    sy = 0,
    controlX = 0,
    controlY = 0,
    last = "";
  const num = () => +tokens[at++];
  while (at < tokens.length) {
    if (/^[a-z]$/i.test(tokens[at])) cmd = tokens[at++];
    const relative = cmd === cmd.toLowerCase(),
      upper = cmd.toUpperCase(),
      point = () => {
        const xx = num(),
          yy = num();
        return [relative ? x + xx : xx, relative ? y + yy : yy];
      };
    if (upper === "Z") {
      c.closePath();
      x = sx;
      y = sy;
      cmd = "";
      last = "Z";
      continue;
    }
    const begin = at;
    if (upper === "M" || upper === "L" || upper === "T") {
      const [xx, yy] = point();
      if (upper === "M") {
        c.moveTo(xx, yy);
        sx = xx;
        sy = yy;
        cmd = relative ? "l" : "L";
      } else if (upper === "T") {
        const cx = last === "Q" || last === "T" ? 2 * x - controlX : x,
          cy = last === "Q" || last === "T" ? 2 * y - controlY : y;
        c.quadraticCurveTo(cx, cy, xx, yy);
        controlX = cx;
        controlY = cy;
      } else c.lineTo(xx, yy);
      x = xx;
      y = yy;
    } else if (upper === "H") {
      const xx = num();
      x = relative ? x + xx : xx;
      c.lineTo(x, y);
    } else if (upper === "V") {
      const yy = num();
      y = relative ? y + yy : yy;
      c.lineTo(x, y);
    } else if (upper === "C") {
      const a = point(),
        b = point(),
        d = point();
      c.bezierCurveTo(...a, ...b, ...d);
      controlX = b[0];
      controlY = b[1];
      [x, y] = d;
    } else if (upper === "S") {
      const a = [
          last === "C" || last === "S" ? 2 * x - controlX : x,
          last === "C" || last === "S" ? 2 * y - controlY : y,
        ],
        b = point(),
        d = point();
      c.bezierCurveTo(...a, ...b, ...d);
      controlX = b[0];
      controlY = b[1];
      [x, y] = d;
    } else if (upper === "Q") {
      const a = point(),
        d = point();
      c.quadraticCurveTo(...a, ...d);
      controlX = a[0];
      controlY = a[1];
      [x, y] = d;
    } else if (upper === "A") {
      const rx = num(),
        ry = num(),
        rot = num(),
        large = num(),
        sweep = num(),
        d = point();
      arc(c, x, y, rx, ry, rot, large, sweep, ...d);
      [x, y] = d;
    }
    if (at === begin) break;
    last = upper;
  }
}
export function drawSvg(painter, root) {
  const c = painter.ctx,
    vb = (root.attribs.viewBox ?? root.attribs.viewbox ?? "")
      .split(/[\s,]+/)
      .map(Number),
    w = root.box.width,
    h = root.box.height;
  let vw = vb[2] || Number(root.attribs.width) || w,
    vh = vb[3] || Number(root.attribs.height) || h;
  const scale = Math.min(w / vw, h / vh);
  c.save();
  c.translate((w - vw * scale) / 2, (h - vh * scale) / 2);
  c.scale(scale, scale);
  c.translate(-(vb[0] || 0), -(vb[1] || 0));
  const defs = new Map();
  for (const n of root.findAll("[id]"))
    if (n.name.toLowerCase().includes("gradient")) defs.set(n.id, n);
  const color = (value, node) => {
    if (value === "currentColor") return painter.styles.of(node).color;
    if (value?.startsWith("url(")) {
      const def = defs.get(value.match(/#([^)'"\s]+)/)?.[1]);
      if (!def) return "transparent";
      const num = (k, n, fallback) =>
        def.attribs[k] ? painter.styles.px(def.attribs[k], n) : fallback;
      const g =
        def.name.toLowerCase() === "lineargradient"
          ? c.createLinearGradient(
              num("x1", vw, 0),
              num("y1", vh, 0),
              num("x2", vw, vw),
              num("y2", vh, 0),
            )
          : c.createRadialGradient(
              num("cx", vw, vw / 2),
              num("cy", vh, vh / 2),
              0,
              num("cx", vw, vw / 2),
              num("cy", vh, vh / 2),
              num("r", vw, vw / 2),
            );
      for (const stop of def._children.filter((n) => n.name === "stop")) {
        const offset = stop.attribs.offset ?? "0",
          s = painter.styles.of(stop);
        g.addColorStop(
          offset.endsWith("%") ? parseFloat(offset) / 100 : +offset,
          stop.attribs["stop-color"] ?? s.stopColor ?? "#000",
        );
      }
      return g;
    }
    return value;
  };
  const rootMatrix = multiply(
    root.world ?? [1, 0, 0, 1, root.box.x, root.box.y],
    [
      scale,
      0,
      0,
      scale,
      (w - vw * scale) / 2 - (vb[0] || 0) * scale,
      (h - vh * scale) / 2 - (vb[1] || 0) * scale,
    ],
  );
  function paint(
    n,
    inherit = { fill: "#000", stroke: "none", strokeWidth: "1" },
    parentMatrix = rootMatrix,
  ) {
    if (
      n.nodeType !== 1 ||
      ["defs", "lineargradient", "radialgradient", "stop", "clippath"].includes(
        n.name.toLowerCase(),
      )
    )
      return;
    const s = painter.styles.of(n),
      a = n.attribs,
      value = (k) =>
        s[k] ||
        a[k.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase())] ||
        inherit[k],
      style = {
        fill: value("fill"),
        stroke: value("stroke"),
        strokeWidth: value("strokeWidth"),
      };
    if (s.display === "none" || s.visibility === "hidden") return;
    const svgMatrix = multiply(
      parentMatrix,
      affine(a.transform ?? s.transform, vw, vh, (v, n) =>
        painter.number(v, n),
      ),
    );
    c.save();
    transform(c, a.transform ?? s.transform, vw, vh, (v, n) =>
      painter.number(v, n),
    );
    c.globalAlpha *= Number(a.opacity ?? s.opacity ?? 1);
    const num = (k, defaultValue = 0) => Number(a[k] ?? defaultValue);
    c.beginPath();
    let shape = true;
    if (n.name === "path") path(c, a.d);
    else if (n.name === "circle")
      c.arc(num("cx"), num("cy"), num("r"), 0, Math.PI * 2);
    else if (n.name === "ellipse")
      c.ellipse(num("cx"), num("cy"), num("rx"), num("ry"), 0, 0, Math.PI * 2);
    else if (n.name === "rect") {
      const x = num("x"),
        y = num("y");
      painter.round(x, y, num("width"), num("height"), num("rx"));
    } else if (n.name === "line") {
      c.moveTo(num("x1"), num("y1"));
      c.lineTo(num("x2"), num("y2"));
    } else if (n.name === "polygon" || n.name === "polyline") {
      const points = (a.points.match(/[-+\d.e]+/g) ?? []).map(Number);
      for (let i = 0; i < points.length; i += 2)
        c[i ? "lineTo" : "moveTo"](points[i], points[i + 1]);
      if (n.name === "polygon") c.closePath();
    } else if (n.name === "text") {
      c.font = s.font;
      c.fillStyle = color(style.fill, n);
      c.textAlign =
        a["text-anchor"] === "middle"
          ? "center"
          : a["text-anchor"] === "end"
            ? "right"
            : "left";
      c.fillText(n.text, num("x"), num("y"));
      shape = false;
    } else if (n.name === "image") {
      const image = painter.host.getImage(a.href ?? a["xlink:href"]);
      if (image)
        c.drawImage(
          image,
          num("x"),
          num("y"),
          num("width", image.width),
          num("height", image.height),
        );
      shape = false;
    } else shape = false;
    if (shape || n.name === "image") {
      const matrix = {
        a: svgMatrix[0],
        b: svgMatrix[1],
        c: svgMatrix[2],
        d: svgMatrix[3],
        e: svgMatrix[4],
        f: svgMatrix[5],
      };
      if (matrix && typeof matrix.a === "number") {
        const nums =
            String(a.d ?? "")
              .match(/[-+]?(?:\d*\.\d+|\d+\.?\d*)/g)
              ?.map(Number) ?? [],
          xs = nums.filter((_, i) => i % 2 === 0),
          ys = nums.filter((_, i) => i % 2 === 1);
        let x = num("x"),
          y = num("y"),
          width = num("width"),
          height = num("height");
        if (n.name === "circle" || n.name === "ellipse") {
          width = 2 * num(n.name === "circle" ? "r" : "rx");
          height = 2 * num(n.name === "circle" ? "r" : "ry");
          x = num("cx") - width / 2;
          y = num("cy") - height / 2;
        }
        if (n.name === "path" && xs.length && ys.length) {
          x = Math.min(...xs);
          y = Math.min(...ys);
          width = Math.max(...xs) - x;
          height = Math.max(...ys) - y;
        }
        if (width && height) {
          const dpr = 1;
          n.box = { x: 0, y: 0, width, height };
          n.world = [
            matrix.a / dpr,
            matrix.b / dpr,
            matrix.c / dpr,
            matrix.d / dpr,
            (matrix.a * x + matrix.c * y + matrix.e) / dpr,
            (matrix.b * x + matrix.d * y + matrix.f) / dpr,
          ];
          n.layoutHidden = false;
          n.computed = s;
          painter.nodes.push(n);
        }
      }
    }
    if (shape) {
      if (style.fill !== "none") {
        c.fillStyle = color(style.fill, n);
        c.fill(a["fill-rule"] ?? "nonzero");
      }
      if (style.stroke !== "none") {
        c.strokeStyle = color(style.stroke, n);
        c.lineWidth = parseFloat(style.strokeWidth) || 1;
        c.lineCap = a["stroke-linecap"] || s.strokeLinecap || "butt";
        c.lineJoin = a["stroke-linejoin"] || s.strokeLinejoin || "miter";
        c.stroke();
      }
    }
    for (const child of n._children) paint(child, style, svgMatrix);
    c.restore();
  }
  for (const n of root._children) paint(n);
  c.restore();
}
