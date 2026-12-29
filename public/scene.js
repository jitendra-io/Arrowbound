import { addGrove } from './grove.js';
import { outfit } from './characters.js';
import * as T from './three.module.js';
import { archerBody, DISTANCE, BACKSTOP, LAUNCH_HEIGHT, trajectory, wallContact, crosswind, DRAW_SECONDS } from './rules.js';
import { makeChargeAudio, makeDisplacementPass, makeEffects } from './effects.js';
import { makeArrow, makeFirstPersonBow } from './archery.js';
import { makeGorge, makeWoodland } from './gorge.js';

const themes = {
  forest: { sky: 0x9aa886, fog: 0x889975, ground: 0x304420, path: 0x996e46, rock: 0x59665a, leaves: [0x263f2c, 0x395639, 0x516741, 0x64794c], sun: 0xffdf9e },
  waterfall: { sky: 0x9eb9bc, fog: 0x83a6a2, ground: 0x526759, path: 0x89948a, rock: 0x596e71, leaves: [0x244842, 0x3c6353, 0x59816a, 0x79987d], sun: 0xffe4b7 },
  mountains: { sky: 0x9aaac1, fog: 0xa0adbe, ground: 0x809397, path: 0x9b9f98, rock: 0x556278, leaves: [0x334e51, 0x426065, 0x5f797e, 0x71878b], sun: 0xffd0a0 }
};

function randomSource(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

const materials = new Map();
const material = color => {
  if (!materials.has(color)) materials.set(color, new T.MeshStandardMaterial({ color, roughness: 0.86, flatShading: true }));
  return materials.get(color);
};
const rockGeo = new T.IcosahedronGeometry(1, 2);
const rockVertices = rockGeo.attributes.position;
for (let i = 0; i < rockVertices.count; i++) {
  const x = rockVertices.getX(i), y = rockVertices.getY(i), z = rockVertices.getZ(i);
  const ridges = 0.90 + 0.12 * Math.sin(x * 8 + z * 4) * Math.cos(y * 9) + 0.09 * Math.cos(z * 11 - y * 4);
  rockVertices.setXYZ(i, x * ridges, Math.max(-0.53, y * ridges), z * ridges);
}
rockGeo.computeVertexNormals();
const crownGeo = new T.IcosahedronGeometry(1, 1);
const trunkGeo = new T.CylinderGeometry(0.58, 1, 1, 7);
const blockGeo = new T.BoxGeometry(1, 1, 1);
function mesh(parent, geometry, color, x, y, z, sx = 1, sy = 1, sz = 1) {
  const item = new T.Mesh(geometry, material(color));
  item.position.set(x, y, z);
  item.scale.set(sx, sy, sz);
  parent.add(item);
  return item;
}

function groundMaterial(alpine) {
  const ground = new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.94 });
  ground.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec2 groundPoint;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n groundPoint = position.xz;');
    shader.fragmentShader = `
      varying vec2 groundPoint;
      float gritHash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7))) * 43758.5453); }
      float gritNoise(vec2 p) {
        vec2 base = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(gritHash(base),gritHash(base+vec2(1,0)),f.x),
          mix(gritHash(base+vec2(0,1)),gritHash(base+1.0),f.x),f.y);
      }
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        float soil = gritNoise(groundPoint * 5.7) * 0.61 + gritNoise(groundPoint * 28.0) * 0.39;
        float patches = gritNoise(groundPoint * 1.2 + vec2(22.4,9.7));
        float pebbles = smoothstep(0.67,0.93,gritNoise(groundPoint * 17.0) * 0.77 + soil * 0.23);
        diffuseColor.rgb *= 0.68 + soil * 0.36 + patches * 0.24 - pebbles * 0.21;
        ${alpine ? '' : `
          float gap = gritNoise(groundPoint * vec2(.43, .68)) + soil * .32;
          float sunPatch = smoothstep(.56,.91,gap);
          diffuseColor.rgb *= mix(vec3(.49,.61,.47),vec3(1.48,1.25,.91),sunPatch);
        `}
        float detail = gritNoise(groundPoint * 39.0);
        float moss = smoothstep(0.53,0.72,patches + soil * 0.17);
        vec3 tint = ${alpine ? 'vec3(0.73,0.81,0.91)' : 'vec3(0.65,0.86,0.42)'};
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * tint, moss * 0.51);
      `).replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        normal = normalize(normal + vec3(dFdx(detail), dFdy(detail), 0.0) * 0.32);
      `);
  };
  ground.customProgramCacheKey = () => 'terrain-grit-' + alpine;
  return ground;
}

function addSky(scene, palette, theme) {
  const zenith = new T.Color({ forest: 0x698c9b, waterfall: 0x6c9ead, mountains: 0x537fac }[theme]);
  const sky = new T.Mesh(new T.SphereGeometry(185, 24, 12), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false,
    uniforms: { horizon: { value: new T.Color(palette.fog) }, zenith: { value: zenith } },
    vertexShader: `
      varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 horizon, zenith;
      varying vec3 ray;
      float cloudHash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7))) * 43758.5453); }
      float cloudNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(cloudHash(i),cloudHash(i+vec2(1,0)),f.x),
          mix(cloudHash(i+vec2(0,1)),cloudHash(i+1.0),f.x),f.y);
      }
      void main() {
        vec3 direction = normalize(ray);
        float elevation = max(0.0,direction.y);
        vec3 color = mix(horizon,zenith,smoothstep(0.0,0.65,elevation));
        vec2 p = direction.xz / (elevation + 0.22) * 2.8;
        float cloud = 0.59 * cloudNoise(p) + 0.25 * cloudNoise(p * 2.06) + 0.10 * cloudNoise(p * 4.3);
        float veil = smoothstep(0.42,0.69,cloud) * smoothstep(0.03,0.23,elevation);
        color = mix(color,vec3(0.72,0.77,0.79),veil * 0.75);
        gl_FragColor = vec4(color,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  }));
  sky.renderOrder = -100;
  scene.add(sky);
}

function atmosphere(world, theme, random, clock) {
  const snow = theme === 'mountains';
  const positions = [];
  const offsets = [];
  for (let i = 0; i < (snow ? 440 : 215); i++) {
    positions.push((random() - 0.5) * 44, random() * 11, 9 - random() * 68);
    offsets.push(random(), random());
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('seed', new T.Float32BufferAttribute(offsets, 2));
  const material = new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { clock, snow: { value: snow ? 1 : 0 } },
    vertexShader: `
      uniform float clock, snow;
      attribute vec2 seed;
      varying float alpha;
      void main() {
        vec3 p = position;
        p.x = mod(p.x + 22.0 + clock * (0.29 + snow * 0.44), 44.0) - 22.0;
        p.x += sin(clock * 0.63 + seed.x * 51.0) * 0.52;
        p.y = mod(p.y + 11.0 + clock * (0.10 - snow * (0.56 + seed.y * 0.44)), 11.0);
        vec4 view = modelViewMatrix * vec4(p,1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp((11.0 + seed.y * (17.0 + snow * 12.0)) / max(2.0,-view.z),1.0,4.4);
        alpha = (1.0 - smoothstep(22.0,62.0,-view.z)) * smoothstep(0.5,2.9,-view.z)
          * (0.18 + seed.x * 0.30 + snow * 0.10);
      }`,
    fragmentShader: `
      uniform float snow;
      varying float alpha;
      void main() {
        float falloff = 1.0 - smoothstep(0.09,0.50,length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(mix(vec3(0.74,0.66,0.37),vec3(0.79,0.87,0.98),snow), alpha * falloff * falloff);
        #include <colorspace_fragment>
      }`
  });
  const dust = new T.Points(geometry, material);
  dust.frustumCulled = false;
  world.add(dust);
}

function contactShadow(world) {
  const shadow = new T.Mesh(new T.PlaneGeometry(4.3, 2.7), new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      void main() {
        float shade = 1.0 - smoothstep(0.11,0.51,length(vUv - 0.5));
        gl_FragColor = vec4(0.045,0.052,0.040,shade * shade * 0.48);
        #include <colorspace_fragment>
      }`
  }));
  shadow.rotation.x = -Math.PI / 2;
  world.add(shadow);
  return shadow;
}

function mountainRange(world, random, end) {
  const coordinates = [];
  const tones = [];
  const triangles = [];
  const stone = new T.Color(0x46546a);
  const snow = new T.Color(0xccdbdf);
  const rings = 29;
  const sides = 56;
  for (let peak = 0; peak < 14; peak++) {
    const centerX = -110 + peak * 16.5;
    const centerZ = end === 0 ? -99 - random() * 40 : 81 + random() * 47;
    const height = (end === 0 ? 17 : 20) + random() * 26;
    const width = 17 + random() * 15;
    const phase = random() * Math.PI * 2;
    const slopeX = (random() - 0.5) * 16;
    const slopeZ = (random() - 0.5) * 9;
    const first = coordinates.length / 3;
    for (let ring = 0; ring <= rings; ring++) {
      const altitude = ring / rings;
      for (let segment = 0; segment <= sides; segment++) {
        const angle = segment / sides * Math.PI * 2;
        const serration = Math.sin(angle * 5 + phase) * 0.17 + Math.sin(angle * 9 - phase * 2.4) * 0.093;
        const gully = Math.cos(angle * 14 + phase + Math.sin(altitude * 8.2) * 0.62) * 0.115 + Math.sin(angle * 21 + phase - altitude * 5.0) * 0.038;
        const radius = (1 - altitude) ** 1.05 * width * (1 + serration + gully) + 0.10;
        const baseY = altitude * height - 3.1;
        const ridge = (Math.sin(angle * 3.0 + phase) * 0.37 + Math.sin(angle * 7.0 - phase) * 0.17) * Math.sin(altitude * Math.PI) * 8.1;
        const snowline = 0.68 + Math.sin(angle * 2 + phase) * 0.12 + Math.sin(angle * 9 - phase) * 0.07;
        const color = stone.clone().lerp(snow, T.MathUtils.smoothstep(altitude, snowline, snowline + 0.08));
        const rockShade = 0.78 + (0.5 + 0.5 * Math.cos(angle * 3.1 + phase)) * 0.19 + gully;
        coordinates.push(centerX + slopeX * altitude + Math.cos(angle) * radius, baseY + ridge,
          centerZ + slopeZ * altitude + Math.sin(angle) * radius * 0.59);
        color.multiplyScalar(rockShade);
        tones.push(color.r,color.g,color.b);
        if (ring && segment) {
          const a = first + (ring - 1) * (sides + 1) + segment - 1;
          const b = a + sides + 1;
          triangles.push(a,b,a+1,b,b+1,a+1);
        }
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(coordinates,3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(tones,3));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  world.add(new T.Mesh(geometry, new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: T.DoubleSide })));
}

function makeEnvironment(theme) {
  const palette = themes[theme];
  const random = randomSource(206 + theme.length);
  const scene = new T.Scene();
  scene.background = new T.Color(palette.sky);
  scene.fog = new T.FogExp2(palette.fog, theme === 'forest' ? 0.016 : 0.010);
  addSky(scene, palette, theme);
  scene.add(new T.HemisphereLight(0xfff4da, 0x536675, theme === 'waterfall' ? 2 : 1.61));
  const sunlight = new T.DirectionalLight(palette.sun, theme === 'waterfall' ? 2.25 : 2.70);
  sunlight.position.set(-17, 27, -26);
  scene.add(sunlight);
  const fill = new T.DirectionalLight(0xb7d8d0, 0.55);
  fill.position.set(12, 9, 9);
  scene.add(fill);

  const world = new T.Group();
  scene.add(world);
  if (theme === 'waterfall') {
    const gorge = makeGorge(scene, world, sunlight, random);
    return { scene, world, terrain: gorge.terrain, gorge, sunlight };
  }
  sunlight.castShadow = true;
  sunlight.position.set(-17,24,-29);
  sunlight.target.position.set(0,0,-17);
  scene.add(sunlight.target);
  sunlight.shadow.mapSize.set(2048,2048);
  Object.assign(sunlight.shadow.camera,{left:-31,right:31,top:30,bottom:-30,near:0.6,far:95});
  sunlight.shadow.camera.updateProjectionMatrix();
  sunlight.shadow.bias = -0.0002;
  sunlight.shadow.normalBias = 0.046;
  sunlight.shadow.autoUpdate = false;
  sunlight.shadow.needsUpdate = true;
  const clock = { value: 0 };
  const wind = { value: 0 };
  const alpine = theme === 'mountains';
  const heightAt = (x, z) => {
    const edge = Math.abs(x - Math.sin(z * 0.1) * 1.8);
    const blend = T.MathUtils.smoothstep(edge, 5.5, 12);
    const brokenGround = Math.sin(x * 0.24) * Math.cos(z * 0.19) * 1.18 + Math.sin(x * 0.88 + z * 0.52) * 0.18;
    return -0.08 + blend * brokenGround;
  };
  const floor = new T.PlaneGeometry(200, 215, 138, 148);
  floor.rotateX(-Math.PI / 2);
  const positions = floor.attributes.position;
  const colors = [];
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const z = positions.getZ(i) - 25;
    const clearing = Math.abs(x - (alpine ? Math.sin(z * 0.1) * 1.8 : .46 * Math.sin(-z * .23)));
    const height = heightAt(x, z);
    positions.setXYZ(i, x, height, z);
    const edge = T.MathUtils.smoothstep(clearing, 2.0, alpine ? 5.8 : 3.7);
    const color = new T.Color(palette.path).lerp(new T.Color(palette.ground), edge);
    if (alpine) {
      const drift = Math.sin(x * 0.44 + Math.sin(z * 0.23)) * 0.55 + Math.cos(z * 0.46 + x * 0.24) * 0.45;
      color.lerp(new T.Color(0xd1dbe0), T.MathUtils.smoothstep(drift, -0.24, 0.52) * (0.24 + edge * 0.72));
    }
    color.multiplyScalar(0.92 + random() * 0.16);
    colors.push(color.r, color.g, color.b);
  }
  floor.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  floor.computeVertexNormals();
  const terrain = new T.Mesh(floor, groundMaterial(alpine));
  terrain.receiveShadow = true;
  world.add(terrain);

  const disposeWoodland = makeWoodland(world, random, heightAt, alpine);

  if (!alpine) addGrove(world, heightAt, clock);

  const stoneCount = 190;
  const stones = new T.InstancedMesh(rockGeo, material(palette.rock), stoneCount);
  const transform = new T.Object3D();
  for (let i = 0; i < stoneCount; i++) {
    const x = (random() - 0.5) * 82;
    const z = 11 - random() * 108;
    const scale = !alpine && Math.abs(x) < 2.9 ? 0.035 : Math.abs(x) < 6 ? 0.12 + random() * 0.21 : 0.24 + random() ** 3 * 2.6;
    transform.position.set(x, heightAt(x, z) - scale * 0.21, z);
    transform.rotation.set(random(), random() * 7, random());
    transform.scale.set(scale * 1.55, scale, scale * 1.2);
    transform.updateMatrix();
    stones.setMatrixAt(i, transform.matrix);
    stones.setColorAt(i, new T.Color().setScalar(0.7 + random() * 0.43));
  }
  stones.castShadow = stones.receiveShadow = true;
  world.add(stones);

  const grassGeo = new T.BufferGeometry();
  const blades = [];
  const flex = [];
  for (let i = 0; i < 4200; i++) {
    const x = (random() - 0.5) * 54;
    const z = 12 - random() * 83;
    const edge = Math.abs(x - Math.sin(z * 0.1) * 1.8);
    if (edge < 3.5 || edge > 19) continue;
    const y = heightAt(x, z) - 0.045;
    const h = (0.11 + random() ** 2 * 0.54) * (alpine ? 0.61 : 1);
    blades.push(x - 0.07, y, z, x + 0.09, y, z, x + (random() - 0.5) * 0.29, y + h, z + 0.08);
    flex.push(0, 0, h);
  }
  grassGeo.setAttribute('position', new T.Float32BufferAttribute(blades, 3));
  grassGeo.computeVertexNormals();
  grassGeo.setAttribute('flex', new T.Float32BufferAttribute(flex, 1));
  const grassMaterial = new T.MeshStandardMaterial({ color: palette.leaves[3], side: T.DoubleSide, roughness: 1 });
  grassMaterial.onBeforeCompile = shader => {
    shader.uniforms.clock = clock;
    shader.uniforms.wind = wind;
    shader.vertexShader = 'attribute float flex; uniform float clock, wind;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      float breeze = sin(clock * 2.1 + position.x * 0.36 + position.z * 0.55) * 0.17
        + sin(clock * 4.6 + position.z * 0.74) * 0.046;
      transformed.x += flex * (wind * 0.11 + breeze);
      transformed.z += flex * breeze * 0.51;
    `);
  };
  grassMaterial.customProgramCacheKey = () => 'terrain-grass-wind';
  const grass = new T.Mesh(grassGeo, grassMaterial);
  grass.receiveShadow = true;
  world.add(grass);

  if (theme === 'mountains') {
    mountainRange(world, random, 0);
    mountainRange(world, random, 1);
  }

  atmosphere(world, theme, random, clock);
  return { scene, world, terrain, clock, wind, sunlight, disposeWoodland };
}

function limb(parent, start, end, width, color) {
  const a = new T.Vector3(...start);
  const b = new T.Vector3(...end);
  const center = a.clone().lerp(b, 0.5);
  const piece = mesh(parent, trunkGeo, color, center.x, center.y, center.z, width, a.distanceTo(b), width);
  piece.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), b.sub(a).normalize());
  return piece;
}

function makeOpponent(world) {
  const rival = new T.Group();
  const armor = new T.Group();
  rival.add(armor);
  world.add(rival);
  const dark = 0x192d32;
  const leather = 0x644739;

  const head = new T.Group();
  head.position.fromArray(archerBody.head.center);
  armor.add(head);
  const limbs = archerBody.limbs.map(([from, to, width, glove]) => limb(armor, from, to, width, glove ? leather : dark));
  const boots = [
    mesh(armor, crownGeo, dark, -0.53, 0.19, 0.49, 0.25, 0.19, 0.47),
    mesh(armor, crownGeo, dark, 0.59, 0.18, -0.14, 0.25, 0.18, 0.43)
  ];
  const stuckArrows = [new T.Group(), new T.Group()];
  armor.add(...stuckArrows);
  limb(armor, [-0.38, 2.22, 0.15], [0.40, 2.22, 0.15], 0.115, leather);
  const rivalBow = makeBow(armor);
  rivalBow.position.set(0.56, 3.14, 0.45);
  rivalBow.rotation.z = -0.45;
  rivalBow.scale.setScalar(0.82);
  const skins = [false,true].map(demon => outfit({armor,head,limbs,boots}, demon));
  const avatar = { rival, armor, head, setCharacter(index) {
    skins.forEach((skin,i) => skin.show(i === index));
    this.skin = skins[index];
  }, stuckArrows, limbs, boots, rivalBow, previousX: null, stride: 0, speed: 0 };
  avatar.setCharacter(0);
  return avatar;
}

const stepStart = new T.Vector3();
const stepEnd = new T.Vector3();
const stepAxis = new T.Vector3();
const jointPoint = new T.Vector3();
const bend = new T.Vector3();
const restShoulders = [new T.Vector3(-0.39, 3.12, 0), new T.Vector3(0.36, 3.1, 0)];
const restHands = [new T.Vector3(-0.85, 2.45, 0.4), new T.Vector3(0.62, 2.92, 0.47)];
const drawGrip = new T.Vector3();
const drawHand = new T.Vector3();

function placeLimb(segment, start, end) {
  segment.position.copy(start).lerp(end, 0.5);
  stepAxis.subVectors(end, start);
  segment.scale.y = stepAxis.length() + 0.06;
  segment.quaternion.setFromUnitVectors(T.Object3D.DEFAULT_UP, stepAxis.normalize());
}

function poseArms(avatar, time, bowGrip, stringHand, flinch = 0) {
  const { armor, limbs, head, speed, rivalBow } = avatar;
  const sway = Math.sin(time * 2.2) * 0.035;
  const guard = Math.min(1, Math.abs(speed) / 3);
  for (let side = 0; side < 2; side++) {
    const shoulder = restShoulders[side];
    const target = side ? stringHand : bowGrip;
    if (target) armor.worldToLocal(stepEnd.copy(target));
    else {
      stepEnd.copy(restHands[side]);
      stepEnd.x += speed * -0.045 + (side ? 1 : -1) * guard * 0.16;
      stepEnd.y += sway + guard * 0.24 + flinch * (side ? 0.38 : 0.92);
      stepEnd.z += flinch * 0.42;
    }
    // Keep the elbow off the shoulder-to-hand axis so the two segments bend together.
    bend.subVectors(stepEnd, shoulder);
    const length = bend.length();
    bend.normalize();
    jointPoint.set(side ? 0.60 : -0.46, -1, -0.24);
    jointPoint.addScaledVector(bend, -jointPoint.dot(bend)).normalize();
    jointPoint.multiplyScalar(Math.sqrt(Math.max(0.04, 0.63 ** 2 - (length * 0.5) ** 2)));
    jointPoint.addScaledVector(bend, length * 0.5).add(shoulder);
    placeLimb(limbs[side * 2], shoulder, jointPoint);
    placeLimb(limbs[side * 2 + 1], jointPoint, stepEnd);
    if (side && !bowGrip) {
      rivalBow.position.copy(stepEnd);
      rivalBow.rotation.set(0.12 + guard * 0.25, sway * 2, -0.45 + speed * 0.045);
    }
  }
  avatar.skin.animate(time, speed, flinch, Boolean(bowGrip));
  head.rotation.set(bowGrip ? -0.08 : flinch * 0.34, bowGrip ? 0.12 : -speed * 0.055, sway - flinch * 0.23);
}

function sidestep(avatar, seconds, directionScale) {
  const x = avatar.rival.position.x;
  const speed = avatar.previousX === null ? 0 : T.MathUtils.clamp((x - avatar.previousX) / seconds, -8, 8);
  avatar.previousX = x;
  avatar.speed = T.MathUtils.damp(avatar.speed, speed, 14, seconds);
  avatar.stride += Math.abs(avatar.speed) * seconds * 4.9;
  const motion = Math.min(Math.abs(avatar.speed) / 3, 1) * directionScale;
  avatar.armor.rotation.z -= avatar.speed * 0.025 * directionScale;
  avatar.armor.position.y += Math.abs(Math.sin(avatar.stride)) * 0.065 * motion;
  for (let side = 0; side < 2; side++) {
    const thigh = 4 + side * 2;
    const phase = avatar.stride + side * Math.PI;
    const swing = Math.max(0, Math.sin(phase));
    const step = Math.cos(phase) * 0.43 * motion * Math.sign(avatar.speed);
    const lift = swing * swing * 0.24 * motion;
    for (let joint = 0; joint < 2; joint++) {
      const [from, to] = archerBody.limbs[thigh + joint];
      stepStart.fromArray(from);
      stepEnd.fromArray(to);
      if (joint) { stepStart.x += step * 0.54; stepStart.y += lift * 0.62; }
      stepEnd.x += step * (joint ? 1 : 0.54);
      stepEnd.y += lift * (joint ? 1 : 0.62);
      placeLimb(avatar.limbs[thigh + joint], stepStart, stepEnd);
    }
    avatar.boots[side].position.x = archerBody.limbs[thigh + 1][1][0] + step;
    avatar.boots[side].position.y = (side ? 0.18 : 0.19) + lift;
  }
}

function makeWall(world, theme, distance) {
  const { width, height, offset } = BACKSTOP;
  const front = new T.Vector3(0, height / 2, -distance - offset);
  const color = new T.Color(themes[theme].rock);
  mesh(world, blockGeo, color.getHex(), 0, height / 2, front.z - 0.51, width, height, 0.99);
  for (let row = 0; row < 5; row++) {
    for (let column = 0; column < 12; column++) {
      const x = (column + 0.5) * width / 12 - width / 2;
      const offset = row % 2 ? 0.085 : -0.085;
      const shade = color.clone().multiplyScalar(0.75 + ((column * 37 + row * 11) % 19) / 35);
      mesh(world, blockGeo, shade.getHex(), x + offset, (row + 0.5) * height / 5, front.z - 0.12, width / 12 - 0.06, height / 5 - 0.049, 0.24);
    }
  }
  mesh(world, blockGeo, color.clone().multiplyScalar(1.16).getHex(), 0, height, front.z - 0.38, width + 0.34, 0.24, 1.13);
  return { width, height, front };
}

function makeBow(world) {
  const bow = new T.Group();
  const curve = new T.CatmullRomCurve3([
    new T.Vector3(-0.08, -1.1, -0.08), new T.Vector3(0.18, -0.69, 0.12),
    new T.Vector3(0.28, 0, 0.21), new T.Vector3(0.17, 0.68, 0.12),
    new T.Vector3(-0.09, 1.19, -0.11)
  ]);
  mesh(bow, new T.TubeGeometry(curve, 24, 0.075, 6, false), 0x8a593d, 0, 0, 0);
  mesh(bow, trunkGeo, 0x393528, 0.27, 0, 0.21, 0.105, 0.38, 0.105);
  const string = new T.LineCurve3(curve.getPoint(0), curve.getPoint(1));
  mesh(bow, new T.TubeGeometry(string, 1, 0.014, 5, false), 0xeee0b6, 0, 0, 0);
  // The hand is the pivot for every guard and flinch pose.
  for (const piece of bow.children) piece.position.sub(new T.Vector3(0.27, 0, 0.21));
  world.add(bow);
  bow.position.set(-0.86, 3.45, 5.5);
  bow.scale.setScalar(0.62);
  bow.rotation.z = 0.24;
  return bow;
}

function disposeEnvironment(environment) {
  if (!environment) return;
  environment.gorge?.dispose();
  environment.disposeWoodland?.();
  if (!environment.gorge) environment.sunlight?.shadow.dispose();
  const shared = new Set([rockGeo, crownGeo, trunkGeo, blockGeo]);
  const sharedMaterials = new Set(materials.values());
  environment.scene.traverse(item => {
    if (item.geometry && !shared.has(item.geometry)) item.geometry.dispose();
    if (Array.isArray(item.material)) item.material.forEach(part => part.dispose());
    else if (item.material && !sharedMaterials.has(item.material)) item.material.dispose();
    if (item.isInstancedMesh) item.dispose();
  });
}

export function createView(container, insetFrame) {
  const renderer = new T.WebGLRenderer({ antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.07;
  container.append(renderer.domElement);
  const camera = new T.PerspectiveCamera(37, 1, 0.1, 240);
  const receivingCamera = new T.PerspectiveCamera(53, 1, 0.1, 240);
  const cameraHome = new T.Vector3(0, 4.35, 8.8);
  const cameraCenter = new T.Vector3(0, 3.3, -38);
  const lowMotion = matchMedia('(prefers-reduced-motion: reduce)');
  camera.position.copy(cameraHome);
  camera.lookAt(0, 3.3, -38);
  camera.updateMatrixWorld();
  const resize = () => {
    const { clientWidth: width, clientHeight: height } = container;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  };
  new ResizeObserver(resize).observe(container);
  resize();

  const displacement = makeDisplacementPass(renderer);
  const insetDisplacement = makeDisplacementPass(renderer);
  const insetViewport = new T.Vector4();
  const chargeAudio = makeChargeAudio();
  let environment, duelWorld, rival, shooterAvatar, rivalShadow, wall, bow, guide, arrow, effects, animation;
  let ends = [];
  let positions = [0, 0];
  let currentPlayer = 0;
  let observing = false;
  let defeated = false;
  const landed = [];
  function clearArrows() {
    for (const item of landed) {
      item.removeFromParent();
      item.traverse(part => {
        if (Array.isArray(part.material)) part.material.forEach(material => material.dispose());
        else part.material?.dispose();
      });
    }
    landed.length = 0;
  }
  let previewShot = { yaw: 0, pitch: 0.112, element: 'normal', originX: 0 };
  let currentTheme;
  let distance = DISTANCE;
  function setArena(theme, nextDistance = DISTANCE) {
    if (theme === currentTheme && nextDistance === distance) return;
    for (const end of ends) end.effects.dispose();
    clearArrows();
    disposeEnvironment(environment);
    currentTheme = theme;
    distance = nextDistance;
    environment = makeEnvironment(theme);
    if (theme === 'waterfall') environment.world.scale.z = distance / DISTANCE;
    duelWorld = new T.Group();
    environment.scene.add(duelWorld);
    wall = makeWall(duelWorld, theme, distance);
    rival = makeOpponent(duelWorld);
    shooterAvatar = makeOpponent(duelWorld);
    shooterAvatar.rival.rotation.y = Math.PI;
    rivalShadow = contactShadow(duelWorld);
    bow = makeFirstPersonBow(duelWorld);
    arrow = makeArrow(duelWorld);
    ends = [0, 1].map(() => {
      const root = new T.Group();
      duelWorld.add(root);
      return { root, effects: makeEffects(root, wall) };
    });
    guide = new T.Group();
    const dot = new T.SphereGeometry(0.047, 6, 4);
    const glow = new T.MeshBasicMaterial({ color: 0xe0ffa8, transparent: true, opacity: 0.7 });
    for (let i = 0; i < 14; i++) guide.add(new T.Mesh(dot, glow));
    duelWorld.add(guide);
    guide.visible = false;
    animation = null;
    setTurn(0, 0);
  }

  function positionArchers(shooterX = positions[currentPlayer], defenderX = -positions[1 - currentPlayer]) {
    rival.rival.position.set(defenderX, 0, -distance);
    shooterAvatar.rival.position.set(shooterX, 0, 6.95);
    rivalShadow.position.x = defenderX - 0.30;
  }

  function setPositions(next) {
    positions = [...next];
    if (!environment || animation) return;
    positionArchers();
    camera.position.set(positions[currentPlayer], cameraHome.y, cameraHome.z);
    camera.lookAt(cameraCenter);
    camera.updateMatrixWorld();
  }

  function setTurn(index, player, observer = false, knockout = false) {
    chargeAudio.stop();
    currentPlayer = player;
    observing = observer;
    defeated = knockout;
    rival.previousX = shooterAvatar.previousX = null;
    rival.speed = shooterAvatar.speed = 0;
    const opponent = 1 - player;
    environment.world.rotation.y = player * Math.PI;
    environment.world.position.z = player ? -distance : 0;
    environment.world.updateMatrixWorld(true);
    environment.scene.background.set(themes[currentTheme].sky);
    environment.scene.fog.color.set(themes[currentTheme].fog);
    if (player === 1) {
      environment.scene.background.lerp(new T.Color(0xe9c29b), 0.24);
      environment.scene.fog.color.lerp(new T.Color(0xb1a3a7), 0.29);
    }
    environment.sunlight.shadow.needsUpdate = true;
    positionArchers();
    rival.setCharacter(opponent);
    shooterAvatar.setCharacter(player);
    rival.stuckArrows.forEach((group, index) => { group.visible = index === opponent; });
    rivalShadow.position.set(rival.rival.position.x - 0.30, groundAt(rival.rival.position.x, rival.rival.position.z) + 0.037, rival.rival.position.z + 0.28);
    if (environment.wind) environment.wind.value = crosswind(currentTheme, index);
    arrow.root.visible = true;
    ends.forEach((end, side) => { end.root.visible = side === opponent; });
    effects = ends[opponent].effects;
    effects.resetFrame();
    if (index === 0) for (const end of ends) end.effects.resetMarks();
    if (index === 0) clearArrows();
    camera.position.set(positions[currentPlayer], cameraHome.y, cameraHome.z);
    camera.lookAt(cameraCenter);
    camera.updateMatrixWorld();
    animation = null;
  }

  function aimFromPointer(clientX, clientY) {
    const rect = container.getBoundingClientRect();
    const pointer = new T.Vector2((clientX - rect.left) / rect.width * 2 - 1, 1 - (clientY - rect.top) / rect.height * 2);
    const aimRay = new T.Raycaster();
    aimRay.setFromCamera(pointer, camera);
    const point = aimRay.ray.intersectPlane(new T.Plane(new T.Vector3(0, 0, 1), distance), new T.Vector3());
    if (!point) return null;
    const x = point.x - positions[currentPlayer];
    return { yaw: T.MathUtils.clamp(Math.atan2(x, distance), -0.45, 0.45), pitch: T.MathUtils.clamp(Math.atan2(point.y - LAUNCH_HEIGHT, Math.hypot(distance, x)), -0.16, 0.75) };
  }

  function preview(shot, index, active) {
    guide.visible = active;
    previewShot = shot;
    if (!animation) arrow.select(shot.element);
    if (!active) return null;
    const flight = trajectory(shot, currentTheme, index, distance);
    const limit = Math.min(flight.duration, 0.74);
    guide.children.forEach((dot, i) => {
      const [x, y, z] = flight.at((i + 3) * limit / 17);
      dot.position.set(x, y, -z);
    });
    const x = Math.tan(shot.yaw) * distance;
    const y = LAUNCH_HEIGHT + Math.tan(shot.pitch) * Math.hypot(distance, x);
    const projected = new T.Vector3(x + shot.originX, y, -distance).project(camera);
    return [(projected.x + 1) * 50, (1 - projected.y) * 50];
  }

  function opponentMarker() {
    const position = rival.rival.position.clone().add(new T.Vector3(0, 4.92, 0));
    position.project(camera);
    return [(position.x + 1) * 50, (1 - position.y) * 50];
  }

  const heading = new T.Vector3();
  const nock = new T.Vector3();
  const arrowTip = new T.Vector3();
  const nextTip = new T.Vector3();
  const impactPoint = new T.Vector3();
  const contactDirection = new T.Vector3();
  const soundOffset = new T.Vector3();
  const soundRight = new T.Vector3();
  const receiveFocus = new T.Vector3();
  const receiveAnchor = new T.Vector3();
  const receiveImpact = new T.Vector3();
  const terrainRay = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0), 0, 20);

  function groundAt(x, z) {
    terrainRay.ray.origin.set(x, 10, z);
    return terrainRay.intersectObject(environment.terrain, true)[0]?.point.y ?? (environment.gorge ? -5.48 : 0);
  }

  function perspectiveSound(point, view) {
    soundOffset.subVectors(point, view.position);
    const distance = soundOffset.length();
    soundRight.setFromMatrixColumn(view.matrixWorld, 0);
    return { distance, pan: T.MathUtils.clamp(soundOffset.dot(soundRight) / Math.max(4, distance), -0.90, 0.90) };
  }

  function poseBow(shot, tension, recoil, hand, lift) {
    const aspect = T.MathUtils.clamp(camera.aspect, 0.72, 1.7);
    const revealFrost = shot.element === 'ice' ? lift * 0.075 : 0;
    bow.root.position.set((shot.originX ?? positions[currentPlayer]) + 0.34 * aspect + shot.yaw * 0.43 - lift * 0.12 - revealFrost, 3.93 + (shot.pitch - 0.125) * 0.34 + lift * 0.057, 6.62);
    bow.root.rotation.set(-0.10 - shot.pitch * 0.62 + lift * 0.095, -shot.yaw * 0.62, -0.43 - lift * 0.074);
    bow.root.scale.setScalar(0.91);
    bow.pose(tension, recoil, hand);
    heading.set(shot.yaw * 0.76 - 0.16, shot.pitch * 0.76 + 0.16, -1).normalize();
  }

  function shoot(shot, viewMode, delay, onImpact, onRelease) {
    guide.visible = false;
    arrow.select(shot.element);
    const tension = 0.69 + (shot.power - 25) / 75 * 0.31;
    poseBow(shot, tension, 0, 1, 1);
    arrow.nock(bow.nock(nock), heading);
    const launchTip = arrow.root.position.clone();
    const launchDirection = heading.clone();
    const flight = trajectory(shot, currentTheme, shot.index, distance);
    const origin = flight.at(0);
    const initialVelocity = flight.velocityAt(0);
    const velocity = new T.Vector3(initialVelocity[0], initialVelocity[1], -initialVelocity[2]);
    const offset = launchTip.clone().sub(new T.Vector3(origin[0], origin[1], -origin[2]));
    const span = 0.39;
    const correction = launchDirection.clone().multiplyScalar(velocity.length()).sub(velocity);
    const visualFlight = {
      at(time) {
        const [x, y, z] = flight.at(time);
        const u = Math.min(1, time / span);
        const positionWeight = (1 + 2 * u) * (1 - u) ** 2;
        const velocityWeight = time * (1 - u) ** 2;
        return [
          x + offset.x * positionWeight + correction.x * velocityWeight,
          y + offset.y * positionWeight + correction.y * velocityWeight,
          z - offset.z * positionWeight - correction.z * velocityWeight
        ];
      }
    };
    const [x, y, z] = visualFlight.at(flight.duration);
    const landing = new T.Vector3(x, y, -z);
    animation = { shot, viewMode, onImpact, onRelease, flight, visualFlight, launchTip, launchDirection, contactTime: flight.duration,
      landing, surface: 'air', groundHeight: 0, tension, started: performance.now() + delay, resolved: false, released: false, impacted: false };
    receiveImpact.copy(landing).y += 0.8;
    receiveAnchor.set(landing.x + 6.9, Math.max(3.75, landing.y + 2.05), landing.z + 2.4);
    chargeAudio.play(shot.element, DRAW_SECONDS + delay / 1000);
  }

  function resolve(shot) {
    if (animation?.shot.index !== shot.index) return;
    const { flight, visualFlight } = animation;
    const [, endY] = flight.at(flight.duration);
    let surface = 'air';
    let contactTime = flight.duration + 0.21;
    let groundHeight = 0;
    const wallHit = wallContact(flight, distance);
    if (shot.depth !== null) {
      surface = 'archer';
      contactTime = flight.timeAtDistance(shot.depth);
    } else if (wallHit) {
      surface = 'wall';
      contactTime = wallHit.time;
    } else if (shot.zone === 'splash') {
      surface = 'near';
      contactTime = flight.duration;
    } else if (!flight.reachesTarget || endY < 0.55) {
      surface = 'ground';
      contactTime = Math.min(flight.floorTime, flight.duration + 0.16);
      const [groundX, , groundZ] = flight.at(contactTime);
      groundHeight = groundAt(groundX, -groundZ);
    }
    const [contactX, contactY, contactZ] = visualFlight.at(contactTime);
    const landing = new T.Vector3(contactX, surface === 'ground' ? groundHeight : contactY, -contactZ);
    const side = contactX > 0.45 ? -1 : 1;
    const height = shot.element === 'thunder' ? 2.55 : shot.element === 'storm' ? 1.86 : 0.72;
    receiveImpact.copy(landing).y += height;
    const lateral = shot.element === 'thunder' || shot.element === 'storm' ? 8.4 : 6.9;
    receiveAnchor.set(landing.x + lateral * side, Math.max(3.75, landing.y + 2.05), landing.z + 2.4);
    Object.assign(animation, { shot, contactTime, landing, surface, groundHeight, resolved: true });
  }

  function receiveView(animation, time, aspect) {
    const progress = Math.min(1, time / animation.contactTime);
    const [x, y, z] = animation.visualFlight.at(Math.min(animation.contactTime, time + 0.037));
    receiveFocus.set(x, y, -z);
    const settle = T.MathUtils.smoothstep(progress, 0.74, 1);
    receiveFocus.lerp(receiveImpact, settle);
    const defender = -positions[1 - currentPlayer];
    const approach = T.MathUtils.smoothstep(progress, 0.51, 1);
    receivingCamera.position.set(defender + 1.8, 5.4, -distance + 0.55).lerp(receiveAnchor, approach);
    receivingCamera.fov = 56 - T.MathUtils.smoothstep(progress, 0.22, 0.94) * 9;
    receivingCamera.aspect = aspect;
    receivingCamera.lookAt(receiveFocus);
    receivingCamera.updateProjectionMatrix();
    receivingCamera.updateMatrixWorld();
    return receivingCamera;
  }

  function observerView() {
    receivingCamera.position.set(-positions[1 - currentPlayer] + 1.95, 5.55, -distance + 0.52);
    receivingCamera.aspect = camera.aspect;
    receivingCamera.fov = 49;
    receivingCamera.lookAt(positions[currentPlayer], 3.2, 3);
    receivingCamera.updateProjectionMatrix();
    receivingCamera.updateMatrixWorld();
    return receivingCamera;
  }

  function opponentDrawView(shot, time, aspect) {
    const draw = T.MathUtils.smoothstep(time, -DRAW_SECONDS, 0);
    receivingCamera.aspect = aspect;
    receivingCamera.fov = 43;
    receivingCamera.position.set(shot.originX + 3.75, 4.48, 3.45 + draw * 0.28);
    receivingCamera.lookAt(shot.originX + 0.15, 3.50, 6.44);
    receivingCamera.updateProjectionMatrix();
    receivingCamera.updateMatrixWorld();
    return receivingCamera;
  }

  let previousFrame = 0;
  renderer.setAnimationLoop(now => {
    if (!environment) return;
    const seconds = T.MathUtils.clamp((now - previousFrame) / 1000, 0.001, 0.05);
    previousFrame = now;
    environment.gorge?.update(now);
    if (environment.clock && !lowMotion.matches) environment.clock.value = now / 1000;
    effects.resetFrame();
    effects.updateMarks(now);
    arrow.animate(now);
    rival.armor.rotation.z = defeated ? -1.20 : Math.sin(now / 460) * 0.016;
    rival.armor.position.y = defeated ? -0.07 : Math.sin(now / 370) * 0.025;
    rival.armor.position.z = defeated ? -0.35 : 0;
    rival.armor.rotation.x = defeated ? -0.23 : 0;
    shooterAvatar.armor.rotation.z = 0;
    shooterAvatar.armor.position.y = 0;
    camera.position.set(positions[currentPlayer], cameraHome.y, cameraHome.z);
    const activeShot = animation;
    let shotTime = 0;
    let flightSpeed = 0;
    let contactSound;
    let impactFlinch = 0;
    positionArchers();
    if (!animation) {
      poseBow(previewShot, 0, 0, 0, 0);
      if (!lowMotion.matches) {
        const breathing = Math.sin(now * 0.0019);
        bow.root.position.y += breathing * 0.017;
        bow.root.rotation.z += breathing * 0.012;
      }
      if (arrow.root.visible) arrow.nock(bow.nock(nock), heading);
    } else {
      const { visualFlight, launchTip, launchDirection, contactTime, surface, groundHeight, onImpact, onRelease, tension, shot, started } = animation;
      let t = (now - started) / 1000 - DRAW_SECONDS;
      const waitAt = animation.flight.duration - 0.068;
      if (!animation.resolved && t > waitAt) {
        animation.started += (t - waitAt) * 1000;
        t = waitAt;
      }
      shotTime = t;
      const amplification = lowMotion.matches ? 0.34 : 1;
      if (t < 0) {
        camera.position.x = shot.originX;
        const draw = T.MathUtils.clamp(1 + t / DRAW_SECONDS, 0, 1);
        const pull = T.MathUtils.smoothstep(draw, 0.08, 0.84);
        const settle = Math.sin(draw * Math.PI) * 0.008;
        poseBow(shot, pull * tension, settle, T.MathUtils.smoothstep(draw, 0, 0.18), pull);
        arrow.root.visible = true;
        arrow.nock(bow.nock(nock), heading);
        if (shot.element !== 'normal') effects.charge(shot.element, draw, arrow.root.position, heading, amplification);
        if (shot.element === 'storm' && !lowMotion.matches) {
          const buffeting = draw * draw * 0.039;
          camera.position.x += Math.sin(t * 19) * buffeting;
          camera.position.y += Math.sin(t * 27) * buffeting * 0.54;
        }
      } else if (t < contactTime) {
        if (!animation.released) {
          animation.released = true;
          onRelease();
        }
        const snap = 1 - T.MathUtils.smoothstep(t, 0, 0.064);
        const afterSnap = Math.max(0, t - 0.064);
        const vibration = -Math.sin(afterSnap * 75) * Math.exp(-afterSnap * 18);
        const recovery = lowMotion.matches ? 0 : vibration;
        poseBow(shot, snap * tension + 0.14 * recovery, 0.091 * recovery, 1 - T.MathUtils.smoothstep(t, 0, 0.14), Math.exp(-t * 9));
        const [x, y, z] = visualFlight.at(t);
        const [nx, ny, nz] = visualFlight.at(t + 0.006);
        const easeGround = surface === 'ground' ? T.MathUtils.smoothstep(t, contactTime - 0.11, contactTime) : 0;
        arrowTip.set(x, T.MathUtils.lerp(y, groundHeight, easeGround), -z);
        nextTip.set(nx - x, ny - y, z - nz);
        flightSpeed = nextTip.length() / 0.006;
        const flutter = lowMotion.matches ? 0 : Math.exp(-t * 9) * 0.085;
        arrow.root.visible = true;
        arrow.place(arrowTip, nextTip, t * (8.5 + shot.power * 0.035), Math.sin(t * 93) * flutter, Math.sin(t * 68) * flutter * 0.51);
        if (shot.element !== 'normal') effects.trail(shot.element, visualFlight, t, contactTime, surface);
        effects.launchWeather(shot.element, t, launchTip, launchDirection, amplification, true);
      } else {
        arrow.root.visible = false;
        poseBow(shot, 0, 0, 0, 0);
        const [x, y, z] = visualFlight.at(contactTime);
        const [nx, ny, nz] = visualFlight.at(contactTime + 0.01);
        const life = t - contactTime;
        impactPoint.copy(animation.landing);
        if (shot.depth !== null) {
          const steady = 1 - T.MathUtils.smoothstep(life, 0.04, 0.27);
          positionArchers(positions[currentPlayer], T.MathUtils.lerp(-positions[shot.opponent], shot.defenderX, steady));
        }
        contactDirection.set(nx - x, ny - y, z - nz).normalize();
        if (!animation.impacted) {
          animation.impacted = true;
          if (surface !== 'air') {
            const stormFloor = shot.element === 'storm' && surface !== 'ground' ? groundAt(impactPoint.x, impactPoint.z + 0.72) : groundHeight;
            if (shot.element !== 'normal') effects.impact(shot.element, impactPoint, surface, contactDirection, now, shot.index, stormFloor);
            contactSound = { surface, element: shot.element };
            if (surface !== 'near') {
              const lodged = arrow.root.clone();
              lodged.visible = true;
              for (const variant of [...lodged.children]) {
                if (!variant.visible) variant.removeFromParent();
              }
              lodged.traverse(part => {
                if (Array.isArray(part.material)) part.material = part.material.map(material => material.clone());
                else if (part.material) part.material = part.material.clone();
              });
              const parent = surface === 'archer' ? rival.stuckArrows[shot.opponent] : ends[shot.opponent].root;
              parent.add(lodged);
              animation.lodged = lodged;
              const contactPoint = impactPoint.clone();
              if (surface === 'ground') contactPoint.y = groundHeight + 0.025;
              animation.lodgePoint = parent.worldToLocal(contactPoint.clone());
              animation.lodgeAxis = parent.worldToLocal(contactPoint.add(contactDirection)).sub(animation.lodgePoint).normalize();
              landed.push(lodged);
            }
          }
          onImpact();
        }
        if (animation.lodged) {
          const lodged = animation.lodged;
          const settling = 1 - Math.exp(-life * 11);
          const pulse = lowMotion.matches ? 0 : Math.sin(life * 75) * Math.exp(-life * 11);
          lodged.position.copy(animation.lodgePoint).addScaledVector(animation.lodgeAxis, (surface === 'wall' ? 0.07 : 0.16) * settling);
          const kick = (surface === 'wall' ? 0.21 : 0.12) * shot.power / 100;
          lodged.quaternion.setFromUnitVectors(T.Object3D.DEFAULT_UP, animation.lodgeAxis);
          lodged.rotateX(pulse * kick);
          lodged.rotateZ(pulse * kick * 0.42);
          lodged.rotateY(contactTime * (8.5 + shot.power * 0.035));
        }
        if (surface !== 'air' && shot.element !== 'normal') effects.burst(life, lowMotion.matches ? 0.34 : 1);
        if (shot.knockout) {
          const collapse = T.MathUtils.smoothstep(life, 0.08, 0.84);
          rival.armor.rotation.z = -1.20 * collapse;
          rival.armor.position.y = -0.07 * collapse;
          rival.armor.rotation.x = -0.23 * collapse;
          rival.armor.position.z = -0.35 * collapse;
        } else if (shot.damage) {
          const response = (1 - Math.exp(-life * 36)) * Math.exp(-life * 7);
          const strength = (0.16 + Math.min(shot.damage, 24) * 0.008) * (lowMotion.matches ? 0.55 : 1);
          const flinch = response * strength;
          impactFlinch = flinch * 3;
          rival.armor.rotation.z -= contactDirection.x * flinch;
          rival.armor.rotation.x -= flinch * (shot.zone === 'head' ? 1.8 : 1.05);
          rival.armor.position.y -= flinch * (shot.zone === 'limb' ? 0.85 : 0.42);
          rival.armor.position.z -= flinch * 0.9;
        }
        if (!lowMotion.matches && surface !== 'air') {
          const shake = Math.sin(Math.min(1, life * 23) * Math.PI / 2) * Math.exp(-life * 9) * (surface === 'archer' ? 0.21 : 0.135);
          camera.position.x += Math.sin(life * 76) * shake;
          camera.position.y += Math.cos(life * 63) * shake * 0.65;
        }
      }
    }
    const direct = activeShot?.resolved && activeShot.shot.depth !== null;
    const freeze = direct && shotTime >= activeShot.contactTime ? 1 - T.MathUtils.smoothstep(shotTime - activeShot.contactTime, 0.04, 0.27) : 0;
    const defender = T.MathUtils.lerp(-positions[1 - currentPlayer], direct ? activeShot.shot.defenderX : 0, freeze);
    positionArchers(shotTime < 0 && activeShot ? activeShot.shot.originX : positions[currentPlayer], defender);
    sidestep(rival, seconds, lowMotion.matches || defeated ? 0 : 1 - freeze);
    sidestep(shooterAvatar, seconds, lowMotion.matches ? 0 : 1);
    camera.lookAt(cameraCenter);
    camera.updateMatrixWorld();
    const incoming = Boolean(activeShot?.released && shotTime >= 0);
    const receiverMain = observing || activeShot?.viewMode === 'receiver';
    const watchingDraw = Boolean(activeShot && shotTime < 0.085);
    const defenderView = aspect => {
      if (watchingDraw) return opponentDrawView(activeShot.shot, shotTime, aspect);
      return incoming ? receiveView(activeShot, shotTime, aspect) : observerView();
    };
    const primary = receiverMain ? defenderView(camera.aspect) : camera;
    poseArms(rival, lowMotion.matches ? 0 : now / 1000, null, null, impactFlinch);
    if (watchingDraw) {
      bow.grip(drawGrip);
      bow.nock(drawHand);
      drawHand.x -= 0.09;
      if (shotTime >= 0) {
        const release = T.MathUtils.smoothstep(shotTime, 0, 0.085);
        drawHand.z += release * 0.58;
        drawHand.y += release * 0.12;
      }
      poseArms(shooterAvatar, lowMotion.matches ? 0 : now / 1000, drawGrip, drawHand);
    } else {
      poseArms(shooterAvatar, lowMotion.matches ? 0 : now / 1000);
    }
    if (flightSpeed) chargeAudio.fly(perspectiveSound(arrowTip, primary), flightSpeed);
    else chargeAudio.fly();
    if (contactSound) {
      const listener = perspectiveSound(impactPoint, primary);
      chargeAudio.contact(contactSound.surface, listener);
      if (contactSound.element !== 'ice' && contactSound.element !== 'normal') chargeAudio.strike(contactSound.element, listener);
    }
    bow.root.visible = !receiverMain || watchingDraw;
    shooterAvatar.rival.visible = receiverMain;
    shooterAvatar.rivalBow.visible = !watchingDraw;
    effects.faceCamera(primary);
    displacement.render(environment.scene, primary, effects.distort);

    if (activeShot?.viewMode === 'shared' && !insetFrame.hidden) {
      const width = insetFrame.clientWidth;
      const height = insetFrame.clientHeight;
      if (width && height) {
        const left = insetFrame.offsetLeft + insetFrame.clientLeft;
        const bottom = container.clientHeight - insetFrame.offsetTop - insetFrame.clientTop - height;
        insetViewport.set(left, bottom, width, height);
        const secondary = defenderView(width / height);
        bow.root.visible = watchingDraw;
        shooterAvatar.rival.visible = true;
        effects.faceCamera(secondary);
        insetDisplacement.render(environment.scene, secondary, effects.distort, insetViewport);
      }
    }
    bow.root.visible = true;
  });

  function thumbnail(theme, canvas) {
    const miniature = makeEnvironment(theme);
    const miniatureCamera = new T.PerspectiveCamera(37, 4, 0.1, 240);
    miniatureCamera.position.set(1, 5, 10);
    miniatureCamera.lookAt(theme === 'forest' ? -8 : 0, 8, -72);
    canvas.width = 320;
    canvas.height = 80;
    const oldSize = renderer.getSize(new T.Vector2());
    const ratio = renderer.getPixelRatio();
    renderer.setPixelRatio(1);
    renderer.setSize(320, 80, false);
    renderer.render(miniature.scene, miniatureCamera);
    canvas.getContext('2d').drawImage(renderer.domElement, 0, 0);
    renderer.setPixelRatio(ratio);
    renderer.setSize(oldSize.x, oldSize.y, false);
    disposeEnvironment(miniature);
  }
  return { setArena, setTurn, setPositions, aimFromPointer, preview, opponentMarker, shoot, resolve, thumbnail, enableSound: chargeAudio.enable };
}
