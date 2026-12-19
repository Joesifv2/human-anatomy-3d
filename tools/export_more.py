# Builds models/insertions.glb (muscle origin/insertion patches), models/guides.glb (planes, reference
# lines, direction terms, movement arrows) and landmarks.json (named bony landmarks) from Z-Anatomy's
# Startup.blend, fitted to our skeleton like extra.glb.
import bpy, re, os, json
from mathutils import Vector, Matrix
S='/private/tmp/claude-501/s/251449185653/scratchpad/'
P="/Users/prince/Library/Mobile Documents/com~apple~CloudDocs/Claude projects/Human Anatomy 3D Viewer/"
M=P+'models/'
def box(objs):
    pts=[o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    return Vector([min(p[i] for p in pts) for i in range(3)]), Vector([max(p[i] for p in pts) for i in range(3)])
def fit(a,b,c,d):
    s=sum((d[i]-c[i])/(b[i]-a[i]) for i in range(3))/3
    return Matrix.Translation((c+d)/2) @ Matrix.Diagonal(Vector((s,s,s,1))) @ Matrix.Translation(-(a+b)/2)
bpy.ops.wm.open_mainfile(filepath=S+'za-full/Z-Anatomy/Startup.blend', load_ui=False, use_scripts=False)
bpy.context.view_layer.update()
dg=bpy.context.evaluated_depsgraph_get()
hips=[o for o in bpy.data.objects if o.name in ('Hip bone.l','Hip bone.r')]
lo,hi=box(hips)
before=set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=M+'skeletal.glb')
ours=[o for o in bpy.data.objects if o not in before and o.name.startswith('Hip bone')]
T=fit(lo,hi,*box(ours)); print('SCALE', round(T.to_scale()[0],4))
for o in [o for o in bpy.data.objects if o not in before]: bpy.data.objects.remove(o)
cols=lambda o: [c.name for c in o.users_collection]
yup=lambda p: [round(p.x,4), round(p.z,4), round(-p.y,4)]

# landmarks: a 2-point leader line whose bone end is hooked to the bone: world = bone @ hook.matrix_inverse @ v
lms=[]
for o in bpy.data.objects:
    if not o.name.endswith('.i') or o.type!='MESH' or not o.parent or not o.parent.parent: continue
    bone=o.parent.parent; h=next((m for m in o.modifiers if m.type=='HOOK' and m.object), None)
    if h: bone=h.object; p=h.object.matrix_world @ h.matrix_inverse @ o.data.vertices[h.vertex_indices[0]].co
    else: continue
    inv=bone.matrix_world.inverted(); ok,loc,_,_=bone.closest_point_on_mesh(inv@p)
    if not ok or (bone.matrix_world@loc-p).length>0.02: continue
    name=o.name[:-2].strip('()'); bn=re.sub(r'\.(l|r)$','',bone.name); side=bone.name[-1] if re.search(r'\.(l|r)$',bone.name) else ''
    lms.append([name,bn,side]+yup(T@p))
    if side=='l':
        q=p.copy(); q.x=-q.x; lms.append([name,bn,'r']+yup(T@q))
json.dump(lms, open(P+'landmarks.json','w'), separators=(',',':'))
print('LANDMARKS', len(lms))

def export(objs, path):
    for o in bpy.data.objects: o.select_set(False)
    for o in objs:
        mw=o.matrix_world.copy(); o.parent=None; o.matrix_world=T@mw; o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_apply=True, export_materials='NONE',
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7, export_yup=True, export_extras=True)
    print('EXPORTED', path, len(objs), round(os.path.getsize(path)/1e6,2),'MB')

ins=[]
for o in bpy.data.objects:
    if o.type!='MESH' or not any(c.startswith('2:') for c in cols(o)) or not len(o.data.polygons): continue
    m=re.match(r'^\(?(.+?)\)?\.([oe])(\d*)([lr])$', o.name)
    if not m: continue
    o['zmuscle']=m.group(1); o['zkind']='origin' if m.group(2)=='o' else 'insertion'
    o['zbone']=re.sub(r'\.(l|r)$','',o.parent.name) if o.parent else ''
    for m in list(o.modifiers): o.modifiers.remove(m)  # drop solidify+subsurf: x8 faces; the app draws them on top instead
    ins.append(o)
guides=[]
for cn,kind in [('Movements','movement'),('Reference lines','line'),('General terms','direction')]:
    for o in bpy.data.collections[cn].all_objects:
        if o.type=='MESH' and len(o.data.polygons) and not re.search(r'\.[gj]$',o.name): o['zkind']=kind; guides.append(o)
gnames={o.name for o in guides}
for o in bpy.data.collections['Reference lines, reference planes, movements'].all_objects:
    if o.type=='MESH' and len(o.data.polygons) and not re.search(r'\.[gj]$',o.name) and o.name not in gnames:
        o['zkind']='plane' if 'plane' in o.name.lower() else 'line'; guides.append(o)
keep=set(ins)|set(guides)
for o in list(bpy.data.objects):
    if o not in keep: bpy.data.objects.remove(o)
export(ins, M+'insertions.glb')
export(guides, M+'guides.glb')
