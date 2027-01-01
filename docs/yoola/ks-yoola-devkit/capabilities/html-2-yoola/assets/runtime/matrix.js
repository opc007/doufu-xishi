export const multiply = (a, b) => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];
const lists = new Map();
export function transformList(value) {
  value = String(value ?? '');
  if (lists.has(value)) return lists.get(value);
  const result = [];
  const pattern = /([\w]+)\s*\(/g;
  let match;
  while ((match = pattern.exec(value))) {
    let at = pattern.lastIndex, depth = 1, part = '', args = [];
    for (; at < value.length && depth; at++) {
      const ch = value[at];
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (!depth || depth === 1 && (ch === ',' || /\s/.test(ch))) {
        if (part.trim()) args.push(part.trim());
        part = '';
      } else part += ch;
    }
    if (depth) break;
    result.push([match[1], args]);
    pattern.lastIndex = at;
  }
  if (lists.size >= 256) lists.clear();
  lists.set(value, result);
  return result;
}
// Evaluate resolved scalar/angle math without executing source expressions.
export function scalar(value, angles = false) {
  const text = String(value ?? '').trim();
  const tokens = text.match(/(?:\d*\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?(?:deg|grad|rad|turn)?|[a-z]+|[()+*/,-]|[^\s]/gi) ?? [];
  let at = 0;
  const atom = () => {
    const token = tokens[at++];
    if (token === '-') return -atom();
    if (token === '+') return atom();
    const number = token?.match(/^((?:\d*\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?)(deg|grad|rad|turn)?$/i);
    if (number) {
      if (!angles && number[2]) throw Error('angle in scalar');
      return +number[1] * (number[2] === 'rad' ? 180 / Math.PI : number[2] === 'turn' ? 360 : number[2] === 'grad' ? .9 : 1);
    }
    if (token === '(') { const value = expression(); if (tokens[at++] !== ')') throw Error('unclosed math'); return value; }
    if (!['calc','min','max','clamp'].includes(token) || tokens[at++] !== '(') throw Error('invalid math');
    const values = [expression()];
    while (tokens[at] === ',') { at++; values.push(expression()); }
    if (tokens[at++] !== ')') throw Error('unclosed math');
    return token === 'min' ? Math.min(...values) : token === 'max' ? Math.max(...values) : token === 'clamp' ? Math.max(values[0],Math.min(values[1],values[2])) : values[0];
  };
  const term = () => { let value = atom(); while (tokens[at] === '*' || tokens[at] === '/') { const op = tokens[at++], rhs = atom(); value = op === '*' ? value * rhs : value / rhs; } return value; };
  const expression = () => { let value = term(); while (tokens[at] === '+' || tokens[at] === '-') { const op = tokens[at++], rhs = term(); value = op === '+' ? value + rhs : value - rhs; } return value; };
  try { const result = expression(); return at === tokens.length ? result * (angles ? Math.PI / 180 : 1) : NaN; } catch { return NaN; }
}
export function affine(value, w, h, px = Number) {
  let result = [1, 0, 0, 1, 0, 0];
  for (const [fn, a] of transformList(value)) {
    let t = [1, 0, 0, 1, 0, 0];
    if (fn === "matrix") { if (a.length !== 6) continue; t = a.map(Number); }
    else if (fn.startsWith("translate")) {
      t[4] = fn === "translateY" ? 0 : px(a[0], w);
      t[5] =
        fn === "translateX"
          ? 0
          : px(fn === "translateY" ? a[0] : (a[1] ?? 0), h);
    } else if (fn.startsWith("scale")) {
      t[0] = fn === "scaleY" ? 1 : scalar(a[0]);
      t[3] = fn === "scaleX" ? 1 : scalar(a[1] ?? a[0]);
    } else if (fn === "rotate") {
      const r = scalar(a[0], true),
        c = Math.cos(r),
        s = Math.sin(r),
        x = +a[1] || 0,
        y = +a[2] || 0;
      t = [c, s, -s, c, x - c * x + s * y, y - s * x - c * y];
    }
    if (!t.every(Number.isFinite)) continue;
    const next = multiply(result, t);
    if (next.every(Number.isFinite)) result = next;
  }
  return result;
}

export function validAffine(matrix,origin){return Array.isArray(matrix)&&matrix.length===6&&matrix.every(Number.isFinite)&&Array.isArray(origin)&&origin.length===2&&origin.every(Number.isFinite)&&Math.abs(matrix[0]*matrix[3]-matrix[1]*matrix[2])>1e-8;}

// A viewport-cropped texture is valid only at the captured world pose. An
// integer translation could otherwise expose pixels that were never stored.
export function affineViewportMatches(record,matrix,viewport){
  if(!record.affineViewport)return true;
  return record.affineViewport.width===viewport.width&&record.affineViewport.height===viewport.height&&Array.isArray(matrix)&&matrix.length===6&&matrix.every((value,i)=>Number.isFinite(value)&&Math.abs(value-record.affineMatrix?.[i])<=1e-4);
}
