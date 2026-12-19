# Builds descriptions.json from Z-Anatomy's OriginalDescriptions, keeping only names used in models/*.glb.
# Run: python3 tools/build_descriptions.py <OriginalDescriptions dir>
import json, struct, glob, re, sys, os
src = sys.argv[1]
names = set()
for f in glob.glob('models/*.glb'):
    b = open(f, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n])
    for x in j['nodes']:
        if 'mesh' not in x: continue
        names.add(re.sub(r'\.(l|r)$', '', x['name']))
        names.update((x.get('extras') or {}).get('zpath', '').split(' > '))
files = {os.path.splitext(f)[0].lower(): f for f in os.listdir(src) if f.endswith('.txt')}
out = {}
for n in names:
    k = n.lower()
    f = files.get(k) or files.get('(' + k + ')') or files.get(k.strip('()'))
    if not f: continue
    t = open(os.path.join(src, f), encoding='utf-8', errors='replace').read()
    t = re.sub(r'\n{3,}', '\n\n', t).strip()
    t = re.sub(r'^[A-Z0-9 ,()\'\-]+\n+', '', t)  # drop the all-caps title line
    t = re.split(r'\n== (See also|References|External links|Additional images|Gallery|Notes) ==', t)[0].strip()
    if len(t) > 6000: t = t[:6000].rsplit('\n', 1)[0] + '\n…'
    out[k] = t
assert len(out) > 500, len(out)
json.dump(out, open('descriptions.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print('names', len(names), 'with description', len(out), 'bytes', os.path.getsize('descriptions.json'))
