export function skinKey(node, dom = false, opacityVariables = []) {
  const normalize = (s) =>
    String(s ?? "")
      .trim()
      .replace(/url\(["']?[^)'"]*\/([^/)'"]+)["']?\)/g, "url($1)")
      .replace(/^(?:.*\/)?([a-f0-9]{20}\.(?:png|webp|svg|jpg))$/i, "$1")
      .replace(/\s+/g, " ");
  const tag = (n) => (dom ? n.tagName : n.name)?.toLowerCase(),
    classes = (n) =>
      String(dom ? (n.className?.baseVal ?? n.className) : (n.className ?? ""))
        .split(/\s+/)
        .filter(Boolean)
        .sort()
        .join(" "),
    children = (n) =>
      dom ? [...n.children] : n._children.filter((c) => c.nodeType === 1);
  const identity = (n) => [
    tag(n),
    n.id || "",
    classes(n),
    n.parentElement
      ? children(n.parentElement)
          .filter((c) => tag(c) === tag(n))
          .indexOf(n)
      : 0,
  ];
  const vars = (n) => {
    const pairs = dom
      ? Array.from(n.style)
          .filter((k) => k.startsWith("--"))
          .map((k) => [k, n.style.getPropertyValue(k)])
      : Object.entries(n.inline).filter(([k]) => k.startsWith("--"));
    return pairs
      .filter(([k])=>!opacityVariables.includes(k))
      .map(([k, v]) => [k, normalize(v)])
      .sort((a, b) => a[0].localeCompare(b[0]));
  };
  const chain = [];
  for (let n = node; n && chain.length < 3; n = n.parentElement)
    chain.push(identity(n));
  let visual = null;
  if (node.matches("img,svg,.product-art,.stock-visual,.market-shell")) {
    const walk = (n) => [
      tag(n),
      classes(n),
      vars(n),
      [
        "src",
        "href",
        "d",
        "fill",
        "transform",
        "x",
        "y",
        "cx",
        "cy",
        "r",
        "rx",
        "ry",
        "width",
        "height",
      ].map((k) => [k, normalize(n.getAttribute(k))]),
      (dom ? n.textContent : n.text).trim(),
      children(n).map(walk),
    ];
    visual = walk(node);
  }
  return JSON.stringify([chain, vars(node), visual]);
}
