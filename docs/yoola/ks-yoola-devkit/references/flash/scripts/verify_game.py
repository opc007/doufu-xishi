"""Public Flash only targets the installed Yoola template."""
import argparse
import json
from pathlib import Path
import subprocess
import sys

parser = argparse.ArgumentParser()
parser.add_argument('game_dir', type=Path)
game = parser.parse_args().game_dir.resolve()
kit = Path(__file__).resolve().parents[3]
if game.name != 'package' or not (game / 'kwaiStandard/main.js').is_file():
    sys.exit('Expected a Yoola package/ with kwaiStandard/main.js')
if not any((game / 'gameplay').rglob('*.js')):
    sys.exit('Missing gameplay scripts')
check = subprocess.run(['node', kit / 'scripts/validate-package.mjs', '--dir', game.parent],
                       capture_output=True, text=True)
print(check.stdout)
if check.stderr:
    print(check.stderr, file=sys.stderr)
if check.returncode or json.loads(check.stdout).get('passed') is not True:
    sys.exit(1)
