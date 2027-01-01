// Read-only browser measurements; never used to locate or retarget input.
export async function captureLayout(page) {
  return page.evaluate(() => {
    const nodes = [];
    const styleKeys = [
      "fontFamily",
      "fontSize",
      "fontWeight",
      "fontStyle",
      "lineHeight",
      "letterSpacing",
      "textAlign",
      "color",
      "backgroundColor",
      "backgroundImage",
      "backgroundSize",
      "backgroundPosition",
      "borderRadius",
      "borderWidth",
      "borderColor",
      "boxShadow",
      "padding",
      "gap",
      "display",
      "position",
      "zIndex",
      "opacity",
      "transform",
      "objectFit",
    ];
    for (const element of document.querySelectorAll("body *")) {
      if (["SCRIPT", "STYLE", "LINK", "NOSCRIPT"].includes(element.tagName))
        continue;
      const rect = element.getBoundingClientRect(),
        style = getComputedStyle(element);
      if (
        !rect.width ||
        !rect.height ||
        rect.right <= 0 ||
        rect.bottom <= 0 ||
        rect.left >= innerWidth ||
        rect.top >= innerHeight ||
        style.visibility === "hidden" ||
        style.display === "none" ||
        style.opacity === "0"
      )
        continue;
      const pseudo = (selector) => {
        const s = getComputedStyle(element, selector);
        return s.content !== "none" && s.content !== "normal"
          ? {
              content: s.content,
              color: s.color,
              font: s.font,
              backgroundImage: s.backgroundImage,
            }
          : null;
      };
      nodes.push({
        tag: element.tagName,
        id: element.id,
        classes: element.getAttribute("class"),
        text: [...element.childNodes]
          .filter((c) => c.nodeType === 3)
          .map((c) => c.textContent.trim())
          .filter(Boolean)
          .join(" ")
          .slice(0, 1000),
        rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        styles: Object.fromEntries(styleKeys.map((key) => [key, style[key]])),
        before: pseudo("::before"),
        after: pseudo("::after"),
        image:
          element.tagName === "IMG"
            ? {
                src: element.currentSrc,
                naturalWidth: element.naturalWidth,
                naturalHeight: element.naturalHeight,
              }
            : undefined,
      });
      if (nodes.length >= 1500) break;
    }
    return {
      viewport: {
        width: innerWidth,
        height: innerHeight,
        dpr: devicePixelRatio,
      },
      scroll: { x: scrollX, y: scrollY },
      units: "CSS px; viewport coordinates",
      truncated: nodes.length === 1500,
      nodes,
    };
  });
}
