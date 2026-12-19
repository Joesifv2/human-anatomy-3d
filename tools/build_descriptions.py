# Builds descriptions.json from Z-Anatomy's OriginalDescriptions for every name used in models/*.glb,
# landmarks.json and guides.glb. Names with no file of their own get the closest more general topic
# (e.g. "Right superior pulmonary vein" -> "pulmonary vein"), stored as "@about:<topic>" with the topic's own entry.
# Run: python3 tools/build_descriptions.py <OriginalDescriptions dir>
import json, struct, glob, re, sys, os
src = sys.argv[1]
names = set()
for f in glob.glob('models/*.glb'):
    if f.endswith('_hd.glb') or f.endswith('insertions.glb'): continue
    b = open(f, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n])
    for x in j['nodes']:
        if 'mesh' not in x: continue
        names.add(re.sub(r'\.(l|r)$', '', x['name']))
        names.update((x.get('extras') or {}).get('zpath', '').split(' > '))
names.update(l[0] for l in json.load(open('landmarks.json')))
names.discard('')
files = {os.path.splitext(f)[0].lower(): f for f in os.listdir(src) if f.endswith('.txt')}
NUM = {'1st': 'first', '2nd': 'second', '3rd': 'third', '4th': 'fourth', '5th': 'fifth', '6th': 'sixth', '7th': 'seventh', '8th': 'eighth', '9th': 'ninth', '10th': 'tenth', '11th': 'eleventh', '12th': 'twelfth'}

def forms(k):  # the same name written the other ways Z-Anatomy files use
    k = k.strip('() ').lower()
    out = [k, re.sub(r'\s*\(.*?\)', '', k).strip(), re.sub(r'\b(left|right)\b ?', '', k).replace(' of  ', ' ').strip()]
    out += [' '.join(NUM.get(w, w) for w in x.split()) for x in out] + [' '.join({v: k2 for k2, v in NUM.items()}.get(w, w) for w in x.split()) for x in out]
    out += [re.sub(r'(?<=[a-z])s$', '', x) for x in out] + [x + 's' for x in out] + [re.sub(r'ies$', 'y', x) for x in out]
    return [x for x in dict.fromkeys(out) if x]

def find(k):
    for x in forms(k):
        if x in files: return files[x]
        if '(' + x + ')' in files: return files['(' + x + ')']

def general(k):  # drop the "of ..." tail, then leading words, until a topic matches
    k = re.sub(r'\s*\(.*?\)', '', k.strip('() ').lower())
    tries = [k.split(' of ')[0]] if ' of ' in k else []
    for base in [k] + tries:
        w = base.split()
        tries += [' '.join(w[i:]) for i in range(1, len(w))]
    for t in tries:
        f = find(t)
        if f: return t, f
    return None, None

def text(f):
    t = open(os.path.join(src, f), encoding='utf-8', errors='replace').read()
    t = re.sub(r'\n{3,}', '\n\n', t).strip()
    t = re.sub(r'^[A-Z0-9 ,()\'\-]+\n+', '', t)  # drop the all-caps title line
    t = re.split(r'\n== (See also|References|External links|Additional images|Gallery|Notes) ==', t)[0].strip()
    return t[:6000].rsplit('\n', 1)[0] + '\n…' if len(t) > 6000 else t

out, own, gen = {}, 0, 0
for n in names:
    f = find(n)
    if f: out[n.lower()] = text(f); own += 1; continue
    topic, f = general(n)
    if f and len(topic) > 4: out[n.lower()] = '@about:' + topic; out.setdefault(topic, text(f)); gen += 1
assert own > 1000 and '@about' not in out.get('heart', ''), (own, gen)
json.dump(out, open('descriptions.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print('names', len(names), 'own', own, 'general', gen, 'none', len(names) - own - gen, 'bytes', os.path.getsize('descriptions.json'))
