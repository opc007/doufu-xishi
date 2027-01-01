# /// script
# dependencies = ["fonttools"]
# ///
"""Build-time font conversion. No Python dependency enters the game package."""
import argparse,json,re
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools import subset

parser=argparse.ArgumentParser()
parser.add_argument('--source',required=True)
parser.add_argument('--out',required=True)
args=parser.parse_args()
source=Path(args.source).resolve();out=Path(args.out).resolve();out.mkdir(parents=True,exist_ok=True)
chars=set(chr(n) for n in range(32,127))
for p in source.rglob('*'):
 if p.is_file() and p.suffix.lower() in ['.html','.htm','.js','.mjs','.css','.json','.txt']:
  text=p.read_text(encoding='utf-8',errors='replace');chars.update(text)
  for s in re.findall(r'\\u([0-9a-fA-F]{4})',text):chars.add(chr(int(s,16)))
results=[]
for p in sorted(source.rglob('*')):
 if not p.is_file() or p.suffix.lower() not in ['.woff','.woff2','.ttf','.otf']:continue
 relative=p.relative_to(source).as_posix();dest=out/(relative.rsplit('.',1)[0]+'.ttf');dest.parent.mkdir(parents=True,exist_ok=True)
 font=TTFont(str(p));font.flavor=None;available=set().union(*(t.cmap.keys() for t in font['cmap'].tables))
 options=subset.Options();options.layout_features=['*'];options.notdef_glyph=True;options.notdef_outline=True
 sub=subset.Subsetter(options=options);sub.populate(unicodes=[ord(c) for c in chars]);sub.subset(font);font.save(str(dest))
 results.append({'original':relative,'file':dest.relative_to(out).as_posix(),'bytes':dest.stat().st_size,'coveredCharacters':len(available.intersection(map(ord,chars)))})
print(json.dumps({'fonts':results,'requestedCharacters':len(chars),'fallback':'Characters introduced by player input outside the source charset use system fallback.'},ensure_ascii=False))
