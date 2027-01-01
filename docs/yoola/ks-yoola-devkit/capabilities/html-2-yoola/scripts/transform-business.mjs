import {sceneAccess} from './scene-access.mjs';
import {parse} from "acorn";
import {analyze} from "eslint-scope";
const globals = {
  ...Object.fromEntries(
    [
      "TextEncoder",
      "TextDecoder",
      "URL",
      "URLSearchParams",
      "atob",
      "btoa",
      "structuredClone",
      "MutationObserver",
      "ResizeObserver",
      "setTimeout",
      "clearTimeout",
      "setInterval",
      "clearInterval",
      "performance",
      "crypto",
      "queueMicrotask",
      "Worker",
      "Blob",
      "File",
    ].map((k) => [k, "GameGlobal." + k]),
  ),
  document: "UI",
  window: "GameGlobal",
  globalThis: "GameGlobal",
  self: "GameGlobal",
  navigator: "Device",
  localStorage: "Storage",
  getComputedStyle: "StyleOf",
  Image: "ImageFactory",
  Audio: "AudioFactory",
  Event: "UiEventFactory",
  CustomEvent: "UiEventFactory",
  location: "Location",
  indexedDB: "NoDatabase",
  module: "GameGlobal.module",
  exports: "GameGlobal.exports",
  define: "GameGlobal.define",
  pako: "GameGlobal.pako",
  innerWidth: "GameGlobal.innerWidth",
  innerHeight: "GameGlobal.innerHeight",
  requestAnimationFrame: "GameGlobal.requestAnimationFrame",
  cancelAnimationFrame: "GameGlobal.cancelAnimationFrame",
};
export function transform(code) {
  const ast = parse(code, {
    ecmaVersion: "latest",
    ranges: true,
    allowReturnOutsideFunction: true,
  });
  const scopes = analyze(ast, {
    ecmaVersion: 2022,
    sourceType: "script",
    optimistic: true,
    ignoreEval: true,
  });
  const edits = new Map();
  for (const ref of scopes.globalScope.through) {
    const name = Object.hasOwn(globals, ref.identifier.name)
      ? globals[ref.identifier.name]
      : null;
    if (name)
      edits.set(ref.identifier.start, { end: ref.identifier.end, text: name });
  }
  const scene = sceneAccess(scopes, edits);
  function walk(n, parents = []) {
    if (!n || typeof n !== "object") return;
    scene(n,parents);
    if (
      n.type === "CallExpression" &&
      n.callee.type === "MemberExpression" &&
      n.callee.property.name === "confirm" &&
      ["window", "root", "win", "globalThis"].includes(n.callee.object.name)
    ) {
      const f = [...parents]
        .reverse()
        .find((p) =>
          [
            "FunctionDeclaration",
            "FunctionExpression",
            "ArrowFunctionExpression",
          ].includes(p.type),
        );
      if (!f) throw Error("Confirmation outside function");
      {
        const prior = edits.get(n.start);
        edits.set(n.start, {
          end: prior?.end ?? n.start,
          text: "(await " + (prior?.text ?? ""),
        });
      }
      edits.set(n.end, { end: n.end, text: ")" });
      if (!f.async) edits.set(f.start, { end: f.start, text: "async " });
    }
    for (const [k, v] of Object.entries(n))
      if (!["range", "start", "end"].includes(k)) {
        if (Array.isArray(v)) v.forEach((c) => walk(c, [...parents, n]));
        else if (v && typeof v === "object") walk(v, [...parents, n]);
      }
  }
  walk(ast);
  for (const [start, { end, text }] of [...edits].sort((a, b) => b[0] - a[0]))
    code = code.slice(0, start) + text + code.slice(end);
  return code;
}
