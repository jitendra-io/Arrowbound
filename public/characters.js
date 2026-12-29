import * as T from './three.module.js';

// Batch rigid ornaments by joint so a detailed mask still costs one draw call.
function batch(parent) {
  const xyz = [], rgb = [];
  function part(geometry, color, point, scale, angle = 0) {
    geometry.scale(...scale).rotateZ(angle).translate(...point);
    const pos = geometry.attributes.position, tint = new T.Color(color);
    for (let i = 0; i < (geometry.index?.count ?? pos.count); i++) {
      const j = geometry.index ? geometry.index.getX(i) : i;
      xyz.push(pos.getX(j), pos.getY(j), pos.getZ(j));
      rgb.push(tint.r, tint.g, tint.b);
    }
    geometry.dispose();
  }
  return {
    gem: (...args) => part(new T.IcosahedronGeometry(1, 1), ...args),
    cut: (...args) => part(new T.OctahedronGeometry(), ...args),
    spike(a, b, r, end, color) {
      const v = new T.Vector3(...b).sub(new T.Vector3(...a));
      const center = new T.Vector3(...a).addScaledVector(v, .5);
      const g = new T.CylinderGeometry(end, r, v.length(), 9);
      g.applyQuaternion(new T.Quaternion().setFromUnitVectors(T.Object3D.DEFAULT_UP, v.normalize()));
      part(g, color, center.toArray(), [1,1,1]);
    },
    finish() {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
      g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
      g.computeVertexNormals();
      const obj = new T.Mesh(g, new T.MeshStandardMaterial({vertexColors:true, roughness:.66}));
      parent.add(obj);
      return obj;
    }
  };
}

export function outfit({armor, head, limbs, boots}, demon) {
  const shell = demon ? 0x401a27 : 0x10394b;
  const metal = demon ? 0xc36a32 : 0xe1b563;
  const cloth = demon ? 0xad2026 : 0x038d91;
  const light = demon ? 0xff4511 : 0x59fff2;
  const bone = 0xf6d8a4, voidColor = 0x100f1c;
  const mask = batch(head), chest = batch(armor);
  const face = new T.Group(), body = new T.Group();
  head.add(face); armor.add(body);
  mask.gem(demon ? bone : shell, [0,.05,0],[.53,.56,.45]);
  mask.gem(voidColor,[0,-.08,.31],[.433,.36,.171]);
  chest.gem(shell,[0,2.68,0],[.45,.75,.325]);
  chest.gem(cloth,[0,3.36,0],[.51,.19,.4]);
  chest.gem(metal,[0,2.2,0],[.405,.095,.32]);
  chest.cut(metal,[0,3.03,.354],[.16,.24,.07]);
  chest.cut(light,[0,3.03,.405],[.092,.154,.038]);
  if (demon) {
    mask.gem(bone,[0,-.412,.225],[.35,.154,.207]);
    mask.gem(bone,[0,-.18,.36],[.313,.103,.145]);
    mask.cut(voidColor,[0,-.152,.502],[.063,.097,.03]);
    for (let i=-3;i<=3;i++) {
      const x=i*.075, z=.486-x*x;
      mask.spike([x,-.23,z],[x,Math.abs(i)===3?-.411:-.328,z],.043,.004,bone);
      mask.spike([x,-.401,z-.029],[x,-.337,z],.038,.004,bone);
    }
  } else {
    mask.cut(metal,[0,.333,.39],[.152,.314,.083]);
    mask.cut(light,[0,.335,.465],[.067,.15,.04]);
    mask.cut(0x167481,[0,-.24,.393],[.395,.334,.15]);
    mask.cut(metal,[0,-.155,.516],[.073,.216,.052]);
  }
  const eyes = [];
  for (const side of [-1,1]) {
    const p = (x,y,z) => [x*side,y,z];
    const eye = new T.Mesh(new T.OctahedronGeometry(),new T.MeshBasicMaterial({color:light}));
    eye.position.set(...p(.2,.006,.484)); eye.rotation.z=side*.32;
    eye.scale.set(.147,.056,.032); face.add(eye); eyes.push(eye);
    mask.cut(demon ? bone : metal,p(.253,.14,.427),[.316,.094,.085],side*.38);
    chest.gem(metal,p(.46,3.13,0),[.306,.232,.343]);
    chest.gem(shell,p(.48,3.19,.012),[.302,.216,.341]);
    if (demon) {
      mask.gem(bone,p(.353,-.155,.321),[.15,.11,.12],side*.48);
      let last = p(.36,.224,0);
      for (let i=1;i<=14;i++) {
        const t=i/14;
        const next=p(.36+.68*Math.sin(t*2.13),.224+.98*t*t,-.22*Math.sin(t*4));
        mask.spike(last,next,.212*(1.08-t),.165*(1-t),i===3||i===6?metal:0x622936);
        last=next;
      }
      for(let i=0;i<3;i++) chest.spike(p(.47+i*.097,3.28,.03),p(.64+i*.176,3.65-i*.11,.025),.105,0,bone);
      for(let i=0;i<5;i++) chest.spike(p(.376-i*.017,3.08-i*.144,.162),p(.041,2.93-i*.144,.321),.066,.036,bone);
    } else {
      for(let i=0;i<3;i++) {
        mask.cut(i===1?metal:cloth,p(.51,.24-i*.133,.071),[.122,.519-i*.052,.091],-side*(.49+i*.21));
        chest.cut(i===0?metal:cloth,p(.229,2.954-i*.205,.271),[.301,.106,.102],side*.51);
      }
    }
  }
  face.add(mask.finish()); body.add(chest.finish());
  const cape = batch(body);
  for(const side of [-1,1]) cape.cut(cloth,[side*.228,-.84,0],[.355,1.16,.088],side*.13);
  const tails = cape.finish(); tails.position.set(0,3.29,-.296);
  const trims = limbs.map((segment,i)=>{
    const trim = batch(segment);
    trim.spike([0,-.29,0],[0,.26,0],.97,.83,i%2 ? shell : cloth);
    for(const y of [-.29,.22]) trim.spike([0,y,0],[0,y+.07,0],1.02,1.02,metal);
    if(i===1 || i===3) trim.gem(shell,[0,.47,0],[1,.169,1]);
    return trim.finish();
  });
  const suit = new T.MeshStandardMaterial({color:demon?0x4a2630:0x16293a});
  return {
    show(on) {
      face.visible=body.visible=on;
      for (const trim of trims) trim.visible=on;
      if(on) for(const piece of [...limbs,...boots]) piece.material=suit;
    },
    animate(time,speed,hit,draw) {
      const breath=Math.sin(time*(demon?2.6:2));
      body.position.y=.026*breath;
      head.position.y=4.05+.026*breath;
      tails.rotation.x=.29+.064*Math.sin(time*3)+Math.abs(speed)*.058+hit*.45;
      tails.rotation.z=-speed*.068+.044*Math.sin(time*2.4);
      const blink = demon ? 1+.18*breath : Math.min(1, Math.abs((time%4.7)-2)*14);
      for (const eye of eyes) eye.scale.y=.056*(draw ? .68 : blink);
    }
  };
}

