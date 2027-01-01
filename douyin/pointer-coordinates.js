export function pointerToCanvasUV(e, canvas = document.querySelector("canvas#main-canvas")) {
  if (!canvas || !e) return null;
  const rect = canvas.getBoundingClientRect();
  if (!(rect.width > 0 && rect.height > 0)) return null;
  return {
    x: (e.clientX - rect.left) / rect.width,
    y: (e.clientY - rect.top) / rect.height,
  };
}
