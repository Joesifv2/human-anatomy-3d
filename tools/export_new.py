# Builds models/extra.glb (body regions + peritoneum/pleura from the Z-Anatomy Startup.blend)
# and models/female.glb (HRA Visible Human Female organs, CC BY 4.0) fitted to the male pelvis.
import bpy, glob, os, re, mathutils
from mathutils import Vector, Matrix
S='/private/tmp/claude-501/s/251449185653/scratchpad/'
M="/Users/prince/Library/Mobile Documents/com~apple~CloudDocs/Claude projects/Human Anatomy 3D Viewer/models/"
def box(objs):
    pts=[o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    return Vector([min(p[i] for p in pts) for i in range(3)]), Vector([max(p[i] for p in pts) for i in range(3)])
def imp_glb(f):
    before=set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f)
    return [o for o in bpy.data.objects if o not in before and o.type=='MESH']
def fit(src_lo, src_hi, dst_lo, dst_hi, uniform=False):
    s=Vector([(dst_hi[i]-dst_lo[i])/(src_hi[i]-src_lo[i]) for i in range(3)])
    if uniform: s=Vector([sum(s)/3]*3)
    sc=(src_lo+src_hi)/2; dc=(dst_lo+dst_hi)/2
    return Matrix.Translation(dc) @ Matrix.Diagonal(s.to_4d()) @ Matrix.Translation(-sc)
def export(objs, path, cap):
    faces=sum(len(o.data.polygons) for o in objs); ratio=min(1.0, cap/faces)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        if ratio<1 and len(o.data.polygons)>200:
            m=o.modifiers.new('dec','DECIMATE'); m.ratio=max(ratio, min(1.0, 800/len(o.data.polygons)))  # small organs keep their shape
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_apply=True, export_materials='NONE',
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7, export_yup=True, export_extras=True)
    print('EXPORTED', path, len(objs), faces, round(ratio,3), round(os.path.getsize(path)/1e6,2),'MB')

# ---------- extra.glb ----------
bpy.ops.wm.open_mainfile(filepath=S+'za-full/Z-Anatomy/Startup.blend', load_ui=False, use_scripts=False)
def gpath(o):
    n=[]
    while o.parent:
        o=o.parent
        if o.name.endswith('.g'): n.append(o.name[:-2])
    return ' > '.join(reversed(n))
ok=lambda o: o.type=='MESH' and len(o.data.polygons)>12 and not re.search(r'\.(?!l$|r$)[a-z0-9]+$', o.name)
VIS={'Greater omentum':('digestive','Peritoneum'),'Lesser omentum':('digestive','Peritoneum'),'Meso-appendix':('digestive','Peritoneum'),
     'Mesocolon':('digestive','Peritoneum'),'Pleura':('respiratory','Pleura')}
blend_hip=[o for o in bpy.data.objects if o.name in ('Hip bone.l','Hip bone.r')]
objs=[]
for o in bpy.data.objects:
    if not ok(o): continue
    cols=[c.name for c in o.users_collection]
    if o.name in VIS: o['zsys'],o['zpath']=VIS[o.name]
    elif any(c.startswith('9:') for c in cols) or gpath(o).startswith('Regions of human body'):
        o['zsys']='regions'; o['zpath']=gpath(o)
    else: continue
    objs.append(o)
bl_lo,bl_hi=box(blend_hip)
# anchor: our exported hip bones, re-imported (same axis convention as the other GLBs)
ours=[o for o in imp_glb(M+'skeletal.glb') if o.name.startswith('Hip bone')]  # names may get .001 next to the blend's own
T=fit(bl_lo,bl_hi,*box(ours),uniform=True)
print('BLEND->OURS scale', round(T.to_scale()[0],4), 'blend hip', tuple(round(x,3) for x in bl_lo))
for o in [o for o in bpy.data.objects if o not in objs and o.type=='MESH']: bpy.data.objects.remove(o)
for o in objs:
    mw=o.matrix_world.copy(); o.parent=None; o.matrix_world=T@mw
export(objs, M+'extra.glb', 160_000)

# ---------- female.glb ----------
bpy.ops.wm.read_factory_settings(use_empty=True)
male=[o for o in imp_glb(M+'skeletal.glb') if o.name in ('Hip bone.l','Hip bone.r','Sacrum','Coccyx')]
mlo,mhi=box(male)
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
F=S+'hra-female/'
pel=imp_glb(F+'VH_F_Pelvis.glb'); flo,fhi=box(pel)
for o in pel: bpy.data.objects.remove(o)
T=fit(flo,fhi,mlo,mhi)
print('FEMALE fit scale', tuple(round(x,3) for x in T.to_scale()))
GROUP={'Uterus':'Internal genital organs > Uterus','Fallopian_Tube':'Internal genital organs > Uterine tube',
       'Ovary':'Internal genital organs > Ovary','Vagina':'Internal genital organs > Vagina','mammary_gland':'Breast > Mammary gland'}
FIX={'fibria':'fimbriae','Fat':'Fatty tissue of breast','Suspensory ligaments':'Suspensory ligaments of breast','fallopian tube':'uterine tube','left ovary':'ovary','right ovary':'ovary'}
objs=[]
for f in sorted(glob.glob(F+'VH_F_*.glb')):
    if 'Pelvis' in f: continue
    g=next(v for k,v in GROUP.items() if k in f)
    for o in imp_glb(f):
        n=o.name.replace('VH_F_','')
        side=re.search(r'(^left_|^right_|_L$|_R$)',n)
        sd='.l' if side and side.group(1).strip('_') in ('left','L') else '.r' if side else ''
        n=re.sub(r'(^left_|^right_|_L$|_R$)','',n).replace('_',' ')
        for a,b in FIX.items(): n=n.replace(a,b)
        o.name=n[0].upper()+n[1:]+sd
        o['zpath']=g; o['zsys']='female'
        mw=o.matrix_world.copy(); o.parent=None; o.matrix_world=T@mw
        objs.append(o)
for o in [o for o in bpy.data.objects if o not in objs]: bpy.data.objects.remove(o)
print('FEMALE names', sorted(o.name for o in objs))
lo,hi=box([o for o in objs if 'Mammary' in o['zpath']]); print('BREAST box', tuple(round(x,3) for x in lo), tuple(round(x,3) for x in hi))
lo,hi=box([o for o in objs if 'Uterus' in o['zpath']]); print('UTERUS box', tuple(round(x,3) for x in lo), tuple(round(x,3) for x in hi))
export(objs, M+'female.glb', 70_000)
