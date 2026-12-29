"""Build the Emerald Wilds and export reusable instanced mesh data for Arrowbound."""
import bpy as b, math, random, json, os
from mathutils import Vector as V
from math import sin,cos,pi
b.ops.wm.read_factory_settings(use_empty=True)
b.context.preferences.filepaths.save_version=0
s=b.context.scene
random.seed(804)
r=random.uniform
assets={}
meshes={}
def begin():
 global verts,faces,colors
 verts=[];faces=[];colors=[]
def face(ids,c):
 faces.append(ids);colors.append(c)
def tube(a,z,w,h,c,n=7):
 a,z=V(a),V(z);d=(z-a).normalized();u=d.orthogonal().normalized();v=d.cross(u)
 k=len(verts)
 for p,radius in [(a,w),(z,h)]:
  for i in range(n):
   t=2*pi*i/n;verts.append(p+radius*(u*cos(t)+v*sin(t)))
 for i in range(n):
  j=(i+1)%n
  face([k+i,k+j,k+j+n,k+i+n],c)
def blade(base,angle,length,rise,drop,width,c,steps=5):
 base=V(base);d=V((cos(angle),sin(angle),0));v=V((-d.y,d.x,.12));up=V((0,0,1))
 for j in range(steps+1):
  t=j/steps;mid=base+d*(length*t)+up*(rise*t-drop*t*t)
  w=width*(sin(pi*t)**.74+.008);k=len(verts)
  verts.extend([mid-v*w,mid+up*w*.36,mid+v*w])
  if j:
   face([k-3,k,k+1,k-2],c);face([k-2,k+1,k+2,k-1],c)
def finish(name):
 m=b.data.meshes.new(name);m.from_pydata(verts,[],faces);m.update()
 for c in sorted(set(colors)):
  key='%06x'%c
  mat=b.data.materials.get(key) or b.data.materials.new(key)
  mat.diffuse_color=tuple((((c>>i)&255)/255)**2.2 for i in (16,8,0))+(1,)
  mat.use_nodes=True
  shader=mat.node_tree.nodes.get('Principled BSDF')
  shader.inputs['Base Color'].default_value=mat.diffuse_color
  shader.inputs['Roughness'].default_value=.81
  m.materials.append(mat)
 palette=sorted(set(colors))
 for f,c in zip(m.polygons,colors):f.material_index=palette.index(c)
 m.calc_loop_triangles()
 meshes[name]=m
 assets[name]=dict(v=[round(a,4) for p in m.vertices for a in (p.co.x,p.co.z,-p.co.y)],f=[a for t in m.loop_triangles for a in (*t.vertices,colors[t.polygon_index])],instances=[])
def place(name,x,y,z,angle=0,size=1):
 o=b.data.objects.new(name,meshes[name]);s.collection.objects.link(o);o.location=(x,y,z);o.rotation_euler.z=angle;o.scale=(size,)*3
 assets[name]['instances'].append([round(a,3) for a in (x,z,-y,angle,size)])
begin()
for j in range(13):
 h=j*1.13;w=.19-j*.006
 for z0,z1,a,bw,c in [(0,.04,1.09,1.08,0x394622),(.04,.083,1.08,1,0xb1af62),(.083,1.08,1,.967,0x657e32),(1.08,1.13,.967,1.09,0x415523)]:
  tube((0,0,h+z0),(0,0,h+z1),a*w,bw*w,c,6)
 if j in (4,6,9,11):
  a=j*2.4;end=(1.26*cos(a),1.26*sin(a),h+.74)
  tube((0,0,h),end,.044,.013,0x617c30)
  for i in range(9):blade(end,a+i*.79,r(.52,1.23),r(.3,1),.86,.094,random.choice([0x749931,0x3a6b26,0x9cb938]),3)
finish('Bamboo')
begin()
for i in range(12):
 a=i*2.4;length=r(.55,1.64);rise=3.4-length
 blade((0,0,0),a,length,rise,1.34,.17*length,random.choice([0x437819,0x669527,0x2f6929,0x8ab43a,0x345f17]),7)
finish('Birds nest')
begin()
for i in range(7):
 a=i*2.4;d=V((cos(a),sin(a),0));length=r(.89,1.65);rise=3.95-length
 prev=V((0,0,0))
 for j in range(1,9):
  t=j/8;p=d*t*length+V((0,0,rise*t-1.52*t*t))
  tube(prev,p,.014,.012,0x9ebc48,3);prev=p
  for side in (-1,1):
   blade(p,a+side*1.12,.31*sin(t*pi*.94),.18-.2*t,.08,.049,0x629126 if i%2 else 0x95b335,2)
finish('Fern')
begin()
for i in range(4):
 a=i*2.4;end=(.35*cos(a),.35*sin(a),r(.84,1.54))
 tube((0,0,0),end,.022,.014,0x42621e,4)
 for k in range(6):
  blade(end,a+k*pi/3,.18,.34,.19,.068,0xff5621 if k%2 else 0xffb21d,3)
finish('Torch ginger')
begin()
for i in range(10):
 a=i*2.4
 blade((0,0,0),a,r(1.7,3.2),r(.3,1.4),1.22,r(.37,.78),random.choice([0x24491b,0x3e6719,0x578321,0x7b9f29]))
finish('Canopy')
begin()
for j in range(12):
 x=j-6
 def branch(t):return (t,.34*sin(t),1.5-.042*t*t+.21*sin(1.7*t))
 tube(branch(x),branch(x+1),.46,.49,0x45371e,9)
 tube(V(branch(x))+V((0,0,.25)),V(branch(x+1))+V((0,0,.25)),.35,.39,0x4d6723,8)
 if j%3!=0:
  prev=V(branch(x))
  for i in range(random.randint(4,11)):
   p=prev+V((.07*sin(i),.024,-.24))
   tube(prev,p,.023,.023,0x435824,4)
   blade(p,2.4*i,.19,.033,.156,.076,0x67902a,2);prev=p
finish('Hanging garden')
begin()
for z in [-.095,.045]:
 for x,y in [(-2,-.165),(2,-.165),(2,.165),(-2,.165)]:verts.append((x,y,z))
face([4,5,6,7],0x936339)
for i in range(4):face([i,(i+1)%4,(i+1)%4+4,i+4],0x50321a)
finish('Sleeper')
for side in [-1,1]:
 for i in range(62):
  y=r(-12,90);x=side*r(5.4,15)
  place('Bamboo',x,y,-.38,r(0,6),r(.77,1.42))
  place('Canopy',x*.81,y,r(7.7,12),r(0,6),r(1.1,1.9))
 for i in range(112):
  y=r(-10,85);x=side*r(4.25,8.5)
  place('Birds nest',x,y,-.14,r(0,6),r(.75,1.62))
 for i in range(39):
  y=r(-8,83)
  place('Fern',side*r(3.86,5.9),y,-.09,r(0,6),r(.76,1.32))
  if i%2:place('Torch ginger',side*r(3.9,5.3),y,0,r(0,6),r(.8,1.45))
for y in [15,34,56,72]:
 place('Hanging garden',0,y,8.55)
 for x in [-5,-3,3,5]:place('Canopy',x,y,9.94,r(0,6),.94)
for i in range(55):
 y=i*1.48
 if i%6<4:place('Sleeper',.46*sin(y*.23),y,0,r(-.045,.045),r(.9,1.05))
for side in [-1,1]:
 for i in range(67):
  place('Canopy',side*r(10,19),r(-12,92),r(.3,7),r(0,6),r(1.2,2.2))
 for y in [2,9,18,27,41,52,66,78]:
  place('Bamboo',side*r(4.78,5.8),y,-.24,r(0,6),r(1.19,1.65))
  place('Birds nest',side*r(4.15,4.7),y,0,r(0,6),r(1.38,1.7))
 for i in range(40):
  place('Canopy',r(-11,11),-14 if side<0 else 88,r(.4,10),r(0,6),r(1.4,2.6))
for y in [9,23,40,62,78]:
 for x in [-3,0,3]:place('Canopy',x,y,11,r(0,6),1.8)
begin()
for j in range(9):
 blade((r(-.45,.45),r(-.4,.4),0),r(0,6),r(.12,.36),.07,.06,.048,random.choice([0x988134,0x6c4819,0x597529]),3)
finish('Leaf litter')
for i in range(175):
 y=r(-6,82)
 place('Leaf litter',random.choice([-1,1])*r(1.65,3.56)+.46*sin(y*.23),y,-.064,r(0,6),r(.7,1.36))
with open('public/grove-data.js','w') as f:
 f.write('// Generated in Blender by grove.py\nexport default '+json.dumps(assets,separators=(',',':'))+';\n')
begin()
for i in range(-20,20):
 start=len(verts);verts.extend([(i,-20,-.08),(i+1,-20,-.08),(i+1,105,-.08),(i,105,-.08)])
 face(list(range(start,start+4)),0x815d3c if -2<=i<2 else 0x334b1c)
finish('Forest floor');place('Forest floor',0,0,0)
for key in ['815d3c','334b1c','936339']:
 mat=b.data.materials[key];tree=mat.node_tree;nodes=tree.nodes
 noise=nodes.new('ShaderNodeTexNoise');noise.inputs['Scale'].default_value=6;noise.inputs['Detail'].default_value=6
 tree.links.new(nodes.new('ShaderNodeTexCoord').outputs['Object'],noise.inputs['Vector'])
 ramp=nodes.new('ShaderNodeValToRGB')
 for el,k in zip(ramp.color_ramp.elements,[.18,1.55]):
  el.color=tuple(c*k for c in mat.diffuse_color[:3])+(1,);el.position=.29 if k<1 else .71
 tree.links.new(noise.outputs[0],ramp.inputs[0]);tree.links.new(ramp.outputs[0],nodes.get('Principled BSDF').inputs['Base Color'])
for x,y,w,power in [(-2,2,5,780),(1,11,4,1600),(-2,21,5,1200),(0,36,6,900)]:
 b.ops.object.light_add(type='AREA',location=(x,y,6.9))
 lamp=b.context.object;lamp.data.energy=power*.68;lamp.data.size=w;lamp.data.color=(1,.91,.63)
 lamp.rotation_euler=(V((-x*.7,y-3,0))-lamp.location).to_track_quat('-Z','Y').to_euler()
s.world=b.data.worlds.new('Haze');s.world.node_tree.nodes.get('Background').inputs[0].default_value=(.19,.26,.17,1)
b.ops.object.light_add(type='SUN',location=(-9,18,20));sun=b.context.object;sun.rotation_euler=(.56,-.46,0);sun.data.energy=5;sun.data.angle=.12;sun.data.color=(1,.9,.63)
b.ops.object.camera_add(location=(0,-6,2.34));cam=b.context.object;s.camera=cam;cam.rotation_euler=(V((0,19,3.3))-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.lens=31
b.ops.mesh.primitive_cube_add(size=2,location=(0,39,9))
fog=b.context.object;fog.scale=(22,55,13);fog.display_type='WIRE'
mist=b.data.materials.new('Filtered sunlight');mist.use_nodes=True
nodes=mist.node_tree.nodes;nodes.remove(nodes.get('Principled BSDF'))
vol=nodes.new('ShaderNodeVolumeScatter');vol.inputs['Density'].default_value=.006;vol.inputs['Anisotropy'].default_value=.24
mist.node_tree.links.new(vol.outputs[0],nodes.get('Material Output').inputs['Volume']);fog.data.materials.append(mist)
s.view_settings.look='AgX - Medium High Contrast';s.render.engine='CYCLES';s.cycles.samples=16;s.cycles.max_bounces=3;s.cycles.use_denoising=True;s.render.resolution_x=960;s.render.resolution_y=540;s.render.resolution_percentage=100
s.render.filepath=os.path.abspath('EmeraldWilds.png')
for area in b.context.screen.areas:
 if area.type=='VIEW_3D':
  space=area.spaces.active;space.region_3d.view_perspective='CAMERA';space.overlay.show_overlays=False;space.shading.color_type='MATERIAL'
b.ops.wm.save_as_mainfile(filepath=os.path.abspath('EmeraldWilds.blend'))
b.ops.render.render(write_still=True)

