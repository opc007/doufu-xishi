import {split} from './style.js';

// Canvas filter lengths use physical canvas coordinates, independently of
// its CTM. Zero-blur offsets commute with any affine transform; a nonzero
// circular blur commutes only with a similarity transform.
export function canvasImageFilter(value,matrix,dpr,px,color='#000') {
  if(!value||value==='none')return 'none';
  if(!matrix||!matrix.slice(0,4).every(Number.isFinite)||!Number.isFinite(dpr))return null;
  const [a,b,c,d]=matrix,sx=Math.hypot(a,b),sy=Math.hypot(c,d),similar=Math.abs(sx-sy)<=1e-7*Math.max(1,sx,sy)&&Math.abs(a*c+b*d)<=1e-7*Math.max(1,sx*sy),output=[];
  const number=v=>String(Object.is(v,-0)?0:v)+'px';
  for(const item of split(String(value))) {
    const match=item.match(/^([\w-]+)\(([\s\S]*)\)$/);if(!match)return null;
    const [,name,body]=match;
    if(name==='drop-shadow') {
      const lengths=[],colors=[];
      for(const part of split(body)) {
        if(/^(?:[-+]?(?:\d*\.)?\d+(?:[a-z%]+)?$|(?:calc|min|max|clamp)\()/i.test(part))lengths.push(px(part));else colors.push(part);
      }
      if(lengths.length<2||lengths.length>3||colors.length>1||!lengths.every(Number.isFinite))return null;
      const [x,y,blur=0]=lengths;if(blur<0||blur&&!similar)return null;
      output.push('drop-shadow('+number((a*x+c*y)*dpr)+' '+number((b*x+d*y)*dpr)+' '+number(blur*sx*dpr)+' '+(colors[0]??color).replace(/\bcurrentcolor\b/gi,color)+')');
    }else if(name==='blur') {
      const radius=px(body);if(!Number.isFinite(radius)||radius<0||radius&&!similar)return null;
      output.push('blur('+number(radius*sx*dpr)+')');
    }else if(['brightness','contrast','grayscale','hue-rotate','invert','opacity','saturate','sepia'].includes(name))output.push(item);
    else return null;
  }
  return output.join(' ');
}
