import bpy, math, zipfile
from pathlib import Path
from math import sin,cos,pi
P=Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
S=bpy.context.scene
S.render.engine='CYCLES'
S.cycles.samples=6
S.cycles.use_denoising=False
S.render.film_transparent=True
S.render.resolution_percentage=100
S.view_settings.view_transform='Standard'
S.render.image_settings.color_mode='RGBA'
S.render.image_settings.file_format='PNG'
S.world=bpy.data.worlds.new('Studio')
bpy.ops.object.camera_add(location=(0,-12,0),rotation=(pi/2,0,0))
cam=bpy.context.object;S.camera=cam;cam.data.type='ORTHO';cam.data.ortho_scale=10
def material(name):
 m=bpy.data.materials.new(name);m.use_nodes=True
 n=m.node_tree.nodes;n.clear()
 def node(kind,x,y):
  o=n.new('ShaderNode'+kind);o.location=(x,y);return o
 link=m.node_tree.links.new
 out=node('OutputMaterial',1100,100);em=node('Emission',900,100)
 link(em.outputs[0],out.inputs[0])
 return m,node,link,em
def flat(name,color):
 m,node,link,em=material(name);em.inputs[0].default_value=(*color,1);return m
def shape(name,verts,depth,m):
 mesh=bpy.data.meshes.new(name);mesh.from_pydata([(x,depth,z) for x,z in verts],[],[list(range(len(verts)))])
 ob=bpy.data.objects.new(name,mesh);S.collection.objects.link(ob);mesh.materials.append(m);return ob
def rect(name,x,z,w,h,r,d,m):
 v=[]
 for i,(a,b) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)]):
  for j in range(25):
   t=pi/2*(i+j/24);v.append((x+a*(w/2-r)+r*cos(t),z+b*(h/2-r)+r*sin(t)))
 return shape(name,v,d,m)
rect('Edge',0,0,9.78,9.78,1.94,3.8,flat('Steel',(.012,.024,.038)))
rect('Terminal',0,0,9.66,9.66,1.89,3.7,flat('Ink',(.0009,.0021,.0048)))
shape('Prompt',[(-3.89,2.1),(-1.65,.57),(-1.65,-.13),(-3.89,-1.66),(-3.89,-.59),(-2.63,.22),(-3.89,1.03)],3,flat('Porcelain',(.88,.946,.965)))
rect('Cursor',-.07,-3.17,2.76,.49,.06,3,flat('Copper',(1,.278,.046)))
bpy.ops.mesh.primitive_uv_sphere_add(segments=192,ring_count=96,radius=2.79,location=(1.44,0,.24))
earth=bpy.context.object;earth.name='Earth | Natural Earth II';earth.rotation_euler[0]=math.radians(26)
mesh=earth.data
uv=mesh.uv_layers.active.data
for f in mesh.polygons:
 f.use_smooth=True
 center=math.atan2(f.center.x,-f.center.y)
 for j in f.loop_indices:
  v=mesh.vertices[mesh.loops[j].vertex_index].co.normalized()
  a=math.atan2(v.x,-v.y) if abs(v.z)<.999999 else center
  a+=round((center-a)/(2*pi))*2*pi
  uv[j].uv=((a+math.radians(21))/(2*pi)+.5,.5+math.asin(max(-1,min(1,v.z)))/pi)
m,node,link,em=material('Earth | daylight and atmosphere');mesh.materials.append(m)
tex=node('TexImage',-1050,300)
file=P/'earth.tif'
if not file.exists():file.write_bytes(zipfile.ZipFile(P.parent/'app/tools/world.zip').read('NE2_50M_SR_W/NE2_50M_SR_W.tif'))
tex.image=bpy.data.images.load(str(file))
tex.image.scale(4096,2048)
tex.image.filepath_raw=str(P/'earth.png');tex.image.file_format='PNG';tex.image.save();tex.image.pack()
def mathnode(op,x,y,a,b):
 o=node('Math',x,y);o.operation=op
 for i,t in enumerate([a,b]):
  if isinstance(t,(int,float)):o.inputs[i].default_value=t
  else:link(t,o.inputs[i])
 return o.outputs[0]
def mix(op,x,y,t,a,b):
 o=node('MixRGB',x,y);o.blend_type=op
 for i,k in enumerate([t,a,b]):
  if isinstance(k,(tuple,int,float)):o.inputs[i].default_value=k
  else:link(k,o.inputs[i])
 return o.outputs[0]
sep=node('SeparateColor',-790,420);link(tex.outputs[0],sep.inputs[0])
sea=mathnode('GREATER_THAN',-590,480,mathnode('SUBTRACT',-780,620,sep.outputs[2],sep.outputs[1]),.033)
seaColor=mix('MULTIPLY',-562,745,1,tex.outputs[0],(.15,.43,.69,1))
ground=mix('MIX',-350,450,sea,tex.outputs[0],seaColor)
geo=node('NewGeometry',-900,-150)
light=node('VectorMath',-570,-130);light.operation='DOT_PRODUCT';light.inputs[1].default_value=(-.68,-.52,.62);link(geo.outputs['Normal'],light.inputs[0])
lit=mathnode('MAXIMUM',-350,-110,light.outputs['Value'],.0)
power=mathnode('ADD',-120,-110,mathnode('MULTIPLY',-300,-300,lit,1.38),.084)
noise=node('TexNoise',-900,-520);noise.inputs['Scale'].default_value=7;noise.inputs['Detail'].default_value=8;noise.inputs['Roughness'].default_value=.67;noise.inputs['Distortion'].default_value=.45
clouds=mathnode('MAXIMUM',-330,-550,0,mathnode('SUBTRACT',-550,-550,noise.outputs[0],.542))
sky=mix('MIX',40,410,mathnode('MULTIPLY',-95,-470,clouds,4.2),ground,(.93,.98,1,1))
shaded=mix('MULTIPLY',270,250,1,sky,power)
weight=node('LayerWeight',30,-260);weight.inputs[0].default_value=.5
rim=mathnode('POWER',240,-210,weight.outputs['Facing'],3.8)
color=mix('ADD',550,180,1,shaded,mix('MULTIPLY',460,-90,1,rim,(.22,.65,1.25,1)))
link(color,em.inputs[0])
S.render.resolution_x=S.render.resolution_y=1024
S.render.filepath=str(P/'GeoLoom.png')
bpy.ops.wm.save_as_mainfile(filepath=str(P/'GeoLoom.blend'),compress=True)
for size in [512,1024,256,128,64,48,32,24,16]:
 S.render.resolution_x=S.render.resolution_y=size
 S.cycles.samples=6 if size>=256 else 48
 if size<=64:
  earth.scale=(1.02,)*3
  bpy.data.objects['Cursor'].scale.z=1.05
 S.render.filepath=str(P/('GeoLoom.png' if size==1024 else str(size)+'.png'))
 bpy.ops.render.render(write_still=True)

