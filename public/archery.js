import * as T from './three.module.js';

const up = new T.Vector3(0, 1, 0);
const nockX = 0.093;
const nockY = 0.105;
const arrowLength = 1.17;
const metal = color => new T.MeshStandardMaterial({ color, metalness: 0.64, roughness: 0.31 });
const leather = color => new T.MeshStandardMaterial({ color, roughness: 0.88 });

function add(parent, geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new T.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function link(mesh, a, b, width) {
  const delta = b.clone().sub(a);
  mesh.position.copy(a).lerp(b, 0.5);
  mesh.quaternion.setFromUnitVectors(up, delta.clone().normalize());
  mesh.scale.set(width, delta.length(), width);
}

function sectionPath(side, flex) {
  return new T.CatmullRomCurve3([
    new T.Vector3(0, side * 0.16, 0.015),
    new T.Vector3(-0.055, side * 0.42, -0.115 + flex * 0.018),
    new T.Vector3(-0.092, side * 0.76, -0.16 + flex * 0.12),
    new T.Vector3(-0.043, side * (1.08 - flex * 0.09), -0.025 + flex * 0.25),
    new T.Vector3(-0.014, side * (1.26 - flex * 0.14), 0.14 + flex * 0.31)
  ]);
}

function limbGeometry(path, inset) {
  const vertices = [];
  const indices = [];
  const bevel = [[-0.7, -1], [0.7, -1], [1, -0.64], [1, 0.64], [0.7, 1], [-0.7, 1], [-1, 0.64], [-1, -0.64]];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const point = path.getPoint(t);
    const tangent = path.getTangent(t);
    const depthAxis = new T.Vector3(0, -tangent.z, tangent.y).normalize();
    const width = T.MathUtils.lerp(0.143, 0.022, t ** 0.71) * (inset ? 0.70 : 1);
    const thickness = T.MathUtils.lerp(0.074, 0.014, t) * (inset ? 0.22 : 1);
    for (const [x, z] of bevel) {
      const corner = point.clone().addScaledVector(depthAxis, z * thickness + (inset ? -Math.sign(tangent.y) * thickness * 5.0 : 0));
      vertices.push(corner.x + x * width, corner.y, corner.z);
    }
    if (i === 0) continue;
    for (let j = 0; j < 8; j++) {
      const start = (i - 1) * 8;
      const next = (j + 1) % 8;
      indices.push(start + j, start + next, start + 8 + j, start + next, start + 8 + next, start + 8 + j);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function flexibleLimb(parent, side) {
  const rest = sectionPath(side, 0);
  const drawn = sectionPath(side, 1);
  const tipRest = rest.getPoint(1);
  const tipDrawn = drawn.getPoint(1);
  const armor = metal(0x253038);
  const edge = metal(0xa88754);
  armor.side = edge.side = T.DoubleSide;
  const segments = [armor, edge].map((material, index) => {
    const relaxed = limbGeometry(rest, index === 1);
    const bent = limbGeometry(drawn, index === 1);
    relaxed.morphAttributes.position = [bent.attributes.position];
    relaxed.morphAttributes.normal = [bent.attributes.normal];
    return add(parent, relaxed, material);
  });
  const knot = add(parent, new T.SphereGeometry(0.034, 8, 6), edge);
  return amount => {
    segments.forEach(part => { part.morphTargetInfluences[0] = amount; });
    knot.position.copy(tipRest).lerp(tipDrawn, amount);
    return knot.position;
  };
}

function makeGlove(parent, clasp) {
  const glove = new T.Group();
  parent.add(glove);
  const padded = leather(0x2b3638);
  const fabric = leather(0x35413f);
  const seam = leather(0x7d8070);
  const skin = leather(0x9a6550);
  const spherical = new T.SphereGeometry(1, 12, 8);
  if (!clasp) {
    const sleeve = add(glove, spherical, fabric, -0.085, -0.39, 0.34);
    sleeve.scale.set(0.16, 0.197, 0.47);
    sleeve.rotation.x = 0.49;
    const wrist = add(glove, spherical, skin, -0.055, -0.195, 0.205);
    wrist.scale.set(0.115, 0.106, 0.16);
    const cuff = add(glove, new T.CylinderGeometry(0.134, 0.123, 0.117, 12), seam, -0.056, -0.166, 0.184);
    cuff.rotation.x = 0.93;
  } else {
    const sleeve = add(glove, spherical, fabric, 0.18, -0.28, 0.30);
    sleeve.scale.set(0.135, 0.165, 0.38);
    sleeve.rotation.set(0.67, 0.34, 0);
    const wrist = add(glove, spherical, seam, 0.052, -0.157, 0.136);
    wrist.scale.set(0.105, 0.10, 0.13);
    wrist.rotation.x = 0.48;
  }
  add(glove, spherical, padded, -0.045, -0.064, 0.036).scale.set(0.105, 0.162, 0.115);
  for (let i = 0; i < 4; i++) {
    const finger = add(glove, spherical, i % 2 ? padded : fabric, 0.002, -0.115 + i * 0.049, -0.034);
    finger.scale.set(0.10 - i * 0.008, 0.031, 0.05);
    finger.rotation.z = -0.17;
  }
  add(glove, spherical, padded, 0.046, 0.019, 0.044).scale.set(0.108, 0.041, 0.052);
  return glove;
}

export function makeFirstPersonBow(world) {
  const root = new T.Group();
  world.add(root);
  const upper = flexibleLimb(root, 1);
  const lower = flexibleLimb(root, -1);
  const grip = leather(0x1b2425);
  const hardware = metal(0xb69b68);
  add(root, new T.CylinderGeometry(0.075, 0.081, 0.38, 12), grip);
  for (let i = 0; i < 7; i++) {
    const wrap = add(root, new T.TorusGeometry(0.074, 0.009, 5, 14), leather(i % 2 ? 0x45463c : 0x353932), 0, i * 0.041 - 0.123);
    wrap.rotation.x = Math.PI / 2 + 0.09;
  }
  add(root, new T.BoxGeometry(0.155, 0.05, 0.127), hardware, 0, 0.188);
  add(root, new T.BoxGeometry(0.155, 0.05, 0.127), hardware, 0, -0.188);
  add(root, new T.BoxGeometry(0.13, 0.026, 0.10), hardware, 0.066, nockY - 0.018);
  makeGlove(root, false);
  const drawingHand = makeGlove(root, true);
  const cord = new T.MeshStandardMaterial({ color: 0xb1b1a0, roughness: 0.74, emissive: 0x26261d });
  const stringSegments = Array.from({ length: 2 }, () => add(root, new T.CylinderGeometry(1, 1, 1, 7), cord));
  const serving = add(root, new T.CylinderGeometry(1, 1, 1, 7), hardware);
  const center = new T.Vector3();
  const servingEnd = new T.Vector3();

  function pose(tension, recoil, hand) {
    const top = upper(tension);
    const bottom = lower(tension);
    center.set(nockX, nockY, 0.16 + tension * 0.62 + recoil);
    link(stringSegments[0], top, center, 0.006);
    link(stringSegments[1], center, bottom, 0.006);
    servingEnd.copy(center).lerp(top, 0.054);
    link(serving, center, servingEnd, 0.009);
    drawingHand.visible = hand > 0;
    drawingHand.scale.setScalar(0.83 * Math.max(0.12, hand));
    drawingHand.position.copy(center).add(new T.Vector3(0.07, -0.039, 0.044 + (1 - hand) * 0.20));
    drawingHand.rotation.z = -0.24 - (1 - hand) * 0.28;
  }

  function nock(out) {
    return root.localToWorld(out.copy(center));
  }
  return {
    root, pose, nock,
    grip(out) { return root.localToWorld(out.set(0, 0, 0)); }
  };
}

function facetedBlade(parent, outline, palette, depth) {
  const vertices = [];
  const colors = [];
  const center = outline.reduce((point, [x, y]) => point.add(new T.Vector2(x, y)), new T.Vector2()).divideScalar(outline.length);
  for (const side of [-1, 1]) {
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i];
      const b = outline[(i + 1) % outline.length];
      const color = new T.Color(palette[i % palette.length]);
      vertices.push(center.x, center.y, depth * side, a[0], a[1], 0, b[0], b[1], 0);
      for (let corner = 0; corner < 3; corner++) colors.push(color.r, color.g, color.b);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return add(parent, geometry, new T.MeshPhysicalMaterial({
    vertexColors: true, side: T.DoubleSide, roughness: 0.22, metalness: 0.18,
    clearcoat: 0.8, clearcoatRoughness: 0.17, emissive: 0x097a9e, emissiveIntensity: 0.23
  }));
}

function makeIceArrow(root) {
  const frost = new T.Group();
  root.add(frost);
  const clock = { value: 0 };
  const blues = [0x99f1ff, 0x23b9dc, 0x116eae, 0x37d4ed, 0xc3fbff, 0x258dcf];
  const glass = new T.MeshPhysicalMaterial({
    color: 0x2ac9ee, emissive: 0x047a9d, emissiveIntensity: 0.30,
    clearcoat: 0.9, roughness: 0.19, flatShading: true
  });
  const spine = new T.MeshBasicMaterial({ color: 0x91edff });
  add(frost, new T.CylinderGeometry(0.024, 0.028, 0.94, 5), glass, 0, -0.635).rotation.y = 0.53;
  add(frost, new T.CylinderGeometry(0.0044, 0.0044, 0.83, 5), spine, -0.01, -0.62, 0.021);
  const crown = [[0, 0], [0.092, -0.174], [0.042, -0.181], [0.092, -0.264], [0, -0.223], [-0.078, -0.251], [-0.04, -0.178], [-0.10, -0.188]];
  facetedBlade(frost, crown, blues, 0.048);
  facetedBlade(frost, crown, blues, 0.021).rotation.y = Math.PI * 0.57;
  for (let i = 0; i < 3; i++) {
    const shard = facetedBlade(frost, [[0.006, -0.88], [0.055, -0.932], [0.041, -0.962], [0.090, -1.018], [0.059, -1.031], [0.104, -1.141], [0.025, -1.111], [0.006, -1.16]], blues, 0.019);
    shard.rotation.y = i * Math.PI * 2 / 3;
  }
  add(frost, new T.OctahedronGeometry(0.044), glass, 0, -1.129);
  const glint = new T.ShaderMaterial({
    uniforms: { clock },
    blending: T.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false,
    vertexShader: `
      varying vec3 localPoint;
      varying vec3 axisNormal, toEye;
      void main() {
        localPoint = position;
        vec4 p = modelViewMatrix * vec4(position,1.0);
        axisNormal = normalize(normalMatrix * normal);
        toEye = -p.xyz;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec3 localPoint;
      varying vec3 axisNormal, toEye;
      uniform float clock;
      void main() {
        float pulse = exp(-abs(localPoint.y + 1.19 - fract(clock * 0.96) * 1.24) * 31.0);
        float edge = pow(1.0 - abs(dot(normalize(axisNormal),normalize(toEye))),2.2);
        gl_FragColor = vec4(0.36,0.86,1.0,edge * 0.34 + pulse * 0.58);
        #include <colorspace_fragment>
      }`
  });
  const frostVein = new T.CatmullRomCurve3([[0,0,0],[-0.014,-0.2,0.034],[0.011,-0.46,0.034],
    [-0.010,-0.73,0.031],[0.009,-0.95,0.029],[0,-1.17,0]].map(v => new T.Vector3(...v)));
  add(frost, new T.TubeGeometry(frostVein, 33, 0.012, 6, false), glint);
  const particles = [];
  const chipGeometry = new T.OctahedronGeometry(1);
  for (let i = 0; i < 8; i++) {
    const chip = add(frost, chipGeometry, glass);
    const size = 0.009 + 0.004 * (i % 4);
    chip.scale.set(size,size * 1.8,size * 0.8);
    particles.push(chip);
  }
  return {
    model: frost,
    animate(now) {
      clock.value = now / 1000;
      particles.forEach((chip,i) => {
        const angle = i * 2.399 + clock.value * (2.1 + i % 3 * 0.39);
        const outward = i < 4 ? 0.10 : 0.059 + (i % 3) * 0.027;
        chip.position.set(Math.cos(angle) * outward, i < 4 ? -0.13 - i * 0.029 : -0.34 - i * 0.087, Math.sin(angle) * outward);
        chip.rotation.set(angle * 0.78,angle,angle * 0.51);
      });
    }
  };
}

function makeThunderArrow(root) {
  const model = new T.Group();
  root.add(model);
  const time = { value: 0 };
  const halo = new T.ShaderMaterial({
    uniforms: { time },
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false,
    vertexShader: `
      varying vec3 viewNormal, eye;
      varying float along;
      void main() {
        vec4 viewPoint = modelViewMatrix * vec4(position, 1.0);
        viewNormal = normalize(normalMatrix * normal);
        eye = -viewPoint.xyz;
        along = position.y;
        gl_Position = projectionMatrix * viewPoint;
      }`,
    fragmentShader: `
      uniform float time;
      varying vec3 viewNormal, eye;
      varying float along;
      void main() {
        float body = max(0.0, dot(normalize(viewNormal), normalize(eye)));
        float pulse = 0.60 + 0.40 * pow(0.5 + 0.5 * sin(along * 31.0 + time * 17.0), 3.0);
        gl_FragColor = vec4(0.65, 0.065 + body * 0.18, 1.0, body * body * pulse * 0.51);
        #include <colorspace_fragment>
      }`
  });
  const core = new T.ShaderMaterial({
    uniforms: { time },
    toneMapped: false,
    vertexShader: `
      varying float along;
      void main() {
        along = position.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
      }`,
    fragmentShader: `
      uniform float time;
      varying float along;
      void main() {
        float flow = pow(0.5 + 0.5 * sin(along * 43.0 - time * 29.0), 6.0);
        float node = exp(-abs(along + 1.18 - fract(time * 1.7) * 1.23) * 26.0);
        vec3 fringe = mix(vec3(0.72,0.22,1.0), vec3(1.0,0.93,1.0), max(flow,node));
        gl_FragColor = vec4(fringe,1.0);
        #include <colorspace_fragment>
      }`
  });
  const branchCore = new T.MeshBasicMaterial({ color: 0xd180f9, toneMapped: false });
  const spine = [
    [0,0,0], [-0.042,-0.095,0.028], [0.003,-0.175,0.009], [-0.093,-0.31,-0.035],
    [-0.024,-0.294,-0.018], [-0.050,-0.421,0.030], [0.073,-0.529,0.046],
    [0.014,-0.579,0.033], [0.036,-0.699,-0.027], [-0.059,-0.783,-0.050],
    [-0.006,-0.831,-0.011], [0.026,-0.938,0.020], [-0.022,-1.054,0.008], [0,-1.17,0]
  ].map(point => new T.Vector3(...point));
  function filament(points, width, outer, material) {
    const path = new T.CatmullRomCurve3(points, false, 'centripetal');
    const segments = (points.length - 1) * 3;
    add(model, new T.TubeGeometry(path, segments, width, 5, false), material);
    add(model, new T.TubeGeometry(path, segments, outer, 7, false), halo);
  }
  filament(spine, 0.014, 0.041, core);
  for (let i = 0; i < 9; i++) {
    const point = spine[i + 2];
    const angle = i * 2.399;
    const side = new T.Vector3(Math.cos(angle), 0, Math.sin(angle));
    const reach = 0.14 + i % 4 * 0.043;
    const first = point.clone().addScaledVector(side, reach * 0.34).add(new T.Vector3(0,-0.054,0));
    const bend = point.clone().addScaledVector(side, reach * 0.58).add(new T.Vector3(0.027,-0.137,-0.018));
    const end = point.clone().addScaledVector(side, reach).add(new T.Vector3(0,-0.20 - i % 3 * 0.027,0));
    filament([point,first,bend,end], 0.0055, 0.021, branchCore);
    const fork = bend.clone().addScaledVector(side, 0.071).add(new T.Vector3(-0.045,-0.045,0.069));
    filament([first, first.clone().lerp(fork, 0.62).add(new T.Vector3(0.028,0.018,0.014)), fork], 0.0028, 0.011, branchCore);
  }
  const flare = new T.OctahedronGeometry(0.030, 0);
  for (const index of [3, 6, 9, 13]) {
    const knot = add(model, flare, core);
    knot.position.copy(spine[index]);
    knot.scale.set(0.76, 1.22, 0.76);
  }
  const point = add(model, new T.OctahedronGeometry(0.063, 0), new T.MeshBasicMaterial({ color: 0xffdeff, toneMapped: false }), 0, -0.052);
  point.scale.set(0.53, 1.25, 0.51);
  return { model, time };
}

function makeFireArrow(root) {
  const model = new T.Group();
  root.add(model);
  const time = { value: 0 };
  const flame = new T.ShaderMaterial({
    uniforms: { time },
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false,
    vertexShader: `
      uniform float time;
      varying vec3 vLocal, vNormal, vEye;
      void main() {
        vLocal = position;
        float tip = smoothstep(0.0, 0.20, -position.y);
        float wave = sin(position.y * 37.0 + time * 21.0) + sin(position.y * 73.0 + time * 33.0);
        vec4 p = modelViewMatrix * vec4(position + normal * wave * 0.008 * tip, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vEye = -p.xyz;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      uniform float time;
      varying vec3 vLocal, vNormal, vEye;
      void main() {
        float view = max(0.0, dot(normalize(vNormal), normalize(vEye)));
        float turbulence = sin(vLocal.y * 49.0 + time * 24.0 + sin(vLocal.x * 62.0 + vLocal.z * 51.0 - time * 9.0) * 1.7);
        float flare = 0.63 + turbulence * 0.3;
        vec3 fire = mix(vec3(0.95, 0.045, 0.003), vec3(1.0, 0.58, 0.09), view * flare);
        gl_FragColor = vec4(fire, pow(view, 1.62) * (0.38 + flare * 0.57));
        #include <colorspace_fragment>
      }`
  });
  const inner = new T.MeshBasicMaterial({ color: 0xffe9a0, toneMapped: false });
  const hotEdge = new T.MeshBasicMaterial({ color: 0xff922b, toneMapped: false });
  function stream(points, width, glow, core) {
    const path = new T.CatmullRomCurve3(points.map(point => new T.Vector3(...point)), false, 'centripetal');
    const segments = (points.length - 1) * 5;
    add(model, new T.TubeGeometry(path, segments, width, 6, false), core);
    add(model, new T.TubeGeometry(path, segments, glow, 8, false), flame);
  }
  stream([[0,0,0], [0.007,-0.23,0.004], [-0.008,-0.54,-0.002], [0.009,-0.86,0.005], [0,-1.17,0]], 0.015, 0.049, inner);
  for (let i = 0; i < 4; i++) {
    const angle = 0.36 + i * Math.PI / 2;
    const x = Math.cos(angle), z = Math.sin(angle);
    const spread = i % 2 ? 0.64 : 1;
    stream([[0,0,0], [x * 0.059 * spread,-0.094,z * 0.059 * spread], [x * 0.123 * spread,-0.223,z * 0.123 * spread],
      [x * 0.159 * spread,-0.295,z * 0.159 * spread], [x * 0.082 * spread,-0.252,z * 0.082 * spread]], i % 2 ? 0.004 : 0.009, i % 2 ? 0.016 : 0.028, i % 2 ? hotEdge : inner);
    stream([[0,-0.79,0], [x * 0.035,-0.94,z * 0.04], [x * 0.083,-1.092,z * 0.08],
      [x * 0.060,-1.16,z * 0.098]], 0.0054, 0.026, hotEdge);
  }
  return { model, time };
}

function makeWaterArrow(root) {
  const model = new T.Group();
  root.add(model);
  const time = { value: 0 };
  const liquid = new T.ShaderMaterial({
    uniforms: { time },
    side: T.DoubleSide, transparent: true, depthWrite: false,
    vertexShader: `
      uniform float time;
      varying vec3 vLocal, vNormal, vEye;
      void main() {
        vLocal = position;
        float wave = sin(position.y * 48.0 + time * 11.0 + position.x * 29.0)
                   + sin(position.y * 79.0 + time * 16.0 - position.z * 48.0) * 0.47;
        float anchor = smoothstep(0.0,0.12,-position.y) * smoothstep(0.0,0.14,position.y + 1.17);
        vec4 p = modelViewMatrix * vec4(position + normal * wave * 0.011 * anchor, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vEye = -p.xyz;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      uniform float time;
      varying vec3 vLocal, vNormal, vEye;
      void main() {
        vec3 n = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
        vec3 eye = normalize(vEye);
        float edge = pow(1.0 - abs(dot(n,eye)), 2.25);
        float wave = 0.5 + 0.5 * sin(vLocal.y * 88.0 + sin(vLocal.x * 59.0 + vLocal.z * 43.0) * 1.58 + time * 13.0);
        float filament = pow(wave, 12.0);
        float gleam = pow(max(0.0, dot(n, normalize(eye + vec3(-0.44,0.58,0.31)))), 29.0);
        vec3 color = mix(vec3(0.018,0.19,0.30), vec3(0.52,0.88,1.0), edge * 0.75 + filament * 0.19);
        color += vec3(0.72,0.95,1.0) * (gleam * 0.59 + filament * 0.10);
        gl_FragColor = vec4(color, 0.35 + edge * 0.47 + gleam * 0.14 + filament * 0.08);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const positions = [];
  const indices = [];
  // The stream fattens into a broad arrowhead and thins out again at the nock.
  const profile = new T.CatmullRomCurve3([
    new T.Vector3(0.003,0,0.003), new T.Vector3(0.076,-0.095,0.040),
    new T.Vector3(0.149,-0.252,0.058), new T.Vector3(0.134,-0.285,0.049),
    new T.Vector3(0.029,-0.325,0.035), new T.Vector3(0.039,-0.42,0.029),
    new T.Vector3(0.027,-0.61,0.021), new T.Vector3(0.060,-0.78,0.034),
    new T.Vector3(0.040,-0.96,0.025), new T.Vector3(0.014,-1.17,0.013)
  ]);
  for (let ring = 0; ring <= 60; ring++) {
    const t = ring / 60;
    const shape = profile.getPoint(t);
    for (let i = 0; i < 16; i++) {
      const angle = i / 16 * Math.PI * 2;
      const ripple = 0.88 + Math.sin(angle * 3 + t * 30) * 0.14 + Math.sin(angle * 5 - t * 51) * 0.11;
      const bevel = Math.sin(t * Math.PI) * 0.012;
      positions.push(Math.cos(angle) * shape.x * ripple + bevel * Math.sin(t * 20),
        shape.y, Math.sin(angle) * shape.z * ripple + bevel * Math.cos(t * 24));
      if (ring > 0) {
        const a = (ring - 1) * 16 + i;
        const b = (ring - 1) * 16 + (i + 1) % 16;
        indices.push(a,b,a+16,b,b+16,a+16);
      }
    }
  }
  const skin = new T.BufferGeometry();
  skin.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  skin.setIndex(indices);
  skin.computeVertexNormals();
  add(model, skin, liquid).renderOrder = 1;
  for (let i = 0; i < 8; i++) {
    const angle = i * 2.399;
    const x = Math.cos(angle), z = Math.sin(angle);
    const y = -0.29 - i * 0.102;
    const reach = 0.087 + i % 3 * 0.038;
    const path = new T.CatmullRomCurve3([
      new T.Vector3(0,y + .045,0), new T.Vector3(x * reach * .45,y - .015,z * reach * .45),
      new T.Vector3(x * reach * .83,y - .060,z * reach * .83),
      new T.Vector3(x * reach,y - .133,z * reach)
    ]);
    add(model, new T.TubeGeometry(path, 11, 0.0068 + i % 3 * 0.003, 6, false), liquid).renderOrder = 2;
  }
  const drops = [];
  const beadGeometry = new T.SphereGeometry(1, 8, 6);
  const bead = new T.MeshPhysicalMaterial({
    color: 0x81cfe7, metalness: 0.31, roughness: 0.13, clearcoat: 1,
    transparent: true, opacity: 0.74, depthWrite: false, emissive: 0x20627e, emissiveIntensity: 0.32
  });
  for (let i = 0; i < 14; i++) {
    const size = 0.007 + i % 5 * 0.0031;
    const drop = add(model, beadGeometry, bead);
    drop.scale.set(size, size * (1.1 + i % 4 * 0.26), size * 0.88);
    drop.renderOrder = 3;
    drops.push(drop);
  }
  return {
    model,
    animate(now) {
      time.value = now * 0.001;
      drops.forEach((drop, i) => {
        const phase = i * 2.399 + time.value * (2.7 + i % 4 * 0.35);
        const drift = (time.value * (0.65 + i % 3 * 0.19) + i * 0.167) % 1;
        const y = -0.16 - drift * 0.98;
        const radius = (0.040 + i % 7 * 0.023) * (0.71 + drift * 0.58);
        drop.position.set(Math.cos(phase) * radius, y, Math.sin(phase) * radius);
        drop.rotation.z = Math.cos(phase) * 0.34;
      });
    }
  };
}

function makeStormArrow(root) {
  const model = new T.Group();
  const wind = new T.Group();
  root.add(model);
  model.add(wind);
  const time = { value: 0 };
  const silver = new T.MeshStandardMaterial({
    color: 0xa5bbd4, emissive: 0x344469, emissiveIntensity: 0.60, metalness: 0.42, roughness: 0.28
  });
  const current = new T.ShaderMaterial({
    uniforms: { time, tint: { value: new T.Color(0xacd5ff) } },
    transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, toneMapped: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float time;
      uniform vec3 tint;
      varying vec2 vUv;
      void main() {
        float flow = 0.55 + 0.45 * pow(0.5 + 0.5 * sin(vUv.x * 35.0 + time * 20.0), 2.0);
        float ends = smoothstep(0.0,0.14,vUv.x) * (1.0 - smoothstep(0.74,1.0,vUv.x));
        float rim = pow(max(0.0,sin(vUv.y * 3.14159)),0.75);
        gl_FragColor = vec4(tint, flow * ends * rim * 0.56);
        #include <colorspace_fragment>
      }`
  });
  add(model, new T.CylinderGeometry(0.017, 0.025, 0.91, 8), silver, 0, -0.69);
  const finMaterial = new T.MeshStandardMaterial({
    color: 0x93b9e5, side: T.DoubleSide, transparent: true, opacity: 0.71, metalness: 0.38, roughness: 0.24,
    emissive: 0x45648f, emissiveIntensity: 0.51
  });
  for (let i = 0; i < 3; i++) {
    const vane = facetedBlade(model, [[0, 0], [0.048, -0.109], [0.141, -0.265], [0.047, -0.219], [0.013, -0.291]], [0xc2dcf5, 0x708eb9, 0x536b9d], 0.024);
    vane.rotation.y = i * Math.PI * 2 / 3;
    if (i === 0) vane.material.emissive.set(0x4666a0);
    const tail = new T.Shape();
    tail.moveTo(0.015, -0.78);
    tail.quadraticCurveTo(0.034, -0.93, 0.145, -1.12);
    tail.quadraticCurveTo(0.086, -1.09, 0.016, -1.15);
    tail.closePath();
    const sweep = add(model, new T.ShapeGeometry(tail, 11), finMaterial);
    sweep.rotation.y = i * Math.PI * 2 / 3;
  }
  for (let band = 0; band < 4; band++) {
    const points = [];
    for (let i = 0; i <= 22; i++) {
      const t = i / 22;
      const angle = band * Math.PI / 2 + t * (Math.PI * 4.45);
      const radius = 0.050 + t * 0.084 + Math.sin(t * Math.PI) * 0.020;
      points.push(new T.Vector3(Math.cos(angle) * radius, -0.12 - t * 1.04, Math.sin(angle) * radius));
    }
    const path = new T.CatmullRomCurve3(points);
    const ribbon = add(wind, new T.TubeGeometry(path, 42, band % 2 ? 0.013 : 0.019, 5, false), current);
    ribbon.renderOrder = 2;
  }
  return {
    model,
    animate(now) {
      time.value = now * 0.001;
      wind.rotation.y = time.value * 9.5;
    }
  };
}

export function makeArrow(world) {
  const root = new T.Group();
  world.add(root);
  const standard = new T.Group();
  root.add(standard);
  const ice = makeIceArrow(root);
  const thunder = makeThunderArrow(root);
  const fire = makeFireArrow(root);
  const water = makeWaterArrow(root);
  const storm = makeStormArrow(root);
  ice.model.visible = thunder.model.visible = fire.model.visible = water.model.visible = storm.model.visible = false;
  const wood = new T.MeshStandardMaterial({ color: 0xb38656, roughness: 0.64 });
  wood.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec2 grainUv;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n grainUv = uv;');
    shader.fragmentShader = 'varying vec2 grainUv;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float grain = sin(grainUv.x * 89.0 + sin(grainUv.y * 8.1) * 0.9 + sin(grainUv.x * 28.0 + grainUv.y) * 1.7);
      float fiber = sin(grainUv.x * 277.0 + grainUv.y * 13.0) * 0.063;
      diffuseColor.rgb *= 0.89 + grain * 0.15 + fiber;
    `);
  };
  wood.customProgramCacheKey = () => 'arrow-wood-grain';
  const steel = metal(0xa5aeb0);
  const edge = metal(0x56666a);
  const binding = leather(0x685448);
  const quill = leather(0x725e42);
  const nockMaterial = leather(0xb7a586);
  add(standard, new T.CylinderGeometry(0.017, 0.014, 1.00, 14), wood, 0, -0.65);
  add(standard, new T.CylinderGeometry(0.022, 0.019, 0.071, 10), edge, 0, -0.17);
  const blade = new T.Shape();
  blade.moveTo(0, 0);
  blade.lineTo(0.056, -0.135);
  blade.lineTo(0.021, -0.12);
  blade.lineTo(0.013, -0.176);
  blade.lineTo(-0.013, -0.176);
  blade.lineTo(-0.021, -0.12);
  blade.lineTo(-0.056, -0.135);
  blade.closePath();
  add(standard, new T.ExtrudeGeometry(blade, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.004, bevelSegments: 1 }), [steel, edge], 0, 0, -0.006).rotation.y = Math.PI / 6;
  add(standard, new T.CylinderGeometry(0.018, 0.022, 0.044, 10), nockMaterial, 0, -1.148);
  for (const start of [-0.211, -0.895, -1.112]) {
    for (let i = 0; i < 4; i++) {
      add(standard, new T.CylinderGeometry(0.019, 0.019, 0.003, 10), binding, 0, start - i * 0.0045);
    }
  }
  const feathers = [
    new T.MeshStandardMaterial({ color: 0xd5c6a4, roughness: 0.96, side: T.DoubleSide }),
    new T.MeshStandardMaterial({ color: 0x8b7760, roughness: 0.96, side: T.DoubleSide })
  ];
  const cuts = new T.LineBasicMaterial({ color: 0x5a4b3b, transparent: true, opacity: 0.35 });
  for (let i = 0; i < 3; i++) {
    const profile = new T.Shape();
    profile.moveTo(0.013, -1.13);
    profile.lineTo(0.058, -1.13);
    profile.lineTo(0.075, -1.102);
    profile.lineTo(0.069, -1.09);
    profile.lineTo(0.079, -1.075);
    profile.quadraticCurveTo(0.077, -0.966, 0.014, -0.900);
    profile.closePath();
    const feather = new T.Group();
    feather.rotation.y = i * Math.PI * 2 / 3;
    standard.add(feather);
    add(feather, new T.ShapeGeometry(profile, 12), feathers[i === 0 ? 1 : 0]);
    add(feather, new T.CylinderGeometry(0.0028, 0.0036, 0.213, 6), quill, 0.016, -1.015);
    const barbs = [];
    for (let n = 0; n < 19; n++) {
      const y = -1.118 + n * 0.010;
      const width = 0.052 * Math.sin((1 - n / 19) * Math.PI * 0.7);
      for (const z of [-0.0008, 0.0008]) {
        barbs.push(0.017, y, z, 0.017 + width, y - 0.017, z);
      }
    }
    const lines = new T.BufferGeometry();
    lines.setAttribute('position', new T.Float32BufferAttribute(barbs, 3));
    feather.add(new T.LineSegments(lines, cuts));
  }
  const orientation = new T.Vector3();
  const tailAxis = new T.Vector3();
  return {
    root,
    select(element) {
      ice.model.visible = element === 'ice';
      thunder.model.visible = element === 'thunder';
      fire.model.visible = element === 'fire';
      water.model.visible = element === 'water';
      storm.model.visible = element === 'storm';
      standard.visible = !ice.model.visible && !thunder.model.visible && !fire.model.visible && !water.model.visible && !storm.model.visible;
    },
    animate(now) {
      if (thunder.model.visible) thunder.time.value = now * 0.001;
      if (fire.model.visible) fire.time.value = now * 0.001;
      if (water.model.visible) water.animate(now);
      if (storm.model.visible) storm.animate(now);
      if (ice.model.visible) ice.animate(now);
    },
    place(tip, heading, roll = 0, yaw = 0, pitch = 0) {
      orientation.copy(heading).normalize();
      root.position.copy(tip);
      root.quaternion.setFromUnitVectors(up, orientation);
      if (yaw || pitch) {
        tailAxis.set(pitch, 0, yaw);
        root.rotateOnAxis(tailAxis.clone().normalize(), tailAxis.length());
      }
      root.rotateY(roll);
    },
    nock(tail, heading) {
      root.position.copy(tail).addScaledVector(heading, arrowLength);
      root.quaternion.setFromUnitVectors(up, heading);
    }
  };
}
