#!/usr/bin/env python3
import base64, hashlib, json, re, sys
from pathlib import Path

root=Path(__file__).resolve().parent.parent
web=root/'web'
html=(web/'index.html').read_text(encoding='utf-8')
css=(web/'style.css').read_text(encoding='utf-8')
js=(web/'game.js').read_text(encoding='utf-8')
for name,mime in [('meadow.webp','image/webp'),('sprites.webp','image/webp'),('items.webp','image/webp')]:
    encoded=base64.b64encode((web/'assets'/name).read_bytes()).decode()
    css=css.replace('assets/'+name,'data:'+mime+';base64,'+encoded)
html=html.replace('<link rel="stylesheet" href="style.css">','<style>'+css+'</style>').replace('<script src="game.js"></script>','<script>'+js+'</script>')
assert 'src="game.js"' not in html and 'assets/' not in html
content=html.encode('utf-8')
assets=root/'android/app/src/main/assets'
assets.mkdir(parents=True,exist_ok=True)
(assets/'game.html').write_bytes(content)
sha=sys.argv[1] if len(sys.argv)>1 else '0'*40
assert re.fullmatch('[0-9a-f]{40}',sha)
out=root/'publish'
out.mkdir(exist_ok=True)
name=f'game-{sha}.html'
(out/name).write_bytes(content)
(out/'manifest.json').write_text(json.dumps({'schema':1,'revision':sha,'bundle':name,'sha256':hashlib.sha256(content).hexdigest()},indent=2)+'\n')
print(f'Built {name}: {len(content)} bytes')
