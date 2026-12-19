# Run: Blender -b --factory-startup -P export_systems.py -- <src_dir> <out_dir>
# Splits Z-Anatomy FBX files into one simplified, Draco-compressed GLB per body system.
import bpy, sys, os, re

src, out = sys.argv[sys.argv.index('--') + 1:][:2]
os.makedirs(out, exist_ok=True)

# file -> {top-level group name: system}; groups not listed are dropped
PLAN_ALL = {
    'SkeletalSystem100.fbx': {'*': 'skeletal'},
    'MuscularSystem100.fbx': {'*': 'muscular', 'Fasciae.g': None, 'Synovial bursae.g': None, 'Tendon sheaths.g': None},
    'CardioVascular41.fbx': {'*': 'cardiovascular'},
    'NervousSystem100.fbx': {'*': 'nervous'},
    'LymphoidOrgans100.fbx': {'*': 'lymphatic'},
    'Joints100.fbx': {'*': 'joints'},
    'VisceralSystem100.fbx': {'Digestive system.g': 'digestive', 'Respiratory system.g': 'respiratory',
                              'Urinary system.g': 'urinary', 'Genital systems.g': 'reproductive',
                              'Endocrine glands.g': 'endocrine'},
}
PLAN = {k: v for k, v in PLAN_ALL.items() if not os.environ.get('ZONLY') or k.startswith(os.environ['ZONLY'])}
MAX_FACES = int(os.environ.get('ZCAP', 600_000))  # per system; ZCAP=1500000 for the high-detail muscles


def is_part(o):
    return o.type == 'MESH' and len(o.data.polygons) > 12 and not re.search(r'\.(?!l$|r$)[a-z0-9]+$', o.name)


def group_path(o):
    # ancestor group names, root first, e.g. "Axial skeleton > Vertebral column"; used for the filter tree
    names = []
    while o.parent:
        o = o.parent
        if o.name.endswith('.g'): names.append(o.name[:-2])
    return ' > '.join(reversed(names))


def root(o):
    while o.parent: o = o.parent
    return o


systems = {}
for fname, plan in PLAN.items():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=os.path.join(src, fname))
    groups = {}
    for o in bpy.data.objects:
        if not is_part(o): continue
        r = root(o).name
        sysname = plan.get(r, plan.get('*')) if r.endswith('.g') else None
        if sysname: groups.setdefault(sysname, []).append(o)
    for sysname, objs in groups.items():
        faces = sum(len(o.data.polygons) for o in objs)
        ratio = min(1.0, MAX_FACES / faces)
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs:
            if ratio < 1.0 and len(o.data.polygons) > 200:
                m = o.modifiers.new('dec', 'DECIMATE'); m.ratio = max(ratio, 0.05)
            o['zpath'] = group_path(o)
            o.select_set(True)
        path = os.path.join(out, sysname + os.environ.get('ZSUFFIX', '') + '.glb')
        bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_apply=True,
                                  export_materials='NONE', export_draco_mesh_compression_enable=True,
                                  export_draco_mesh_compression_level=7, export_yup=True, export_extras=True)
        systems[sysname] = (len(objs), faces, round(os.path.getsize(path) / 1e6, 1))
        print('EXPORTED', sysname, systems[sysname], 'ratio', round(ratio, 2))

assert systems, 'nothing exported'
print('SUMMARY', systems)
