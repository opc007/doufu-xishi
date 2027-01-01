// CSS alpha values accept numbers and percentages. Keep keyframe endpoints
// unbounded while interpolating, then clamp the resulting computed value.
export function opacityNumber(value){const text=String(value??1).trim();return text.endsWith('%')?Number(text.slice(0,-1))/100:Number(text);}
export function boundedOpacity(value){const n=opacityNumber(value);return String(Math.max(0,Math.min(1,Number.isFinite(n)?n:1)));}
