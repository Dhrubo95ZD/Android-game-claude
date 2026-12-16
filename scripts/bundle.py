#!/usr/bin/env python3
import base64, hashlib, json, re, sys
from pathlib import Path
root=Path(__file__).resolve().parent.parent
web=root/'web'
html=(web/'index.html').read_text()
css=(web/'style.css').read_text()
js=(web/'game.js').read_text()
assets={}
for path in (web/'assets').glob('*.webp'):
    uri='data:image/webp;base64,'+base64.b64encode(path.read_bytes()).decode()
    assets[path.name]=uri
    css=css.replace('assets/'+path.name,uri)
html=html.replace('<link rel="stylesheet" href="style.css">','<style>'+css+'</style>').replace('<script src="game.js"></script>','<script>window.FRONTIER_ASSETS='+json.dumps(assets,separators=(',',':'))+';</script><script>'+js+'</script>')
assert 'src="game.js"' not in html
content=html.encode()
dest=root/'android/app/src/main/assets'
dest.mkdir(parents=True,exist_ok=True)
(dest/'game.html').write_bytes(content)
sha=sys.argv[1] if len(sys.argv)>1 else '0'*40
assert re.fullmatch('[0-9a-f]{40}',sha)
out=root/'publish'
out.mkdir(exist_ok=True)
name=f'game-{sha}.html'
(out/name).write_bytes(content)
(out/'manifest.json').write_text(json.dumps({'schema':1,'revision':sha,'bundle':name,'sha256':hashlib.sha256(content).hexdigest()},indent=2)+'\n')
print(f'Built {name}: {len(content)} bytes')
