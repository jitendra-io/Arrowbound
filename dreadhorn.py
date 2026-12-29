import bpy as b,math,os
from math import sin,cos,pi
from mathutils import Vector as V
b.ops.wm.read_factory_settings(use_empty=True)
s=b.context.scene
def mat(name,c,e=0):
 m=b.data.materials.new(name);m.diffuse_color=(*c,1);m.use_nodes=True
 p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*c,1);p.inputs['Roughness'].default_value=.55
 p.inputs['Emission Color'].default_value=(*c,1);p.inputs['Emission Strength'].default_value=e
 return m
iv=mat('Ancient ivory',(.51,.355,.21)); black=mat('Void',(.005,.002,.002));horn=mat('Scorched keratin',(.09,.043,.032));fire=mat('Hellfire',(1,.018,.002),14);stone=mat('Basalt',(.021,.025,.034))
def ball(p,r,m=iv,a=0):
 b.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=16,location=p)
 o=b.context.object;o.scale=r;o.rotation_euler.y=a;o.data.materials.append(m)
 for f in o.data.polygons:f.use_smooth=True
 return o
def tube(P,R,m=iv,name='Bone',n=12):
 P=list(map(V,P));verts=[];faces=[];u=V((0,1,0))
 for i,p in enumerate(P):
  d=(P[min(i+1,len(P)-1)]-P[max(0,i-1)]).normalized()
  if abs(u.dot(d))>.99:u=V((1,0,0))
  v=d.cross(u).normalized();u=v.cross(d)
  for j in range(n):
   t=2*pi*j/n;verts.append(p+R[i]*(u*cos(t)+v*sin(t)))
   if i:
    k=i*n+j;l=i*n+(j+1)%n;faces.append((k-n,l-n,l,k))
 faces.extend([tuple(reversed(range(n))),tuple(range(len(verts)-n,len(verts)))])
 mesh=b.data.meshes.new(name);mesh.from_pydata(verts,[],faces);mesh.materials.append(m)
 o=b.data.objects.new(name,mesh);s.collection.objects.link(o)
 for f in mesh.polygons:f.use_smooth=True
def bone(a,c,r):
 tube([V(a).lerp(V(c),t) for t in [0,.045,.15,.5,.85,.96,1]],[r*x for x in [1,1.35,.82,.65,.85,1.3,1]])
for i in range(19):
 z=3.55+i*.148;ball((0,.17+.09*sin(i*.34),z),(.165,.16,.096))
ball((0,0,6.82),(.57,.49,.62));ball((0,-.23,6.48),(.375,.32,.35))
ball((0,-.36,6.15),(.335,.167,.235),black)
ball((0,-.39,5.99),(.302,.17,.104))
for h in [-1,1]:
 def p(x,y,z):return (x*h,y,z)
 def T(points,r,m=iv,name='Bone'):tube([p(*q) for q in points],r,m,name)
 P=[];R=[]
 for i in range(121):
  t=i/120;P.append(p(.39+1.34*sin(t*2.28)+.34*sin(t*6.28),.08+.44*sin(t*4.9),7.04+2.23*t-.33*sin(6*t)))
  R.append(.38*(1-t)**.82*(1+.065*sin(40*pi*t))+.002)
 tube(P,R,horn,'Crown horn',24)
 for i in [5,10,15]:
  tube(P[i:i+3],[R[i]*1.04,R[i]*1.08,R[i]*1.04],iv,'Horn collar',24)
 ball(p(.255,-.44,6.76),(.235,.103,.172),black,-h*.37)
 ball(p(.222,-.539,6.75),(.087,.024,.034),fire,-h*.37)
 T([(.025,-.49,6.81),(.19,-.54,6.9),(.46,-.4,7.006),(.68,-.23,7.16)],[.062,.105,.102,.002])
 ball(p(.059,-.55,6.48),(.057,.035,.112),black,h*.23)
 T([(.51,-.24,6.7),(.46,-.43,6.53),(.29,-.48,6.42)],[.08,.112,.045])
 T([(.42,-.13,6.47),(.36,-.22,6.05),(.23,-.43,5.98),(.01,-.49,5.97)],[.07,.084,.085,.075])
 for j in range(4):
  x=.042+j*.079;y=-.556+x*x
  T([(x,y,6.32),(x,y-.015,6.08 if j==3 else 6.17)],[.051,.009])
  T([(x,y,6.027),(x,y,6.147)],[.043,.006])
 for i in range(9):
  w=.8+.22*sin(i*.5)-.027*i;z=5.77-i*.177
  T([(.06,.23,z),(w*.65,.31,z+.06),(w,.04,z-.07),(w*.94,-.27,z-.18),(w*.57,-.48,z-.29),(min(.095+i**4*.000045,w*.47),-.49,z-.18)],[.055,.072,.074,.065,.05,.034 if i<6 else .002])
 T([(.02,-.45,5.68),(.55,-.29,5.84),(1.14,.01,5.8)],[.086,.077,.127])
 ball(p(1.12,0,5.73),(.22,.2,.21))
 for j in range(3):
  T([(.91+j*.14,.05,5.76),(1.03+j*.2,.08,6.01),(1.18+j*.28,.14,6.43-j*.16)],[.139,.086,.002],horn)
 A=p(1.15,0,5.68);B=p(1.53,.04,4.38);C=p(1.73,-.47,3.23)
 bone(A,B,.147)
 for k in [-1,1]:bone(p(1.53+k*.083,.04,4.38),p(1.73+k*.065,-.47,3.23),.078)
 for j in range(5):
  x=1.47+.122*j;z=2.98+.057*abs(j-2)
  bone(C,p(x,-.54,z),.055)
  T([(x,-.54,z),(x+.04,-.62,z-.21),(x+.035,-.73,z-.36),(x-.04,-.85,z-.49)],[.058,.048,.037,.002],horn if j==0 else iv)
 ball(p(.435,.08,3.63),(.245,.24,.44),iv,h*.65)
 T([(.65,.05,3.76),(.54,-.13,3.32),(.29,-.25,3.1),(.01,-.27,3.32),(.23,.06,3.62)],[.15,.14,.09,.086,.125])
 bone(p(.54,0,3.34),p(.65,-.22,1.82),.181)
 ball(p(.65,-.32,1.81),(.155,.125,.19))
 bone(p(.65,-.19,1.75),p(.83,.02,.28),.14)
 bone(p(.815,-.14,1.69),p(.954,.02,.28),.059)
 ball(p(.85,0,.19),(.185,.25,.15))
 for j in range(5):
  x=.71+.093*j
  bone(p(.85,0,.23),p(x,-.41,.1),.058)
  T([(x,-.41,.1),(x+.025,-.55,.115),(x+.05,-.77+j*.04,.04)],[.065,.06,.003])
tube([(0,-.46,5.73),(0,-.51,5.35),(0,-.49,4.62),(0,-.48,4.27)],[.14,.105,.085,.008])
b.ops.mesh.primitive_cylinder_add(vertices=96,radius=2.38,depth=.21,location=(0,0,-.105));o=b.context.object;o.data.materials.append(stone);mod=o.modifiers.new('Edge','BEVEL');mod.width=.06;mod.segments=3
def aim(o,t):o.rotation_euler=(V(t)-o.location).to_track_quat('-Z','Y').to_euler()
for pos,color,power in [((-4,-5,10),(1,.74,.48),1050),((4,2,8),(.23,.55,1),1700),((-3,3,6),(1,.054,.012),1350),((2,-4,3),(.45,.63,1),200)]:
 b.ops.object.light_add(type='AREA',location=pos);o=b.context.object;o.data.energy=power;o.data.color=color;o.data.size=4;aim(o,(0,0,5))
b.ops.object.camera_add(location=(2.8,-20,6.4));s.camera=b.context.object;aim(s.camera,(0,0,4.63));s.camera.data.type='ORTHO';s.camera.data.ortho_scale=10.3
s.world=b.data.worlds.new('Midnight');s.world.color=(.009,.014,.026)
s.world.node_tree.nodes.get('Background').inputs[0].default_value=(.004,.007,.016,1);b.context.preferences.filepaths.save_version=0;s.render.engine='CYCLES';s.cycles.samples=12;s.cycles.use_denoising=True;s.render.resolution_x=720;s.render.resolution_y=1080;s.render.resolution_percentage=100
s.render.filepath=os.path.abspath('Dreadhorn.png')
for area in b.context.screen.areas:
 if area.type=='VIEW_3D':
  area.spaces.active.region_3d.view_perspective='CAMERA';area.spaces.active.overlay.show_overlays=False;area.spaces.active.shading.color_type='MATERIAL'
b.ops.wm.save_as_mainfile(filepath=os.path.abspath('Dreadhorn.blend'))
b.ops.render.render(write_still=True)

