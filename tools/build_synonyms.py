# Run: python3 tools/build_synonyms.py <TA2.csv>   -> synonyms.json: [[alias, part name], ...]
# Latin names come from Z-Anatomy's TA2.csv (CC BY-SA); everyday names are hand-picked below.
import glob, json, re, struct, sys, os
here = os.path.dirname(os.path.abspath(__file__)) + '/../'
names = set()
for f in glob.glob(here + 'models/*.glb'):
    b = open(f, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]
    names |= {re.sub(r'\.[lr]$', '', nd['name']) for nd in json.loads(b[20:20 + n])['nodes'] if 'mesh' in nd}
low = {n.lower(): n for n in names}
out = []
for row in (l.strip().strip('"').split(';') for l in open(sys.argv[1], encoding='utf-8-sig')):  # each line is one quoted field
    if len(row) > 2 and row[1].lower() in low and row[2] and row[2].lower() != row[1].lower():
        out.append([row[2], low[row[1].lower()]])
LAY = {  # everyday name -> part it should find
    'Mitral valve': 'Posterior leaflet of left atrioventricular valve', 'Bicuspid valve': 'Posterior leaflet of left atrioventricular valve',
    'Tricuspid valve': 'Septal leaflet of right atrioventricular valve', 'Aortic valve': 'Right coronary leaflet',
    'Pulmonary valve': 'Anterior semilunar leaflet of pulmonary valve', 'Collarbone': 'Clavicle', 'Shoulder blade': 'Scapula',
    'Kneecap': 'Patella', 'Breastbone': 'Sternum', 'Thigh bone': 'Femur', 'Shin bone': 'Tibia', 'Jaw bone': 'Mandible',
    'Tailbone': 'Coccyx', 'Windpipe': 'Trachea', 'Gullet': 'Esophagus', 'Food pipe': 'Esophagus', 'Womb': 'Body of uterus',
    'Fallopian tube': 'Ampulla of uterine tube', 'Breast': 'Mammary lobes', 'Funny bone': 'Ulnar nerve', 'Calf muscle': 'Gastrocnemius',
    'Six pack': 'Rectus abdominis', 'Biceps': 'Biceps brachii', 'Triceps': 'Triceps brachii', 'Quads': 'Rectus femoris',
    'Hamstring': 'Biceps femoris', 'Lats': 'Latissimus dorsi', 'Traps': 'Trapezius', 'Pecs': 'Pectoralis major', 'Glutes': 'Gluteus maximus',
}
for a, t in LAY.items():
    hit = low.get(t.lower()) or next((n for n in sorted(names, key=len) if t.lower() in n.lower()), None)
    if hit: out.append([a, hit])
    else: print('no part for', a)
json.dump(out, open(here + 'synonyms.json', 'w'), ensure_ascii=False, separators=(',', ':'))
assert any(a == 'Bicuspid valve' for a, _ in out), 'mitral alias missing'
print(len(out), 'aliases,', os.path.getsize(here + 'synonyms.json') // 1024, 'KB')
