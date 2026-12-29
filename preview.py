import bpy as b, json,os,math
from mathutils import Matrix,Vector
b.ops.wm.read_factory_settings(use_empty=True)
s=b.context.scene
s.frame_end=97
s.render.fps=24
b.context.preferences.filepaths.save_version=0
def chunks(a):return list(zip(*[iter(a)]*3))
m=b.data.materials.new('Archer paint');m.use_nodes=True
nodes=m.node_tree.nodes
attr=nodes.new('ShaderNodeVertexColor');attr.layer_name='Paint'
m.node_tree.links.new(attr.outputs[0],nodes.get('Principled BSDF').inputs[0])
for part in json.load(open('duel-preview.json')):
 name=['Nightwing','Dreadhorn'][part['i']]
 mesh=b.data.meshes.new(name)
 vertices=chunks(part['v'])
 mesh.from_pydata(vertices,[],chunks(part['f'] or range(len(vertices))))
 mesh.materials.append(m)
 col=mesh.color_attributes.new(name='Paint',type='FLOAT_COLOR',domain='POINT')
 colors=chunks(part['c'])
 for i,c in enumerate(col.data):c.color=(*colors[i%len(colors)],1)
 o=b.data.objects.new(name,mesh);s.collection.objects.link(o)
 prev=None
 for j,frame in enumerate(part['frames']):
  mat=Matrix.Rotation(math.pi/2,4,'X')@Matrix([frame[k:k+4] for k in range(0,16,4)]).transposed()
  pos,q,scale=mat.decompose()
  if prev and prev.dot(q)<0:q.negate()
  prev=q
  o.rotation_mode='QUATERNION';o.location=pos;o.rotation_quaternion=q;o.scale=scale
  for prop in ['location','rotation_quaternion','scale']:o.keyframe_insert(data_path=prop,frame=1+j*3)
def aim(o):o.rotation_euler=(Vector((0,0,2.79))-o.location).to_track_quat('-Z','Y').to_euler()
for pos,power,color in [((-4,-6,8),900,(1,.88,.76)),((4,-4,5),430,(.67,.8,1)),((0,3,7),1300,(.4,.7,1))]:
 b.ops.object.light_add(type='AREA',location=pos);o=b.context.object;o.data.energy=power;o.data.color=color;o.data.size=4;aim(o)
b.ops.object.camera_add(location=(0,-16,4.4));s.camera=b.context.object;aim(s.camera);s.camera.data.type='ORTHO';s.camera.data.ortho_scale=8.5
s.world=b.data.worlds.new('Night');s.world.node_tree.nodes.get('Background').inputs[0].default_value=(.011,.024,.047,1)
s.render.engine='CYCLES';s.cycles.samples=8;s.cycles.use_denoising=True;s.render.resolution_x=960;s.render.resolution_y=720;s.render.resolution_percentage=100
s.frame_set(1)
for area in b.context.screen.areas:
 if area.type=='VIEW_3D':
  space=area.spaces.active;space.region_3d.view_perspective='CAMERA';space.overlay.show_overlays=False;space.shading.color_type='VERTEX'
s.render.filepath=os.path.abspath('Arrowbound.png')
b.ops.wm.save_as_mainfile(filepath=os.path.abspath('Arrowbound.blend'))
b.ops.render.render(write_still=True)
