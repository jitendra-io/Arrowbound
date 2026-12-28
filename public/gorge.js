import * as T from './three.module.js';
import { Reflector } from './reflector.js';

const noise = `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1,0)), f.x),
             mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
}
float fbm(vec2 p) {
  return 0.56 * noise(p) + 0.28 * noise(p * 2.13) + 0.12 * noise(p * 4.27) + 0.04 * noise(p * 8.51);
}
`;

const flatVertex = `
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld,1.0);
}
`;

function proceduralMaterial(fragment, properties = {}) {
  const material = new T.MeshStandardMaterial(properties);
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec2 surfaceUv; varying vec3 surfacePosition;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        surfaceUv = uv;
        vec4 surfacePoint = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          surfacePoint = instanceMatrix * surfacePoint;
        #endif
        surfacePosition = (modelMatrix * surfacePoint).xyz;
      `);
    shader.fragmentShader = 'varying vec2 surfaceUv; varying vec3 surfacePosition;\n' + noise + shader.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + fragment);
  };
  material.customProgramCacheKey = () => fragment;
  return material;
}

const limestone = `
  vec2 p = vec2(surfacePosition.x * 0.73 + surfacePosition.z * 0.69, surfacePosition.y);
  float mineral = fbm(p * vec2(0.47, 1.7));
  float grit = noise(p * 21.0) * 0.13 + noise(p * 75.0) * 0.07;
  float seam = pow(1.0 - abs(sin((p.y + fbm(p * 0.60) * 0.68) * 3.8)), 15.0);
  float moss = smoothstep(0.45,0.69,fbm(p * 0.5 + vec2(9.1,-5.0)) + (0.42 - abs(sin(p.y * 0.30))) * 0.19);
  vec3 stone = mix(vec3(0.19,0.22,0.208),vec3(0.52,0.54,0.476),mineral + grit);
  vec3 growth = mix(vec3(0.060,0.102,0.052),vec3(0.27,0.34,0.124),mineral + grit);
  float fractures = smoothstep(0.94,0.998,abs(sin(p.x * 1.4 + fbm(p * 0.76) * 8.0 + p.y * 0.19)));
  float runoff = smoothstep(0.42,0.69,fbm(p * vec2(1.9,0.13) + 17.0));
  float wet = runoff * (1.0 - smoothstep(-2.0,13.0,p.y));
  diffuseColor.rgb *= mix(stone,growth,moss) * (1.0 - seam * (0.61 - moss * 0.20))
    * (1.0 - wet * 0.49 - fractures * 0.18) * (0.84 + 0.27 * noise(p * 44.0));
`;

function plankGeometry(random, zLength, halfWidth = 3.48) {
  const shape = new T.Shape();
  const halfDepth = zLength * 0.5;
  for (let i = 0; i <= 27; i++) {
    const x = (i / 27 * 2 - 1) * halfWidth;
    const chip = Math.pow(random(), 8) * (i % 5 === 0 ? 0.11 : 0.048);
    if (i === 0) shape.moveTo(x, -halfDepth + chip);
    else shape.lineTo(x, -halfDepth + chip);
  }
  for (let i = 27; i >= 0; i--) {
    const x = (i / 27 * 2 - 1) * halfWidth;
    shape.lineTo(x, halfDepth - Math.pow(random(), 8) * 0.085);
  }
  shape.closePath();
  const geometry = new T.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: true, bevelSize: 0.022, bevelThickness: 0.018, bevelSegments: 1, steps: 1, curveSegments: 1 });
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

function buildBridge(world, random) {
  const wood = proceduralMaterial(`
    vec2 p = surfacePosition.xz;
    vec2 ripple = vec2(0.4 * sin(p.y * 19.0), 0.033 * sin(p.x * 3.1));
    float grain = fbm((p + ripple) * vec2(1.4, 29.0));
    float fiber = pow(noise((p + ripple) * vec2(8.0, 112.0)), 4.1);
    float rings = sin(p.y * 189.0 + grain * 5.6 + sin(p.x * 5.0) * 1.0);
    float edge = min(abs(fract(p.y / 0.56 + 0.5) - 0.5),0.3);
    float worn = (1.0 - smoothstep(0.012,0.15,edge)) * (0.30 + grain * 0.57);
    diffuseColor.rgb *= mix(vec3(0.118,0.064,0.032),vec3(0.61,0.405,0.226),
      grain * 0.66 + rings * 0.058 + fiber * 0.24 + worn * 0.3);
  `, { roughness: 0.83 });
  const plankVariants = Array.from({ length: 5 }, () => plankGeometry(random, 0.523));
  const transform = new T.Object3D();
  const total = 118;
  const platformStart = 91;
  const platformVariants = Array.from({ length: 5 }, () => plankGeometry(random, 0.523, 8.75));
  for (let variant = 0; variant < plankVariants.length; variant++) {
    const n = Math.ceil((total - variant) / plankVariants.length);
    const deck = new T.InstancedMesh(plankVariants[variant], wood, n);
    for (let slot = 0; slot < n; slot++) {
      const index = slot * 5 + variant;
      transform.position.set((random() - 0.5) * 0.13, index >= platformStart ? -0.39 : -0.219 + random() * 0.028, 12 - index * 0.56);
      transform.rotation.set((random() - 0.5) * 0.024, (random() - 0.5) * 0.009, 0);
      transform.updateMatrix();
      deck.setMatrixAt(slot, transform.matrix);
      deck.setColorAt(slot, new T.Color().setScalar(0.76 + random() * 0.51));
    }
    deck.castShadow = deck.receiveShadow = true;
    world.add(deck);
    const first = variant + Math.ceil((platformStart - variant) / plankVariants.length) * plankVariants.length;
    const platform = new T.InstancedMesh(platformVariants[variant],wood,Math.ceil((total - first) / plankVariants.length));
    for (let slot = 0; slot < platform.count; slot++) {
      const index = first + slot * plankVariants.length;
      transform.position.set((random() - 0.5) * 0.10, -0.219 + random() * 0.028, 12 - index * 0.56);
      transform.rotation.set(0, (random() - 0.5) * 0.002, 0);
      transform.updateMatrix();
      platform.setMatrixAt(slot, transform.matrix);
      platform.setColorAt(slot, new T.Color().setScalar(0.76 + random() * 0.51));
    }
    platform.castShadow = platform.receiveShadow = true;
    world.add(platform);
  }

  const postGeometry = new T.BoxGeometry(0.25, 1.46, 0.25, 1, 2, 1);
  const posts = new T.InstancedMesh(postGeometry, wood, 32);
  const ropeMaterial = new T.MeshStandardMaterial({ color: 0x8b7555, roughness: 1 });
  const darkRope = new T.LineBasicMaterial({ color: 0x8a7454, transparent: true, opacity: 0.83 });
  const frays = [];
  const knotGeometry = new T.TorusGeometry(0.175, 0.027, 5, 12);
  const bindings = new T.InstancedMesh(knotGeometry, ropeMaterial, 128);
  let postIndex = 0;
  let bindingIndex = 0;
  for (const side of [-1,1]) {
    const x = side * 3.39;
    for (let i = 0; i < 16; i++) {
      const z = 10.7 - i * 3.28;
      transform.position.set(x, 0.66, z);
      transform.rotation.set(0.025, i * 0.5, side * 0.055);
      transform.updateMatrix();
      posts.setMatrixAt(postIndex++, transform.matrix);
      for (let wrap = 0; wrap < 4; wrap++) {
        const height = 0.62 + Math.floor(wrap / 2) * 0.51 + (wrap % 2) * 0.054;
        transform.position.set(x, height, z);
        transform.rotation.set(Math.PI * 0.5 + wrap * 0.02, 0, 0);
        transform.updateMatrix();
        bindings.setMatrixAt(bindingIndex++, transform.matrix);
      }
      if (i === 15) continue;
      for (const height of [0.65,1.17]) {
        const points = [new T.Vector3(x,height,z),new T.Vector3(x,height - 0.205,z - 1.64),new T.Vector3(x,height,z - 3.28)];
        const rope = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points), 9, 0.034, 5, false), ropeMaterial);
        rope.castShadow = true;
        world.add(rope);
        for (let hair = 0; hair < 10; hair++) {
          const along = random() * 3.28;
          const y = height - Math.sin(along / 3.28 * Math.PI) * 0.20;
          const d = (random() - 0.5) * 0.15;
          frays.push(x, y, z - along, x + d, y - random() * 0.16, z - along + d);
        }
      }
    }
  }
  posts.castShadow = posts.receiveShadow = true;
  world.add(posts, bindings);
  const frayGeometry = new T.BufferGeometry();
  frayGeometry.setAttribute('position', new T.Float32BufferAttribute(frays, 3));
  world.add(new T.LineSegments(frayGeometry, darkRope));
  const supports = new T.InstancedMesh(new T.BoxGeometry(0.39,7.3,0.39),wood,8);
  for (let index = 0; index < supports.count; index++) {
    transform.position.set(index % 2 ? 7.9 : -7.9, -3.8, -40.1 - Math.floor(index / 2) * 4.1);
    transform.rotation.set(0,0,(index % 2 ? 1 : -1) * 0.084);
    transform.updateMatrix();
    supports.setMatrixAt(index,transform.matrix);
  }
  supports.castShadow = supports.receiveShadow = true;
  world.add(supports);
  const deck = new T.Group();
  const hidden = new T.MeshBasicMaterial({ visible: false });
  for (const [width,length,center] of [[6.95,51.4,-13.5],[17.5,15.4,-46.3]]) {
    const panel = new T.Mesh(new T.PlaneGeometry(width,length),hidden);
    panel.rotation.x = -Math.PI * 0.5;
    panel.position.set(0,-0.045,center);
    deck.add(panel);
  }
  world.add(deck);
  return deck;
}

function cliff(world, rock, back, side, random) {
  const geometry = new T.PlaneGeometry(1, 1, back ? 90 : 160, 35);
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const u = positions.getX(i) + 0.5;
    const v = positions.getY(i) + 0.5;
    const along = (u - 0.5) * (back ? 84 : 123);
    const height = -7.1 + v * (back ? 30 + 4.6 * Math.sin(along * .11) : 11 + 3.5 * Math.sin(along * 0.091));
    const ledge = Math.sin(height * 1.89 + Math.sin(along * .37) * 1.4) * (back ? 0.92 : 0.53);
    const ribs = Math.sin(along * 0.31 + Math.sin(height * 0.42) * 0.55);
    const displacement = Math.sin(along * 0.49 + height * 0.31) * 0.62 + ledge
      + Math.sin(along * 0.17) * 1.27 + ribs ** 3 * (back ? 1.16 : 0.76)
      + Math.sin(along * 1.7 + height * 1.2) * 0.18 + (random() - 0.5) * 0.27;
    if (back) positions.setXYZ(i, along, height, side > 0 ? 38 + displacement : -66 + displacement);
    else positions.setXYZ(i, side * (10.6 + displacement + v * 1.72), height, along - 29);
  }
  geometry.computeVertexNormals();
  const item = new T.Mesh(geometry, rock);
  item.receiveShadow = item.castShadow = true;
  world.add(item);
}

function makeLeafAtlas(random, fern, alpine = false) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const colors = fern ? ['#385820','#53782d','#6c8c3a','#78a347'] : ['#325227','#476d34','#62864b','#779758'];
  ctx.translate(128, 242);
  for (let branch = 0; branch < (fern ? 6 : 11); branch++) {
    const angle = fern ? -1.2 + branch * 0.47 : -1.27 + branch * 0.25;
    ctx.save();
    ctx.rotate(angle);
    const length = (fern ? 154 : 139) + random() * 60;
    ctx.strokeStyle = '#71834a';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(0,0);
    ctx.quadraticCurveTo(-9,-length * 0.49,0,-length);
    ctx.stroke();
    for (let leaf = 0; leaf < (fern ? 12 : 8); leaf++) {
      const t = 0.13 + leaf * (fern ? 0.067 : 0.102);
      const y = -length * t;
      const reach = (fern ? 42 : 34) * Math.sin(t * Math.PI) * (0.72 + random() * 0.35);
      for (const side of [-1,1]) {
        ctx.fillStyle = colors[Math.floor(random() * colors.length)];
        if (alpine) {
          ctx.strokeStyle = ctx.fillStyle;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          for (let needle = 0; needle < 12; needle++) {
            const along = needle / 12;
            const px = along * side * reach;
            const py = y - along * reach * 0.72;
            ctx.moveTo(px, py);
            ctx.lineTo(px + side * (4 + random() * 10), py - (needle % 2 ? 7 : -6));
          }
          ctx.stroke();
          continue;
        }
        ctx.beginPath();
        ctx.moveTo(-2,y + 3);
        ctx.quadraticCurveTo(side * reach * 0.63, y - reach * 0.86, side * reach, y - reach * 0.65);
        ctx.quadraticCurveTo(side * reach * 0.88, y - 2, -2,y + 3);
        ctx.fill();
      }
    }
    ctx.restore();
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

function poissonBanks(random, distance) {
  const samples = [];
  const grid = new Map();
  const size = distance / Math.SQRT2;
  for (let i = 0; i < 710 && samples.length < 142; i++) {
    const side = random() > 0.5 ? 1 : -1;
    const x = side * (13.95 + random() * 7.4);
    const z = 13 - random() * 79;
    const gx = Math.floor(x / size), gz = Math.floor(z / size);
    let clear = true;
    for (let dx = -2; dx <= 2 && clear; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const point = grid.get((gx + dx) + ',' + (gz + dz));
        if (point && Math.hypot(x - point.x,z - point.z) < distance) {
          clear = false;
          break;
        }
      }
    }
    if (clear) {
      const point = { x,z };
      grid.set(gx + ',' + gz, point);
      samples.push(point);
    }
  }
  return samples;
}

function foliageMaterial(map, alphaTest) {
  const material = new T.MeshStandardMaterial({
    map, alphaTest, side: T.DoubleSide, roughness: 0.92, color: 0xe3f0c4, emissive: 0x354821, emissiveIntensity: 0.32
  });
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float transmitted = 0.21 + 0.13 * (1.0 - abs(normal.z));
      outgoingLight += diffuseColor.rgb * vec3(1.0, 0.86, 0.36) * transmitted;
      #include <opaque_fragment>
    `);
  };
  return material;
}

export function makeWoodland(world, random, heightAt, alpine) {
  const canopyMap = makeLeafAtlas(random, false, alpine);
  const fernMap = makeLeafAtlas(random, true);
  const limbs = [], crowns = [], ferns = [];
  for (let i = 0; i < 152; i++) {
    const side = i % 2 ? -1 : 1;
    const z = 36 - random() * 132;
    const x = side * (8.3 + random() ** 1.7 * 49);
    if (limbs.some(({ base }) => base && Math.hypot(base.x - x, base.z - z) < 2.4)) continue;
    const base = new T.Vector3(x, heightAt(x, z) - 0.13, z);
    const h = (alpine ? 4.7 : 7.5) + random() ** 0.8 * (alpine ? 9 : 12);
    const tip = base.clone().add(new T.Vector3((random() - 0.5) * 2.4, h, (random() - 0.5) * 2));
    const fork = base.clone().lerp(tip, 0.55);
    const radius = h * (alpine ? 0.023 : 0.033);
    limbs.push({ base, end: fork, radius }, { start: fork, end: tip, radius: radius * 0.67 });
    const count = alpine ? 31 : 18;
    for (let j = 0; j < count; j++) {
      const t = j / count;
      const angle = i + j * 2.399 + random() * 0.8;
      const reach = h * (alpine ? (1 - t) * 0.25 + 0.016 : (0.16 + Math.sin(t * Math.PI) * 0.14)) * (0.58 + random() * 0.53);
      const root = base.clone().lerp(tip, (alpine ? 0.22 : 0.45) + t * (alpine ? 0.76 : 0.5));
      const end = root.clone().add(new T.Vector3(Math.cos(angle) * reach, h * (alpine ? -0.035 : 0.085), Math.sin(angle) * reach));
      limbs.push({ start: root, end, radius: radius * (1 - t * 0.74) * 0.36 });
      const size = reach * (alpine ? 1.53 : 1.8) + 0.45;
      for (let k = 0; k < (alpine ? 2 : 3); k++) {
        crowns.push({ point: end.clone().lerp(root, k * 0.24), angle: angle + k * 1.85, size, tilt: alpine ? 0.52 + random() : 0.43 + random() * 0.74 });
      }
    }
  }
  for (let i = 0; i < (alpine ? 105 : 350); i++) {
    const x = (i % 2 ? -1 : 1) * (4.4 + random() ** 1.6 * 20);
    const z = 25 - random() * 103;
    const size = (0.32 + random() * 0.9) * (alpine ? 0.65 : 1.3);
    for (let j = 0; j < 3; j++) {
      ferns.push({ point: new T.Vector3(x, heightAt(x, z) + size * 0.43, z), angle: i + j * Math.PI / 3, size, tilt: 0.15 });
    }
  }
  const bark = proceduralMaterial(`
    vec2 bark = vec2(surfaceUv.x * 49.0, surfacePosition.y * 5.0);
    float grain = fbm(bark * vec2(1.0,0.17));
    float cracks = smoothstep(0.55,0.78,noise(bark * vec2(2.3,0.11) + grain));
    diffuseColor.rgb *= 0.61 + grain * 0.86 - cracks * 0.44;
  `, { color: alpine ? 0x665647 : 0x645442, roughness: 0.98 });
  const wood = new T.InstancedMesh(new T.CylinderGeometry(0.66, 1, 1, 8), bark, limbs.length);
  const transform = new T.Object3D();
  const up = new T.Vector3(0, 1, 0);
  const delta = new T.Vector3();
  limbs.forEach(({ base, start = base, end, radius }, i) => {
    delta.subVectors(end, start);
    const length = delta.length();
    transform.position.copy(start).lerp(end, 0.5);
    transform.quaternion.setFromUnitVectors(up, delta.normalize());
    transform.scale.set(radius, length + radius * 0.32, radius);
    transform.updateMatrix();
    wood.setMatrixAt(i, transform.matrix);
  });
  wood.castShadow = wood.receiveShadow = true;
  world.add(wood);
  const layers = [[crowns, canopyMap], [ferns, fernMap]].map(([cards, map]) => {
    const alphaTest = 0.43;
    const batch = new T.InstancedMesh(new T.PlaneGeometry(), foliageMaterial(map, alphaTest), cards.length);
    cards.forEach(({ point, angle, size, tilt }, i) => {
      transform.position.copy(point);
      transform.rotation.set(tilt, angle, (random() - 0.5) * 0.9, 'YXZ');
      transform.scale.set(size * 1.35, size, 1);
      transform.updateMatrix();
      batch.setMatrixAt(i, transform.matrix);
      batch.setColorAt(i, new T.Color().setScalar(0.56 + random() * 0.65));
    });
    batch.castShadow = batch.receiveShadow = true;
    batch.customDepthMaterial = new T.MeshDepthMaterial({ map, alphaTest, side: T.DoubleSide, depthPacking: T.RGBADepthPacking });
    world.add(batch);
    return batch;
  });
  return () => {
    canopyMap.dispose();
    fernMap.dispose();
    for (const layer of layers) layer.customDepthMaterial.dispose();
  };
}

function foliage(world, random) {
  const canopyMap = makeLeafAtlas(random, false);
  const fernMap = makeLeafAtlas(random, true);
  const canopy = foliageMaterial(canopyMap, 0.48);
  const fern = foliageMaterial(fernMap, 0.44);
  const leaves = [];
  const branches = [];
  function branch(origin, direction, length, depth) {
    const end = origin.clone().addScaledVector(direction, length);
    branches.push({ origin,end,width: depth === 3 ? length * 0.070 : length * 0.042 });
    if (depth === 0) {
      for (let i = 0; i < 6; i++) {
        leaves.push({ end: end.clone().lerp(origin, i % 2 * .39), angle: i * 2.399 + random(), size: length * (1.9 + random() * 1.94) });
      }
      return;
    }
    for (let i = 0; i < (depth === 3 ? 4 : 3); i++) {
      const a = i * 2.399 + random() * 0.58;
      const spread = 0.46 + random() * 0.40;
      const child = direction.clone().multiplyScalar(0.63).add(new T.Vector3(Math.cos(a) * spread, 0.22, Math.sin(a) * spread)).normalize();
      branch(end.clone().lerp(origin, i * 0.104), child, length * (0.57 + random() * 0.10), depth - 1);
    }
  }
  for (const side of [-1,1]) {
    for (let i = 0; i < 13; i++) {
      const x = side * (14.0 + random() * 13);
      const z = 10 - i * 5.2 + (random() - 0.5) * 5;
      branch(new T.Vector3(x,2.0,z), new T.Vector3(-0.12 * side,0.98,-0.035).normalize(), 4.1 + random() * 4.6, i % 3 ? 3 : 2);
    }
    branch(new T.Vector3(side * 14,1.7,2.0), new T.Vector3(-side * 0.56,0.81,-0.12).normalize(), 9.4, 3);
  }
  const tree = new T.InstancedMesh(new T.CylinderGeometry(0.57,1,1,6), new T.MeshStandardMaterial({color:0x494331,roughness:0.96}), branches.length);
  const leafCards = new T.InstancedMesh(new T.PlaneGeometry(1,1), canopy, leaves.length);
  const temp = new T.Object3D();
  const up = new T.Vector3(0,1,0);
  branches.forEach(({origin,end,width},i) => {
    const delta = end.clone().sub(origin);
    temp.position.copy(origin).lerp(end,0.5);
    temp.quaternion.setFromUnitVectors(up,delta.clone().normalize());
    temp.scale.set(width,delta.length(),width);
    temp.updateMatrix();
    tree.setMatrixAt(i,temp.matrix);
  });
  leaves.forEach(({end,angle,size},i) => {
    temp.position.copy(end);
    temp.rotation.set(-0.51 + random() * 0.74, angle, (random() - 0.5) * 0.76);
    temp.scale.set(size * 1.54, size, 1);
    temp.updateMatrix();
    leafCards.setMatrixAt(i,temp.matrix);
    leafCards.setColorAt(i,new T.Color().setScalar(.64 + random() * 0.68));
  });
  tree.castShadow = leafCards.castShadow = true;
  leafCards.customDepthMaterial = new T.MeshDepthMaterial({ map: canopyMap, alphaTest: 0.48, side: T.DoubleSide, depthPacking: T.RGBADepthPacking });
  const ferns = poissonBanks(random,1.48);
  const undergrowth = new T.InstancedMesh(new T.PlaneGeometry(1,1),fern,ferns.length * 3);
  ferns.forEach(({x,z},i) => {
    for (let cross = 0; cross < 3; cross++) {
      const size = 0.9 + random() * 1.46;
      temp.position.set(x,2.02 + size * .45,z);
      temp.rotation.set((random() - .5) * .48, cross * Math.PI / 3 + i * 2.399, (random() - .5) * .52);
      temp.scale.set(size * 1.40, size, 1);
      temp.updateMatrix();
      undergrowth.setMatrixAt(i * 3 + cross,temp.matrix);
    }
  });
  world.add(tree,leafCards,undergrowth);
  return () => {
    canopyMap.dispose();
    fernMap.dispose();
    leafCards.customDepthMaterial.dispose();
  };
}

function waterPlane(world, time) {
  const pool = new Reflector(new T.PlaneGeometry(28, 105), {
    color: 0x388f84, textureWidth: 768, textureHeight: 448, multisample: 0, clipBias: 0.004,
    shader: {
      name: 'GorgeWater',
      uniforms: { color: {value: null}, tDiffuse: {value: null}, textureMatrix: {value: null}, time },
      vertexShader: `
        uniform mat4 textureMatrix;
        varying vec4 reflection;
        varying vec3 vWorld;
        void main() {
          reflection = textureMatrix * vec4(position,1.0);
          vWorld = (modelMatrix * vec4(position,1.0)).xyz;
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld,1.0);
        }`,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform vec3 color;
        uniform float time;
        varying vec4 reflection;
        varying vec3 vWorld;
        ${noise}
        void main() {
          vec2 p = vWorld.xz;
          vec2 current = vec2(0.12,1.0) + vec2(fbm(p * 0.19) - 0.5,noise(p * 0.16) * 0.3);
          float phase = fract(time * 0.31);
          float heightA = fbm((p - current * phase * 1.7) * vec2(1.25, 2.05));
          float heightB = fbm((p - current * fract(phase + 0.5) * 1.7) * vec2(1.25, 2.05));
          float ripple = mix(heightA,heightB,abs(phase * 2.0 - 1.0));
          vec2 relief = vec2(ripple - 0.5, noise(p * 2.55 + current * time * 1.2) - 0.5);
          vec2 uv = reflection.xy / reflection.w + relief * 0.031;
          vec3 mirrored = texture2D(tDiffuse,clamp(uv,0.003,0.997)).rgb;
          float angle = pow(1.0 - abs(normalize(cameraPosition-vWorld).y), 2.2);
          float glitter = pow(max(0.0,sin(p.y * 13.0 + ripple * 11.0 - time * 5.2)), 17.0) * smoothstep(0.42,0.78,ripple);
          float foam = pow(noise(p * vec2(1.47,0.95) - current * time * 1.6),6.0) *
            max(exp(-length((p-vec2(-8.1,-59.0))*vec2(0.18,0.10))),exp(-length((p-vec2(9.8,-59.0))*vec2(0.23,0.12))));
          vec3 body = color * (0.47 + ripple * 0.62);
          vec3 shaded = mix(body,mirrored * vec3(0.73,0.89,0.88),0.38 + angle * 0.52);
          shaded += vec3(0.62,0.84,0.81) * (glitter * 0.22 + foam * 1.64);
          gl_FragColor = vec4(shaded,1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    }
  });
  pool.position.set(0,-5.48,-28);
  pool.rotation.x = -Math.PI / 2;
  world.add(pool);
  return pool;
}

function cascade(world,time,x,z,width,height,phase) {
  const geometry = new T.PlaneGeometry(width, height, 29, 32);
  const locations = geometry.attributes.position;
  for (let i = 0; i < locations.count; i++) {
    const y = locations.getY(i) / height + 0.5;
    const u = locations.getX(i) / width;
    const flare = 1 + Math.pow(1 - y, 5) * 0.24;
    const drape = Math.sin(u * 38 + phase) * 0.24 + Math.sin(u * 89) * 0.11;
    locations.setX(i,locations.getX(i) * flare + Math.sin(y * 6 + phase) * 0.26);
    locations.setZ(i,drape + (1 - y) ** 4 * 1.05 - y ** 10 * 0.54);
  }
  locations.needsUpdate = true;
  geometry.computeVertexNormals();
  const material = new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide,
    uniforms: { time, phase: { value: phase } },
    vertexShader: flatVertex,
    fragmentShader: `
      varying vec2 vUv;
      uniform float time, phase;
      ${noise}
      void main() {
        vec2 p = vUv;
        float force = noise(vec2(p.x * 9.0,phase));
        vec2 flow = vec2(sin(p.x * 14.0 + p.y * 4.0 + phase) * 0.21, 2.0 + force * 1.85);
        vec2 q = p * vec2(51.0,7.0);
        vec2 a = q + flow * time;
        float turbulence = fbm(q * vec2(0.52,0.77) + flow * time * 1.23);
        float threads = noise(a + vec2(turbulence * 0.85,0.0));
        float strands = pow(0.5 + 0.5 * sin(p.x * 239.0 + turbulence * 3.3 + sin(p.y * 4.0) * 1.7), 3.6);
        float whitewater = smoothstep(0.36,0.81, threads * 0.76 + strands * 0.49);
        float envelope = smoothstep(0.0,0.103,p.x) * smoothstep(0.0,0.103,1.0-p.x);
        float end = (1.0 - smoothstep(0.025,0.24,p.y)) * (0.63 + turbulence * 0.37);
        float alpha = envelope * (0.50 + whitewater * 0.34 + end * 0.15);
        vec3 deep = mix(vec3(0.11,0.27,0.27),vec3(0.36,0.62,0.59),threads);
        vec3 color = mix(deep, vec3(0.83,0.97,0.93), whitewater * 0.73 + end * 0.23);
        gl_FragColor = vec4(color,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
    });
  const sheet = new T.Mesh(geometry,material);
  sheet.position.set(x,-5.3 + height * 0.5,z);
  world.add(sheet);
}

function spray(world, time, random) {
  const coords = [];
  const seeds = [];
  for (let i = 0; i < 680; i++) {
    const center = i % 3 ? -8.1 : 9.8;
    coords.push(center + (random() - 0.5) * (i % 3 ? 9 : 6), -5.1, -59.4 + (random() - 0.5) * 2.5);
    seeds.push(random(),random(),random());
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(coords,3));
  geometry.setAttribute('seed',new T.Float32BufferAttribute(seeds,3));
  const material = new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { time },
    vertexShader: `
      uniform float time;
      attribute vec3 seed;
      varying float opacity;
      void main() {
        float t = fract(seed.x + time * (0.28 + seed.y * 0.39));
        float angle = seed.y * 6.2832;
        vec3 moved = position + vec3(cos(angle) * t * (2.5 + seed.z * 5.9), sin(t * 3.1416) * (0.55 + seed.z * 7.4), sin(angle) * t * 4.4 + t * 3.1);
        vec4 projected = modelViewMatrix * vec4(moved,1.0);
        gl_Position = projectionMatrix * projected;
        gl_PointSize = clamp((140.0 + 590.0 * pow(seed.z, 4.0)) * (0.75 + t * 0.65) / -projected.z,1.0,29.0);
        opacity = sin(t * 3.1416) * (0.15 + seed.z * 0.17);
      }`,
    fragmentShader: `
      varying float opacity;
      void main() {
        float fade = 1.0 - smoothstep(0.02,0.5,length(gl_PointCoord-0.5));
        gl_FragColor = vec4(0.64,0.88,0.84,fade * fade * opacity);
        #include <colorspace_fragment>
      }`
  });
  const points = new T.Points(geometry,material);
  points.frustumCulled = false;
  world.add(points);
}

function shafts(world) {
  const material = new T.ShaderMaterial({
    side:T.DoubleSide, transparent:true, depthWrite:false, blending:T.AdditiveBlending,
    vertexShader: flatVertex,
    fragmentShader: `
      varying vec2 vUv;
      ${noise}
      void main() {
        float t = vUv.y;
        float streak = fbm(vec2(vUv.x * 16.0, t * 1.5));
        float crossSection = pow(max(0.0,1.0 - abs(vUv.x - 0.5) * 2.0), 1.8);
        float fade = smoothstep(0.0,0.25,t) * smoothstep(0.0,0.13,1.0-t);
        gl_FragColor = vec4(1.0,0.88,0.57, crossSection * fade * streak * 0.26);
        #include <colorspace_fragment>
      }`
  });
  for (let i = 0; i < 8; i++) {
    const ray = new T.Mesh(new T.PlaneGeometry(0.84 + i % 4 * 0.65, 27 + i % 3 * 4.0),material);
    ray.position.set(-6 + i * 2.6,9.6,-19 - i * 4.2);
    ray.rotation.set(0.12 + i * 0.015,-0.08 + i * 0.092,0.51);
    world.add(ray);
  }
}

export function makeGorge(scene,world,sunlight,random) {
  const started = performance.now();
  const time = { value: 0 };
  const rock = proceduralMaterial(limestone,{ roughness: 0.82, side: T.DoubleSide });
  cliff(world,rock,true,0,random);
  cliff(world,rock,true,1,random);
  cliff(world,rock,false,-1,random);
  cliff(world,rock,false,1,random);
  for (const side of [-1,1]) {
    const bank = new T.Mesh(new T.BoxGeometry(32,6.8,126,16,3,48),rock);
    bank.position.set(side * 29.8,-1.3,-29);
    bank.castShadow = bank.receiveShadow = true;
    world.add(bank);
  }
  const terrain = buildBridge(world,random);
  const disposeFoliage = foliage(world,random);
  const pool = waterPlane(world,time);
  cascade(world,time,-8.1,-61.2,10.0,26.8,0.48);
  cascade(world,time,-11.1,-60.95,3.1,25.4,1.68);
  cascade(world,time,9.8,-61.4,6.9,23.4,3.22);
  cascade(world,time,6.2,34.4,7.0,22.1,2.2);
  cascade(world,time,-8.6,34.6,4.2,18.6,4.7);
  spray(world,time,random);
  shafts(world);

  const bounce = new T.PointLight(0x94d3bf,73,34,1.25);
  bounce.position.set(-5.7,-3.5,-28);
  scene.add(bounce);
  const fallsBounce = new T.PointLight(0xa6e5d8,144,48,1.42);
  fallsBounce.position.set(-8,-1.6,-54);
  scene.add(fallsBounce);
  sunlight.castShadow = true;
  sunlight.position.set(-16,27,-46);
  sunlight.target.position.set(2,0,-23);
  scene.add(sunlight.target);
  sunlight.shadow.mapSize.set(2048,2048);
  Object.assign(sunlight.shadow.camera,{left:-28,right:28,top:28,bottom:-28,near:0.7,far:94});
  sunlight.shadow.camera.updateProjectionMatrix();
  sunlight.shadow.normalBias = 0.055;
  sunlight.shadow.bias = -0.00025;
  sunlight.shadow.autoUpdate = false;
  sunlight.shadow.needsUpdate = true;
  return {
    terrain,
    update(now) {
      const seconds = Math.max(0,(now - started) / 1000);
      time.value = seconds;
      pool.material.uniforms.time.value = seconds;
    },
    dispose() {
      disposeFoliage();
      pool.dispose();
      sunlight.shadow.dispose();
    }
  };
}
