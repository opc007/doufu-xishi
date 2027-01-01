#!/usr/bin/env python3
"""Validate with the real devkit before producing a non-overwriting game ZIP."""
import argparse, json, shutil, subprocess, tempfile, zipfile
from pathlib import Path

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--dir',required=True,type=Path)
    ap.add_argument('--out',required=True,type=Path)
    ap.add_argument('--devkit',type=Path)
    args=ap.parse_args()
    root=Path(__file__).resolve().parents[3]
    candidates=[root/'skills/ks-yoola-devkit-0.0.4',root.parent.parent/'external/ks-yoola-devkit-0.0.4']
    if root.name == 'drama' and root.parent.name == 'references':
        candidates = [root.parents[1]]
    devkit=args.devkit or next((p for p in candidates if p.is_dir()),None)
    if devkit is None:ap.error('Devkit not found; pass --devkit')
    devkit=devkit.resolve();game=args.dir.resolve();out=args.out.resolve()
    if out.exists():ap.error('Output already exists; choose a new filename')
    if out.is_relative_to(game/'package'):ap.error('Output must be outside package/')
    check=subprocess.run(['node',str(devkit/'scripts/validate-package.mjs'),'--dir',str(game)],capture_output=True,text=True)
    print(check.stdout,end='')
    if check.stderr:print(check.stderr,end='')
    try:report=json.loads(check.stdout)
    except json.JSONDecodeError:raise SystemExit('Invalid preflight response; no ZIP written')
    if check.returncode or report.get('passed') is not True:
        raise SystemExit('Preflight rejected; no ZIP written')
    out.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='verified-package-',dir=out.parent) as temp:
        staged=Path(temp)/'game.zip'
        build=subprocess.run(['node',str(devkit/'scripts/build-zip.mjs'),'--dir',str(game),'--out',str(staged)],capture_output=True,text=True)
        if build.returncode:raise SystemExit('ZIP generation failed: '+build.stdout+build.stderr)
        with zipfile.ZipFile(staged) as archive:
            if archive.testzip() is not None:raise SystemExit('ZIP CRC verification failed')
        with staged.open('rb') as src, out.open('xb') as dst:shutil.copyfileobj(src,dst)
    print(json.dumps({'packageValidated':True,'zip':str(out),'platformPublished':False},ensure_ascii=False))

if __name__=='__main__':main()
