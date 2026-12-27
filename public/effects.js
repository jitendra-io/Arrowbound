import * as T from './three.module.js';

const vertexShader = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const noiseShader = `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), u.x), mix(hash(i+vec2(0,1)), hash(i+1.0), u.x), u.y);
}`;

function spriteAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  for (let frame = 0; frame < 8; frame++) {
    context.save();
    context.translate(frame % 4 * 128, Math.floor(frame / 4) * 128);
    context.beginPath();
    context.rect(0, 0, 128, 128);
    context.clip();
    const t = frame / 7;
    for (let lobe = 0; lobe < 16; lobe++) {
      const angle = lobe * 2.399;
      const reach = lobe / 15;
      const x = 64 + Math.sin(angle + t * 2.1) * reach * (18 + t * 17);
      const y = 77 + Math.cos(angle) * reach * 19 - reach * t * 45;
      const radius = 13 + (1 - reach) * 18;
      const gradient = context.createRadialGradient(x, y, 1, x, y, radius);
      gradient.addColorStop(0, '#fff');
      gradient.addColorStop(0.38, 'rgba(255,255,255,0.42)');
      gradient.addColorStop(1, 'rgba(255,255,255,0)');
      context.fillStyle = gradient;
      context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    context.restore();
  }
  const texture = new T.CanvasTexture(canvas);
  texture.minFilter = T.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

const palettes = {
  fire: { core: 0xfff3a2, edge: 0xff4314, smoke: 0xe05422, light: 0xff742a },
  thunder: { core: 0xffe4ff, edge: 0xc34bff, smoke: 0x321b48, light: 0xd988ff },
  storm: { core: 0xf4e1ff, edge: 0x8177ff, smoke: 0x6062ca, light: 0x9279ff },
  water: { core: 0xb4ffff, edge: 0x09a9da, smoke: 0x48a3cc, light: 0x62dfff },
  ice: { core: 0xf3fcff, edge: 0x4caaff, smoke: 0x9fd8f5, light: 0x8cd6ff }
};

export function makeChargeAudio() {
  let context;
  let noiseBuffer;
  let playing;
  let moving;

  function prepareNoise() {
    if (noiseBuffer) return;
    noiseBuffer = context.createBuffer(1, Math.ceil(context.sampleRate * 1.6), context.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let low = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      low = low * 0.92 + white * 0.08;
      data[i] = white * 0.63 + low * 0.37;
    }
  }

  function enable() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    context ??= new Audio();
    prepareNoise();
    if (context.state === 'suspended') context.resume().catch(() => {});
  }

  function play(element, drawSeconds) {
    if (!context || context.state !== 'running' || !['thunder', 'storm', 'fire', 'water'].includes(element)) return;
    stop();
    const thunder = element === 'thunder';
    const fire = element === 'fire';
    const water = element === 'water';
    const start = context.currentTime + 0.01;
    const release = start + drawSeconds;
    const end = release + (thunder ? 0.22 : 0.37);
    const source = context.createBufferSource();
    source.buffer = noiseBuffer;
    const falloff = context.createBiquadFilter();
    falloff.type = thunder || fire || water ? 'bandpass' : 'lowpass';
    falloff.Q.value = thunder ? 0.94 : 0.38;
    falloff.frequency.setValueAtTime(thunder ? 1400 : fire ? 420 : water ? 530 : 260, start);
    falloff.frequency.exponentialRampToValueAtTime(thunder ? 4200 : fire ? 1480 : water ? 1880 : 920, release);
    falloff.frequency.exponentialRampToValueAtTime(thunder ? 530 : fire ? 275 : water ? 355 : 180, end);
    const volume = context.createGain();
    volume.gain.setValueAtTime(0.0001, start);
    if (thunder) {
      for (const [fraction, strength] of [[0.18,0.04],[0.36,0.07],[0.52,0.05],[0.65,0.12],[0.79,0.085],[0.91,0.14]]) {
        const snap = start + fraction * drawSeconds;
        volume.gain.setValueAtTime(strength, snap);
        volume.gain.exponentialRampToValueAtTime(0.0008, snap + 0.027);
      }
    } else if (fire || water) {
      volume.gain.linearRampToValueAtTime(0.043, start + drawSeconds * 0.32);
      volume.gain.linearRampToValueAtTime(0.15, release - 0.05);
    } else {
      volume.gain.linearRampToValueAtTime(0.21, release - 0.045);
    }
    volume.gain.setValueAtTime(thunder ? 0.28 : water ? 0.21 : 0.32, release);
    volume.gain.exponentialRampToValueAtTime(0.0001, end);
    source.connect(falloff).connect(volume).connect(context.destination);
    source.start(start);
    source.stop(end + 0.01);
    playing = { source, volume };
    source.onended = () => {
      if (playing?.source === source) playing = undefined;
      source.disconnect();
      falloff.disconnect();
      volume.disconnect();
    };
  }

  function stop() {
    fly();
    if (!playing) return;
    const { source, volume } = playing;
    const now = context.currentTime;
    volume.gain.cancelScheduledValues(now);
    volume.gain.setValueAtTime(volume.gain.value, now);
    volume.gain.linearRampToValueAtTime(0, now + 0.034);
    source.stop(now + 0.04);
    playing = undefined;
  }

  function fly(listener, speed) {
    if (context?.state !== 'running') return;
    const now = context.currentTime;
    if (!listener) {
      if (!moving) return;
      const old = moving;
      moving = undefined;
      old.volume.gain.setTargetAtTime(0, now, 0.024);
      old.source.stop(now + 0.11);
      return;
    }
    if (!moving) {
      const source = context.createBufferSource();
      const band = context.createBiquadFilter();
      const volume = context.createGain();
      const pan = context.createStereoPanner();
      source.buffer = noiseBuffer;
      source.loop = true;
      band.type = 'bandpass';
      band.Q.value = 1.07;
      volume.gain.value = 0;
      source.connect(band).connect(volume).connect(pan).connect(context.destination);
      source.start(now);
      source.onended = () => {
        source.disconnect();
        band.disconnect();
        volume.disconnect();
        pan.disconnect();
      };
      moving = { source, band, volume, pan };
    }
    const proximity = 1 / (1 + (listener.distance / 7.2) ** 1.68);
    moving.band.frequency.setTargetAtTime(950 + speed * 23 + proximity * 465, now, 0.032);
    moving.pan.pan.setTargetAtTime(listener.pan, now, 0.036);
    moving.volume.gain.setTargetAtTime((0.051 + speed * 0.0019) * proximity, now, 0.037);
  }

  function contact(surface, listener) {
    if (context?.state !== 'running') return;
    const now = context.currentTime + Math.min(0.18, listener.distance / 343);
    const stone = surface === 'wall';
    const archer = surface === 'archer';
    const duration = archer ? 0.16 : stone ? 0.13 : 0.10;
    const strength = 1 / (1 + listener.distance / 22);
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const volume = context.createGain();
    const resonance = context.createOscillator();
    const ringing = context.createGain();
    const pan = context.createStereoPanner();
    source.buffer = noiseBuffer;
    filter.type = 'bandpass';
    filter.Q.value = archer ? 1.12 : stone ? 0.78 : 0.65;
    filter.frequency.value = archer ? 610 : stone ? 2750 : 390;
    volume.gain.setValueAtTime(0.27 * strength, now);
    volume.gain.exponentialRampToValueAtTime(0.0003, now + duration);
    resonance.type = 'sine';
    resonance.frequency.setValueAtTime(archer ? 135 : stone ? 474 : 96, now);
    resonance.frequency.exponentialRampToValueAtTime(archer ? 62 : stone ? 224 : 48, now + duration);
    ringing.gain.setValueAtTime((archer ? 0.16 : 0.067) * strength, now);
    ringing.gain.exponentialRampToValueAtTime(0.0002, now + duration);
    pan.pan.value = listener.pan;
    source.connect(filter).connect(volume).connect(pan).connect(context.destination);
    resonance.connect(ringing).connect(pan);
    source.start(now);
    resonance.start(now);
    source.stop(now + duration);
    resonance.stop(now + duration);
    resonance.onended = () => {
      for (const node of [source, filter, volume, resonance, ringing, pan]) node.disconnect();
    };
  }

  function strike(element, listener) {
    if (context?.state !== 'running' || !noiseBuffer) return;
    const now = context.currentTime + Math.min(0.18, listener.distance / 343);
    const noise = context.createBufferSource();
    noise.buffer = noiseBuffer;
    const filter = context.createBiquadFilter();
    const water = element === 'water';
    const storm = element === 'storm';
    filter.type = water ? 'bandpass' : 'lowpass';
    const fire = element === 'fire';
    filter.frequency.setValueAtTime(fire ? 1770 : water ? 2350 : storm ? 960 : 4300, now);
    filter.frequency.exponentialRampToValueAtTime(fire ? 270 : water ? 390 : storm ? 230 : 170, now + (fire || water || storm ? 0.24 : 0.13));
    const gain = context.createGain();
    const volume = 1 / (1 + listener.distance / 45);
    gain.gain.setValueAtTime((fire ? 0.25 : water ? 0.23 : storm ? 0.16 : 0.32) * volume, now);
    gain.gain.exponentialRampToValueAtTime((storm ? 0.26 : 0.10) * volume, now + 0.15);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (storm ? 0.99 : 0.69));
    const pan = context.createStereoPanner();
    pan.pan.value = listener.pan;
    noise.connect(filter).connect(gain).connect(pan).connect(context.destination);
    noise.start(now);
    noise.stop(now + (storm ? 1 : 0.70));
    noise.onended = () => {
      noise.disconnect();
      filter.disconnect();
      gain.disconnect();
      pan.disconnect();
    };
  }
  return { enable, play, stop, fly, contact, strike };
}

function makeElectricGlow(world) {
  const geometry = new T.BufferGeometry();
  const capacity = 520 * 6;
  const positions = new T.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(T.DynamicDrawUsage);
  const profiles = new T.BufferAttribute(new Float32Array(capacity * 2), 2).setUsage(T.DynamicDrawUsage);
  const axes = new T.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('position', positions);
  geometry.setAttribute('profile', profiles);
  geometry.setAttribute('strokeAxis', axes);
  const material = new T.ShaderMaterial({
    side: T.DoubleSide, transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false,
    vertexShader: `
      attribute vec2 profile;
      attribute vec3 strokeAxis;
      varying vec2 vProfile;
      void main() {
        vProfile = vec2(sign(profile.x), profile.y);
        vec4 p = modelViewMatrix * vec4(position,1.0);
        vec3 side = cross(mat3(modelViewMatrix) * strokeAxis,-p.xyz);
        p.xyz += side / max(length(side),0.00001) * profile.x;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec2 vProfile;
      void main() {
        float edge = abs(vProfile.x);
        float core = exp(-edge * edge * 119.0);
        float mid = exp(-edge * edge * 27.0);
        float halo = exp(-edge * edge * 5.6) * (1.0 - smoothstep(0.64, 1.0, edge));
        vec3 color = mix(vec3(0.56, 0.07, 1.0), vec3(0.93, 0.24, 1.0), mid);
        color = mix(color, vec3(1.0, 0.84, 1.0), core);
        gl_FragColor = vec4(color, (core * 0.94 + mid * 0.26 + halo * 0.32) * vProfile.y);
        #include <colorspace_fragment>
      }`
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  world.add(mesh);
  const direction = new T.Vector3();
  const sides = [-1, 1, -1, -1, 1, 1];
  const ends = [false, false, true, true, false, true];
  let cursor = 0;
  return {
    clear() {
      cursor = 0;
      mesh.visible = false;
    },
    segment(a, b, width, intensity) {
      if (cursor + 6 > capacity || intensity < 0.018) return;
      direction.subVectors(b, a).normalize();
      for (let i = 0; i < 6; i++) {
        const anchor = ends[i] ? b : a;
        const sign = sides[i];
        positions.setXYZ(cursor, anchor.x, anchor.y, anchor.z);
        axes.setXYZ(cursor, direction.x, direction.y, direction.z);
        profiles.setXY(cursor, sign * width, intensity);
        cursor++;
      }
    },
    show() {
      mesh.visible = cursor > 0;
      geometry.setDrawRange(0, cursor);
      positions.needsUpdate = profiles.needsUpdate = axes.needsUpdate = true;
    }
  };
}

function strikePaths(hit, ground, incoming, shotIndex) {
  let seed = (Math.floor(hit.x * 18301 + hit.z * 16231 + incoming.y * 95629 + shotIndex * 44101) >>> 0) || 42;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const network = [];
  function path(from, to, steps, jitter, width, start, groundHeight = null) {
    const points = [from.clone()];
    for (let i = 1; i < steps; i++) {
      const u = i / steps;
      const spread = Math.sin(u * Math.PI) * jitter;
      const point = from.clone().lerp(to, u);
      point.x += (random() - 0.5) * spread;
      point.z += (random() - 0.5) * spread;
      point.y = groundHeight ?? (point.y + (random() - 0.5) * spread * 0.48);
      points.push(point);
    }
    points.push(to.clone());
    network.push({ points, width, start });
    return points;
  }
  const bearing = Math.atan2(-incoming.x, -incoming.z);
  const side = Math.abs(incoming.x) > 0.075 ? Math.sign(-incoming.x) : shotIndex % 2 ? 1 : -1;
  const slant = bearing + side * (0.61 + random() * 0.37);
  const reach = 10.0 + random() * 6.1;
  const sky = hit.clone().add(new T.Vector3(Math.sin(slant) * reach * 0.84, 11.1 + random() * 4.6 - incoming.y * 2.9, 7.5 + Math.cos(slant) * reach * 0.56));
  const sideAxis = new T.Vector3(Math.cos(slant), 0, -Math.sin(slant));
  const main = path(sky, hit, 29, 2.37, 0.94, 0);
  for (let i = 0; i < 10; i++) {
    const at = 3 + i * 2;
    const from = main[at];
    const side = i % 2 ? 1 : -1;
    const tip = from.clone().addScaledVector(sideAxis, side * (3.8 + random() * 6.3))
      .add(new T.Vector3((random() - 0.5) * 1.9, 3.5 - random() * 9.0, 1.6 + (random() - 0.5) * 5.1));
    tip.y = Math.max(ground + 0.13, tip.y);
    const fork = path(from, tip, 10, 1.27, 0.30, at * 0.0027);
    for (const index of [3, 6]) {
      const start = fork[index];
      const leaf = start.clone().add(new T.Vector3(side * (0.9 + random() * 2.1), 1.25 - random() * 2.9, (random() - 0.5) * 3.2));
      leaf.y = Math.max(ground + 0.12, leaf.y);
      path(start, leaf, 5, 0.74, 0.15, at * 0.0027 + index * 0.0045);
    }
  }
  const base = hit.clone();
  base.y = ground + 0.08;
  if (hit.y > base.y + 0.10) path(hit, base, 7, 0.54, 0.40, 0.055);
  for (let i = 0; i < 9; i++) {
    const angle = bearing + (i / 8 - 0.5) * Math.PI + (random() - 0.5) * 0.30;
    const reach = 2.1 + random() * 5.8;
    const end = base.clone().add(new T.Vector3(Math.sin(angle) * reach, 0, Math.max(0.12, Math.cos(angle) * reach + 0.2)));
    const fork = path(base, end, 9, 1.42, 0.245, 0.088 + i * 0.002, base.y);
    path(fork[5], end.clone().add(new T.Vector3(Math.cos(angle + 0.82) * 1.7, 0, -0.74)), 6, 1.25, 0.13, 0.12, base.y);
  }
  return network;
}

function makeBillboards(world, atlas) {
  const billboards = [];
  for (let index = 0; index < 30; index++) {
    const material = new T.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { atlas: { value: atlas }, frame: { value: 0 }, opacity: { value: 0 }, color: { value: new T.Color() } },
      vertexShader,
      fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D atlas;
        uniform float frame, opacity;
        uniform vec3 color;
        void main() {
          vec2 cell = vec2(mod(frame, 4.0), 1.0 - floor(frame / 4.0));
          float cloud = texture2D(atlas, (vUv * 0.96 + 0.02 + cell) / vec2(4.0, 2.0)).a;
          gl_FragColor = vec4(mix(color, vec3(1.0), cloud * cloud * 0.8), cloud * opacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    });
    const item = new T.Mesh(new T.PlaneGeometry(1, 1), material);
    item.visible = false;
    world.add(item);
    billboards.push(item);
  }
  return billboards;
}

function scarMaterial() {
  return new T.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3,
    uniforms: { heat: { value: 0 } },
    vertexShader,
    fragmentShader: `
      varying vec2 vUv;
      uniform float heat;
      ${noiseShader}
      float fissures(vec2 p) {
        vec2 id = floor(p), f = fract(p);
        float nearest = 10.0, next = 10.0;
        for (int y = -1; y <= 1; y++) {
          for (int x = -1; x <= 1; x++) {
            vec2 cell = vec2(float(x), float(y));
            vec2 seed = vec2(hash(id + cell), hash(id + cell + 31.7));
            vec2 delta = cell + seed - f;
            float d = dot(delta, delta);
            next = min(next, max(nearest, d));
            nearest = min(nearest, d);
          }
        }
        return 1.0 - smoothstep(0.01, 0.10, next - nearest);
      }
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float n = noise(vUv * 16.0) * 0.22 + noise(vUv * 68.0) * 0.11;
        float r = length(p * vec2(1.04, 1.23)) + n;
        float soot = 1.0 - smoothstep(0.38, 0.97, r);
        float rim = (1.0 - smoothstep(0.0, 0.09, abs(r - 0.69))) * step(0.61, noise(vUv * 44.0));
        float coals = fissures(vUv * 13.0 + vec2(n * 3.5)) * (1.0 - smoothstep(0.36, 0.91, r));
        float ember = coals * heat * (0.32 + noise(vUv * 30.0 + heat) * 0.86);
        vec3 burn = mix(vec3(0.055, 0.026, 0.019), vec3(0.38, 0.105, 0.033), rim);
        burn += vec3(1.55, 0.32, 0.016) * ember;
        gl_FragColor = vec4(burn, clamp(soot * 0.93 + rim * 0.25 + ember * 0.32, 0.0, 1.0));
        #include <colorspace_fragment>
      }
    `
  });
}

function frostMaterial() {
  return new T.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3,
    uniforms: { spread: { value: 0 }, center: { value: new T.Vector2(0.5, 0.5) } },
    vertexShader,
    fragmentShader: `
      varying vec2 vUv;
      uniform float spread;
      uniform vec2 center;
      ${noiseShader}
      void main() {
        vec2 p = (vUv - center) * vec2(1.0, 0.52);
        vec2 grain = vUv * vec2(103.0, 65.0);
        float detail = noise(grain);
        float rime = noise(grain * 0.31 + detail * 0.72);
        float flake = pow(max(0.0, sin((grain.x + grain.y * 0.93 + rime * 2.7) * 2.8)), 11.0);
        float needles = pow(max(0.0, sin((grain.y - grain.x * 0.59 + rime * 2.3) * 2.1)), 13.0);
        float seams = max(flake * smoothstep(0.40, 0.70, rime), needles * smoothstep(0.46, 0.80, detail));
        float edge = length(p) + noise(vUv * 24.0) * 0.049 + detail * 0.019;
        float coverage = 1.0 - smoothstep(spread - 0.046, spread, edge);
        float front = exp(-abs(edge - spread + 0.029) * 76.0) * coverage;
        vec3 frozen = mix(vec3(0.12, 0.33, 0.47), vec3(0.74, 0.94, 1.0),
          0.17 + detail * 0.25 + rime * 0.24 + seams * 0.31);
        frozen += vec3(0.39, 0.76, 1.0) * front * 0.47;
        gl_FragColor = vec4(frozen, coverage * (0.32 + rime * 0.28 + seams * 0.26) + front * 0.18);
        #include <colorspace_fragment>
      }
    `
  });
}

function makeIceCrystals(world, wall) {
  const crystal = new T.ConeGeometry(1, 2, 5);
  const material = new T.MeshPhysicalMaterial({
    color: 0xc2f3ff, emissive: 0x125780, emissiveIntensity: 0.44, roughness: 0.17,
    metalness: 0.16, clearcoat: 0.90, clearcoatRoughness: 0.13, flatShading: true
  });
  const charge = new T.InstancedMesh(crystal, material, 22);
  const maximum = 560;
  const wallGrowth = new T.InstancedMesh(crystal, material, maximum);
  const up = new T.Vector3(0, 1, 0);
  const dummy = new T.Object3D();
  const axis = new T.Vector3();
  const root = new T.Vector3();
  const spikes = [];
  let active = false;
  charge.instanceMatrix.setUsage(T.DynamicDrawUsage);
  wallGrowth.instanceMatrix.setUsage(T.DynamicDrawUsage);
  charge.frustumCulled = wallGrowth.frustumCulled = false;
  charge.visible = wallGrowth.visible = false;
  for (let i = 0; i < charge.count; i++) charge.setColorAt(i, new T.Color(i % 4 ? 0x7cdefa : 0xeafcff));
  world.add(charge, wallGrowth);

  function place(mesh, index, position, direction, length, width) {
    dummy.position.copy(position).addScaledVector(direction, length);
    dummy.quaternion.setFromUnitVectors(up, direction);
    dummy.rotateY(index * 2.399);
    dummy.scale.set(width, length, width * 0.79);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
  }

  function gather(origin, forward, side, vertical, progress) {
    charge.visible = true;
    for (let i = 0; i < charge.count; i++) {
      const phase = i * 2.399;
      const grow = T.MathUtils.smoothstep(progress, 0.16 + i % 7 * 0.075, 0.83 + i % 3 * 0.063);
      const collapse = 1 - T.MathUtils.smoothstep(progress, 0.1, 0.79);
      const angle = phase + progress * (1.3 + i % 6 * 0.38);
      const x = Math.cos(angle), y = Math.sin(angle);
      const radius = 0.022 + collapse * (0.19 + i % 5 * 0.082);
      root.copy(origin).addScaledVector(side, x * radius).addScaledVector(vertical, y * radius)
        .addScaledVector(forward, -0.037 - i % 6 * (0.009 + collapse * 0.024));
      axis.copy(forward).multiplyScalar(0.44 - i % 5 * 0.19)
        .addScaledVector(side, x).addScaledVector(vertical, y).normalize();
      const length = grow * (0.048 + i % 7 * 0.017);
      place(charge, i, root, axis, length, length * (0.25 + i % 3 * 0.07));
    }
    charge.instanceMatrix.needsUpdate = true;
  }

  function spread(x, y, now) {
    let seed = Math.round((x * 331 + y * 281 + spikes.length * 811) * 131) >>> 0;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const left = wall.front.x - wall.width / 2;
    const bottom = wall.front.y - wall.height / 2;
    const centers = [[x, y]];
    if (!spikes.length) {
      for (let row = 0; row < 5; row++) {
        for (let col = 0; col < 14; col++) {
          centers.push([left + (col + 0.21 + random() * 0.60) / 14 * wall.width,
            bottom + (row + 0.24 + random() * 0.54) / 5 * wall.height]);
        }
      }
    } else {
      for (let i = 0; i < 9; i++) {
        centers.push([x + (random() - 0.5) * 4.0, y + (random() - 0.5) * 2.0]);
      }
    }
    for (const [cx, cy] of centers) {
      if (spikes.length >= maximum) break;
      const dx = cx - x;
      const dy = cy - y;
      const range = Math.hypot(dx, dy * 1.48);
      const normal = Math.atan2(dy, dx);
      const density = range < 0.75 ? 9 : 3 + Math.floor(random() * 3);
      for (let i = 0; i < density && spikes.length < maximum; i++) {
        const from = new T.Vector3(T.MathUtils.clamp(cx + (random() - 0.5) * 0.40, left + 0.06, left + wall.width - 0.06),
          T.MathUtils.clamp(cy + (random() - 0.5) * 0.36, bottom + 0.04, bottom + wall.height - 0.06), wall.front.z + 0.037);
        const angle = normal + (random() - 0.5) * 3.4;
        const aim = new T.Vector3(Math.cos(angle), Math.sin(angle), 0.34 + random() * 1.04).normalize();
        if (from.x + aim.x * 0.95 > left + wall.width || from.x + aim.x * 0.95 < left) aim.x *= -0.58;
        if (from.y + aim.y * 0.95 > bottom + wall.height || from.y + aim.y * 0.95 < bottom) aim.y *= -0.58;
        aim.normalize();
        const length = (0.085 + random() * 0.30) * (range < 0.75 ? 2.55 : i === 0 ? 2.1 : 1.12);
        const width = length * (0.22 + random() * 0.21);
        const delay = Math.min(0.92, range * 0.079) + random() * 0.11;
        wallGrowth.setColorAt(spikes.length, new T.Color(i % 3 === 0 ? 0xbcf5ff : i % 3 === 1 ? 0x61bce6 : 0x8fd9ed));
        spikes.push({ from, aim, length, width, begins: now + delay * 1000, complete: false });
      }
    }
    wallGrowth.count = spikes.length;
    if (wallGrowth.instanceColor) wallGrowth.instanceColor.needsUpdate = true;
    wallGrowth.visible = Boolean(spikes.length);
    active = Boolean(spikes.length);
  }

  function update(now) {
    if (!active) return;
    active = false;
    for (let i = 0; i < spikes.length; i++) {
      const { from, aim, length, width, begins, complete } = spikes[i];
      if (complete) continue;
      const grow = T.MathUtils.smoothstep(now - begins, 0, 320);
      place(wallGrowth, i, from, aim, grow * length, grow * width);
      if (grow === 1) spikes[i].complete = true;
      else active = true;
    }
    wallGrowth.instanceMatrix.needsUpdate = true;
  }
  return {
    gather, spread, update,
    hideCharge() { charge.visible = false; },
    reset() {
      spikes.length = 0;
      active = false;
      wallGrowth.count = 0;
      wallGrowth.visible = false;
    }
  };
}

function makeWaterFx(world, wall) {
  const count = 72;
  const drops = new T.InstancedMesh(new T.SphereGeometry(1, 8, 6), new T.MeshPhysicalMaterial({
    color: 0xa2e2f5, emissive: 0x24647d, emissiveIntensity: 0.38, metalness: 0.32,
    roughness: 0.16, clearcoat: 1, transparent: true, opacity: 0.82, depthWrite: false
  }), count);
  drops.instanceMatrix.setUsage(T.DynamicDrawUsage);
  drops.frustumCulled = false;
  drops.visible = false;
  for (let i = 0; i < count; i++) drops.setColorAt(i, new T.Color(i % 5 === 0 ? 0xe6faff : 0x74c3e6));
  world.add(drops);
  const crownGeometry = new T.PlaneGeometry(1, 1, 52, 6);
  const crownPositions = crownGeometry.attributes.position.setUsage(T.DynamicDrawUsage);
  const crown = new T.Mesh(crownGeometry, new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide,
    uniforms: { age: { value: 0 }, fade: { value: 0 } },
    vertexShader,
    fragmentShader: `
      varying vec2 vUv;
      uniform float age, fade;
      ${noiseShader}
      void main() {
        float turbulence = noise(vUv * vec2(83.0,12.0) + vec2(0.0,age * 11.0));
        float branch = smoothstep(0.44,0.76, noise(vec2(vUv.x * 33.0, vUv.y * 2.9 - age * 2.8)));
        float crest = pow(vUv.y, 2.3);
        float tear = smoothstep(0.15, 0.55, turbulence + (1.0-vUv.y) * 0.49);
        vec3 water = mix(vec3(0.08,0.27,0.38),vec3(0.65,0.91,1.0),crest * 0.68 + branch * 0.30);
        gl_FragColor = vec4(water, (0.23 + crest * 0.51) * tear * fade);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  crown.frustumCulled = false;
  crown.visible = false;
  world.add(crown);
  const wet = new T.Group();
  world.add(wet);
  const patchMaterial = new T.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4,
    uniforms: { age: { value: 0 }, vertical: { value: 0 } },
    vertexShader,
    fragmentShader: `
      varying vec2 vUv;
      uniform float age, vertical;
      ${noiseShader}
      void main() {
        vec2 p = (vUv - vec2(0.5, mix(0.5,0.71,vertical))) * 2.0;
        float mark = 1.0 - smoothstep(0.22, 0.86, length(p * vec2(1.0,1.22)) + noise(vUv * 13.0) * 0.19);
        float drip = smoothstep(0.65,0.81,noise(vec2(vUv.x * 52.0,4.0)));
        drip *= vertical * (1.0 - smoothstep(0.20,0.70,vUv.y)) *
          (1.0 - smoothstep(0.64 + 0.08 * sin(vUv.x * 29.0),0.82,vUv.y + exp(-age * 2.5) * 0.71));
        float glint = pow(max(0.0,sin(vUv.x * 56.0 + vUv.y * 31.0 + noise(vUv * 31.0) * 3.0)),12.0);
        float fade = 1.0 - smoothstep(2.8,5.8,age);
        vec3 color = mix(vec3(0.037,0.114,0.16),vec3(0.55,0.78,0.85),glint * exp(-age * 1.8) * 0.48);
        gl_FragColor = vec4(color, min(1.0, mark * 0.64 + drip * 0.49) * fade);
        #include <colorspace_fragment>
      }`
  });

  const dummy = new T.Object3D();
  const axis = new T.Vector3();
  const point = new T.Vector3();
  const up = new T.Vector3(0, 1, 0);

  function bead(index, position, direction, size, stretch) {
    dummy.position.copy(position);
    dummy.quaternion.setFromUnitVectors(up, direction);
    dummy.scale.set(size, size * stretch, size * 0.88);
    dummy.updateMatrix();
    drops.setMatrixAt(index, dummy.matrix);
  }

  function charge(origin, heading, right, vertical, t) {
    drops.visible = true;
    drops.count = 34;
    const onset = T.MathUtils.smoothstep(t, 0.05, 0.32);
    for (let i = 0; i < drops.count; i++) {
      const phase = i * 2.399 + t * (3.8 + i % 5 * 0.78);
      const pull = T.MathUtils.smoothstep(t, i % 6 * 0.05, 0.65 + i % 4 * 0.11);
      const radius = (1 - pull) * (0.27 + i % 8 * 0.075) + 0.028;
      point.copy(origin).addScaledVector(right, Math.cos(phase) * radius)
        .addScaledVector(vertical, Math.sin(phase) * radius)
        .addScaledVector(heading, (i % 9 - 4) * (0.024 + (1 - pull) * 0.095));
      axis.copy(right).multiplyScalar(Math.sin(phase)).addScaledVector(vertical, -Math.cos(phase)).normalize();
      const size = (0.008 + i % 6 * 0.0042) * onset * (1 - pull * 0.51);
      bead(i, point, axis, size, 1.0 + pull * 2.6);
    }
    drops.instanceMatrix.needsUpdate = true;
  }

  function trail(flight, t, fade) {
    drops.visible = true;
    drops.count = 62;
    for (let i = 0; i < drops.count; i++) {
      const drift = (i + 1) / drops.count * 0.36;
      const [x, y, z] = flight.at(Math.max(0, t - drift));
      const phase = i * 2.399 + t * (3.3 + i % 5 * 0.8);
      const width = drift * (0.55 + i % 8 * 0.27);
      point.set(x + Math.cos(phase) * width, y + Math.sin(phase) * width * 0.64 - drift * drift * 2.3, -z + drift * 1.03);
      axis.set(Math.cos(phase) * 0.28, Math.sin(phase) * 0.22 - drift, -1).normalize();
      bead(i, point, axis, t > drift ? (0.013 + i % 7 * 0.009) * (1 - drift * 1.83) * fade : 0, 1.3 + (1 - drift * 2) * 1.85);
    }
    drops.instanceMatrix.needsUpdate = true;
  }

  function splash(hit, normal, right, vertical, rebound, t, ground) {
    const rise = 1 - Math.exp(-t * 8);
    const sheetFade = 1 - T.MathUtils.smoothstep(t, 0.36, 0.84);
    crown.visible = sheetFade > 0 && t > 0.01;
    if (crown.visible) {
      for (let i = 0; i < crownPositions.count; i++) {
        const u = i % 53 / 52;
        const height = 1 - Math.floor(i / 53) / 6;
        const angle = u * Math.PI * 2;
        const jagged = 0.47 + 0.28 * Math.sin(angle * 9 + t * 5) + 0.22 * Math.sin(angle * 17 - t * 4.0);
        const lip = 0.91 + height * (0.25 + jagged * 0.26);
        const radius = (0.11 + rise * 1.85) * lip;
        point.copy(hit).addScaledVector(right, Math.cos(angle) * radius)
          .addScaledVector(vertical, Math.sin(angle) * radius * (ground ? 0.89 : 1))
          .addScaledVector(normal, 0.04 + height * (0.13 + jagged * 0.94) * rise)
          .addScaledVector(rebound, height * t * 0.42);
        if (!ground) point.y -= height * t * t * 0.91;
        crownPositions.setXYZ(i, point.x, Math.max(ground ? hit.y + 0.04 : 0.03, point.y), point.z);
      }
      crownPositions.needsUpdate = true;
      crown.material.uniforms.age.value = t;
      crown.material.uniforms.fade.value = sheetFade;
    }
    drops.visible = t < 1.30;
    drops.count = count;
    if (!drops.visible) return;
    for (let i = 0; i < count; i++) {
      const angle = i * 2.399;
      const speed = 0.92 + i % 17 * 0.22;
      const radial = i % 12 * 0.34 + 1.35;
      axis.copy(normal).multiplyScalar(speed)
        .addScaledVector(right, Math.cos(angle) * radial)
        .addScaledVector(vertical, Math.sin(angle) * radial)
        .addScaledVector(rebound, i % 3 * 0.42);
      point.copy(hit).addScaledVector(axis, t);
      point.y = Math.max(ground ? hit.y + 0.037 : 0.025, point.y - t * t * 5.2);
      axis.y -= t * 7.0;
      axis.normalize();
      const fade = 1 - T.MathUtils.smoothstep(t, 0.29 + i % 5 * 0.078, 0.66 + i % 8 * 0.085);
      bead(i, point, axis, (0.022 + i % 9 * 0.011) * fade, 1.2 + sheetFade * 2.6);
    }
    drops.instanceMatrix.needsUpdate = true;
  }

  function leaveWet(hit, surface, now) {
    const upright = surface !== 'ground';
    const patch = new T.Mesh(new T.PlaneGeometry(upright ? 3.4 : 4.1, upright ? 3.45 : 3.1), patchMaterial.clone());
    patch.userData.start = now;
    patch.material.uniforms.vertical.value = upright ? 1 : 0;
    patch.position.copy(hit);
    if (upright) {
      patch.position.y = Math.max(1.63, hit.y - 0.69);
      patch.position.z = wall.front.z + 0.032;
    } else {
      patch.position.y += 0.028;
      patch.rotation.x = -Math.PI / 2;
    }
    wet.add(patch);
  }

  function remove(patch) {
    patch.removeFromParent();
    patch.geometry.dispose();
    patch.material.dispose();
  }

  return {
    charge, trail, splash, leaveWet,
    hide() { drops.visible = crown.visible = false; },
    update(now) {
      for (const patch of [...wet.children]) {
        const seconds = (now - patch.userData.start) / 1000;
        if (seconds > 5.8) remove(patch);
        else patch.material.uniforms.age.value = seconds;
      }
    },
    clear() { for (const patch of [...wet.children]) remove(patch); },
    dispose() { patchMaterial.dispose(); }
  };
}

function makeStormVortex(world) {
  const age = { value: 0 };
  const envelope = { value: 0 };
  const lean = { value: new T.Vector2() };
  const swirl = { value: 1 };
  const geometry = new T.CylinderGeometry(1, 1, 1, 56, 24, true);
  const material = new T.ShaderMaterial({
    uniforms: { age, envelope, lean, swirl },
    transparent: true, depthWrite: false, side: T.DoubleSide,
    vertexShader: `
      uniform float age, envelope, swirl;
      uniform vec2 lean;
      varying vec2 vUv;
      varying vec3 vNormal, vEye;
      void main() {
        vUv = uv;
        float h = position.y + 0.5;
        float taper = 0.31 + h * 2.13 + h * h * 0.71;
        float spin = uv.x * 6.283185;
        float gust = sin(spin * 3.0 + h * 18.0 - age * 25.0 * swirl) * 0.10;
        vec2 axis = lean * h * h + vec2(sin(h * 5.4 + age * 7.6), cos(h * 4.1 - age * 6.3)) * h * 0.37;
        vec3 displaced = vec3(position.x * (taper + gust) * envelope + axis.x,
          h * (6.9 + age * 1.9) * envelope, position.z * (taper + gust) * envelope + axis.y);
        vec4 p = modelViewMatrix * vec4(displaced,1.0);
        vNormal = normalize(normalMatrix * normal);
        vEye = -p.xyz;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      uniform float age, envelope, swirl;
      varying vec2 vUv;
      varying vec3 vNormal, vEye;
      ${noiseShader}
      void main() {
        float spin = vUv.x * 6.283185;
        float wrap = sin(spin * 3.0 - vUv.y * 31.0 - age * 29.0 * swirl);
        vec2 clouds = vec2(cos(spin - age * 8.0 * swirl), sin(spin - age * 8.0 * swirl));
        float vapor = noise(clouds * 4.3 + vec2(vUv.y * 19.0, age * 4.6));
        float bands = pow(0.5 + 0.5 * wrap, 3.0) * (0.35 + vapor * 0.65);
        float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vEye))), 1.9);
        float ends = smoothstep(0.0,0.08,vUv.y) * (1.0 - smoothstep(0.72,1.0,vUv.y));
        vec3 tone = mix(vec3(0.20,0.23,0.39), vec3(0.78,0.89,1.0), 0.19 + bands * 0.57 + rim * 0.20);
        gl_FragColor = vec4(tone, ends * envelope * (0.21 + bands * 0.66 + rim * 0.18));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const funnel = new T.Mesh(geometry, material);
  funnel.visible = false;
  funnel.frustumCulled = false;
  const debris = new T.InstancedMesh(new T.OctahedronGeometry(1), new T.MeshStandardMaterial({
    color: 0xb2a38b, roughness: 0.91, flatShading: true, transparent: true
  }), 68);
  debris.instanceMatrix.setUsage(T.DynamicDrawUsage);
  debris.frustumCulled = false;
  debris.visible = false;
  for (let i = 0; i < debris.count; i++) {
    debris.setColorAt(i, new T.Color(i % 3 === 0 ? 0xb6cce0 : i % 3 === 1 ? 0x7a754e : 0xc2aba1));
  }
  const base = new T.Vector3();
  const transform = new T.Object3D();
  world.add(funnel, debris);

  function hide() {
    funnel.visible = debris.visible = false;
  }

  return {
    hide,
    start(hit, floor, incoming, shotIndex) {
      base.set(hit.x, floor + 0.038, hit.z + 0.72);
      lean.value.set(incoming.x * 2.8 + (shotIndex % 2 ? 0.46 : -0.46), Math.max(-0.55, incoming.z * 0.65));
      swirl.value = shotIndex % 2 ? -1 : 1;
    },
    draw(t, amplification) {
      if (t < 0 || t >= 1) {
        hide();
        return;
      }
      const grow = 0.26 + T.MathUtils.smoothstep(t, 0, 0.17) * 0.74;
      const disperse = 1 - T.MathUtils.smoothstep(t, 0.70, 1);
      const strength = grow * disperse;
      age.value = t;
      envelope.value = strength;
      funnel.position.copy(base);
      funnel.visible = debris.visible = true;
      debris.material.opacity = strength * 0.83;
      for (let i = 0; i < debris.count; i++) {
        const rise = (i / debris.count + t * (0.80 + i % 6 * 0.078)) % 1;
        const angle = i * 2.399 + swirl.value * t * (9.0 + i % 11 * 0.36) * (0.62 + amplification * 0.38);
        const radius = (0.35 + rise * 2.43) * strength * (0.76 + i % 7 * 0.078);
        transform.position.set(base.x + Math.cos(angle) * radius + lean.value.x * rise * rise,
          base.y + rise * (6.9 + t * 1.9) * strength,
          base.z + Math.sin(angle) * radius + lean.value.y * rise * rise);
        transform.rotation.set(angle * 2.4, angle, angle * 1.4);
        const size = (0.025 + i % 8 * 0.015) * strength;
        transform.scale.set(size * 1.7, size * (0.36 + i % 3 * 0.21), size * 0.63);
        transform.updateMatrix();
        debris.setMatrixAt(i, transform.matrix);
      }
      debris.instanceMatrix.needsUpdate = true;
    }
  };
}

export function makeEffects(world, wall) {
  const iceCrystals = makeIceCrystals(world, wall);
  const waterFx = makeWaterFx(world, wall);
  const stormVortex = makeStormVortex(world);
  const atlas = spriteAtlas();
  const clouds = makeBillboards(world, atlas);
  const light = new T.PointLight(0xffffff, 0, 19, 1.65);
  const floorFill = new T.PointLight(0xffffff, 0, 12, 1.35);
  world.add(light, floorFill);
  const chargeGeometry = new T.BufferGeometry();
  chargeGeometry.setAttribute('position', new T.BufferAttribute(new Float32Array(96 * 3), 3).setUsage(T.DynamicDrawUsage));
  const ribbons = new T.LineSegments(chargeGeometry, new T.LineBasicMaterial({
    color: 0xffffff, transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false
  }));
  ribbons.frustumCulled = false;
  world.add(ribbons);
  const radialX = new T.Vector3();
  const radialY = new T.Vector3();
  const arcPoint = new T.Vector3();
  const weatherGeometry = new T.BufferGeometry();
  const weatherPath = new T.BufferAttribute(new Float32Array(256 * 3), 3).setUsage(T.DynamicDrawUsage);
  const weatherColor = new T.BufferAttribute(new Float32Array(256 * 3), 3).setUsage(T.DynamicDrawUsage);
  weatherGeometry.setAttribute('position', weatherPath);
  weatherGeometry.setAttribute('color', weatherColor);
  const weather = new T.LineSegments(weatherGeometry, new T.LineBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false
  }));
  weather.frustumCulled = false;
  world.add(weather);
  const electricGlow = makeElectricGlow(world);
  const arcStart = new T.Vector3();
  const arcEnd = new T.Vector3();
  let thunderNetwork = [];
  const debris = new T.InstancedMesh(new T.OctahedronGeometry(1), new T.MeshStandardMaterial({
    color: 0x86965d, roughness: 0.93, flatShading: true, side: T.DoubleSide
  }), 34);
  debris.instanceMatrix.setUsage(T.DynamicDrawUsage);
  debris.frustumCulled = false;
  world.add(debris);
  const lastPoint = new T.Vector3();
  const forkPoint = new T.Vector3();
  const wakeGeometry = new T.PlaneGeometry(1, 1, 1, 23);
  const wakeVertices = wakeGeometry.attributes.position;
  const wakeAxis = new T.BufferAttribute(new Float32Array(wakeVertices.count * 3), 3).setUsage(T.DynamicDrawUsage);
  const wakeWidths = new T.BufferAttribute(new Float32Array(wakeVertices.count), 1).setUsage(T.DynamicDrawUsage);
  wakeGeometry.setAttribute('pathAxis', wakeAxis);
  wakeGeometry.setAttribute('pathWidth', wakeWidths);
  wakeVertices.setUsage(T.DynamicDrawUsage);
  const wake = new T.Mesh(wakeGeometry, new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, toneMapped: false,
    uniforms: { tint: { value: new T.Color() }, opacity: { value: 1 } },
    vertexShader: `
      attribute vec3 pathAxis;
      attribute float pathWidth;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 p = modelViewMatrix * vec4(position,1.0);
        vec3 side = cross(mat3(modelViewMatrix) * pathAxis,-p.xyz);
        p.xyz += side / max(length(side),0.00001) * pathWidth * (2.0 * uv.x - 1.0);
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform vec3 tint;
      uniform float opacity;
      void main() {
        float edge = abs(vUv.x - 0.5) * 2.0;
        float alpha = (1.0 - smoothstep(0.03, 1.0, edge)) * pow(vUv.y, 1.35);
        gl_FragColor = vec4(mix(tint, vec3(1.0), pow(1.0 - edge, 5.0) * 0.61), alpha * opacity);
        #include <colorspace_fragment>
      }
    `
  }));
  wake.frustumCulled = false;
  world.add(wake);
  const point = new T.Vector3();
  const tangent = new T.Vector3();
  const surfaceNormal = new T.Vector3();
  const bounce = new T.Vector3();
  const impactAge = { value: 0 };
  const ringStrength = { value: 0 };
  const ringColor = { value: new T.Color() };
  const surfaceWave = new T.Mesh(new T.PlaneGeometry(14, 14), new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, toneMapped: false,
    uniforms: { age: impactAge, strength: ringStrength, tint: ringColor, style: { value: 0 } },
    vertexShader,
    fragmentShader: `
      varying vec2 vUv;
      uniform float age, strength, style;
      uniform vec3 tint;
      ${noiseShader}
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float radius = length(p);
        float fluid = 1.0 - step(0.25, abs(style - 1.0));
        float crystal = 1.0 - step(0.25, abs(style - 2.0));
        float electric = 1.0 - step(0.25, abs(style - 3.0));
        float expand = 0.052 + (1.0 - exp(-age * 3.9)) * 0.84;
        float turbulence = noise(p * 10.0 + age * 2.0) * 0.062 * (1.0 - fluid * 0.68);
        float ring = exp(-abs(radius + turbulence - expand) * 97.0);
        float wake = exp(-abs(radius - expand * 0.62) * 63.0) * 0.52;
        float flash = exp(-radius * 27.0) * exp(-age * 12.0);
        float angle = atan(p.y, p.x);
        float rays = pow(0.5 + 0.5 * cos(angle * 6.0), 24.0);
        float rib = pow(0.5 + 0.5 * cos(angle * 6.0 + radius * 51.0), 20.0);
        float frozen = crystal * max(rays, rib * 0.53) * (1.0 - smoothstep(expand * 0.60, expand * 0.95, radius));
        float split = electric * pow(0.5 + 0.5 * cos(angle * 9.0 + noise(p * 16.0) * 5.1 - radius * 7.4), 18.0)
          * (1.0 - smoothstep(expand * 0.60, expand, radius));
        float alpha = (ring + wake * (0.35 + fluid * 0.65) + flash + frozen * 0.66 + split * 0.81) * strength;
        gl_FragColor = vec4(mix(tint, vec3(1.0), min(1.0, ring * 0.63 + flash + frozen * 0.28 + split * 0.48)), alpha);
        #include <colorspace_fragment>
      }
    `
  }));
  world.add(surfaceWave);
  const chips = new T.InstancedMesh(new T.DodecahedronGeometry(1, 0), new T.MeshStandardMaterial({
    color: 0x906443, roughness: 0.84, transparent: true
  }), 28);
  const shards = new T.InstancedMesh(new T.ConeGeometry(1, 2, 5), new T.MeshPhysicalMaterial({
    color: 0xbdeaff, metalness: 0.17, roughness: 0.19, transparent: true, opacity: 0.76,
    emissive: 0x234b68, emissiveIntensity: 0.41
  }), 54);
  chips.instanceMatrix.setUsage(T.DynamicDrawUsage);
  shards.instanceMatrix.setUsage(T.DynamicDrawUsage);
  chips.frustumCulled = shards.frustumCulled = false;
  world.add(chips, shards);
  const up = new T.Vector3(0, 1, 0);
  const surfaceTangent = new T.Vector3();
  const surfaceBitangent = new T.Vector3();
  const ejection = new T.Vector3();
  const motes = new T.InstancedMesh(new T.OctahedronGeometry(1), new T.MeshStandardMaterial({
    color: 0xc7eeff, emissive: 0x5aa6ff, emissiveIntensity: 0.45, metalness: 0.27, roughness: 0.29,
    transparent: true
  }), 44);
  motes.instanceMatrix.setUsage(T.DynamicDrawUsage);
  motes.frustumCulled = false;
  world.add(motes);
  const particle = new T.Object3D();
  const scorch = new T.Group();
  world.add(scorch);
  const decalMaterial = scarMaterial();
  const embers = new T.InstancedMesh(new T.OctahedronGeometry(1), new T.MeshBasicMaterial({ color: 0xffd17b, toneMapped: false }), 70);
  embers.instanceMatrix.setUsage(T.DynamicDrawUsage);
  embers.frustumCulled = false;
  world.add(embers);
  for (let i = 0; i < 70; i++) embers.setColorAt(i, new T.Color(i % 4 ? 0xff7b2e : 0xffedbd));
  const sparkPoint = new T.Vector3();
  function emberAt(index, position, size, elongation, angle) {
    particle.position.copy(position);
    particle.rotation.set(angle * 0.71, angle, angle * 1.41);
    particle.scale.set(size, size * elongation, size * 0.66);
    particle.updateMatrix();
    embers.setMatrixAt(index, particle.matrix);
  }
  const frost = new T.Mesh(new T.PlaneGeometry(wall.width, wall.height), frostMaterial());
  frost.position.copy(wall.front);
  frost.position.z += 0.024;
  world.add(frost);
  frost.visible = false;
  const distort = { point: new T.Vector3(), age: 0, amplitude: 0, ice: 0, violet: 0, heat: 0 };
  const hit = new T.Vector3();
  let type = 'fire';
  let contact = 'wall';
  let frostStart = null;

  function resetFrame() {
    iceCrystals.hideCharge();
    waterFx.hide();
    stormVortex.hide();
    for (const cloud of clouds) cloud.visible = false;
    light.intensity = floorFill.intensity = 0;
    ribbons.visible = false;
    wake.visible = surfaceWave.visible = chips.visible = shards.visible = weather.visible = debris.visible = embers.visible = false;
    electricGlow.clear();
    motes.visible = false;
    distort.amplitude = 0;
    distort.violet = 0;
    distort.heat = 0;
  }

  function cloudAt(index, position, size, frame, opacity, color) {
    const cloud = clouds[index];
    cloud.visible = true;
    cloud.position.copy(position);
    cloud.scale.set(size, size, 1);
    cloud.material.uniforms.frame.value = Math.max(0, Math.min(7, Math.floor(frame)));
    cloud.material.uniforms.opacity.value = Math.max(0, opacity);
    cloud.material.uniforms.color.value.set(color);
  }

  function buildLightning(t, origin, heading, strength, release) {
    let cursor = 0;
    const phase = Math.floor(t * (release ? 103 : 27));
    const live = T.MathUtils.smoothstep(t, 0.09, 0.69);
    for (let branch = 0; branch < 10; branch++) {
      const pulse = 0.45 + 0.55 * Math.abs(Math.sin(branch * 1.97 + phase * 1.72));
      if (!release && pulse < 0.83 - live * 0.43) continue;
      const angle = branch * 2.399 + phase * 0.47;
      const reach = ((branch < 3 ? 0.32 : 0.61) + branch % 5 * 0.16) * (release ? 1.28 : 0.90 + live * 0.34);
      const along = (branch % 3 - 1.5) * 0.65;
      lastPoint.copy(origin).addScaledVector(heading, branch < 3 ? -0.47 + branch * 0.19 : 0);
      for (let step = 1; step <= 7; step++) {
        const fraction = step / 7;
        const jump = Math.sin(step * 6.1 + phase * 3.77 + branch * 27.7) * 0.17 * Math.sin(fraction * Math.PI);
        arcPoint.copy(origin).addScaledVector(radialX, Math.cos(angle) * (reach * fraction + jump))
          .addScaledVector(radialY, Math.sin(angle) * reach * fraction - jump * 0.61)
          .addScaledVector(heading, along * fraction + (branch < 3 ? -0.47 + branch * 0.19 : 0));
        weatherPath.setXYZ(cursor, lastPoint.x, lastPoint.y, lastPoint.z);
        weatherPath.setXYZ(cursor + 1, arcPoint.x, arcPoint.y, arcPoint.z);
        const bright = (1.0 - fraction * 0.57) * pulse;
        weatherColor.setXYZ(cursor, bright * 0.75, bright * 0.49, bright);
        weatherColor.setXYZ(cursor + 1, bright * 0.71, bright * 0.44, bright);
        cursor += 2;
        lastPoint.copy(arcPoint);
        if (step === 4) forkPoint.copy(arcPoint);
      }
      for (let step = 0; step < 3; step++) {
        const flicker = angle + 1.0 + Math.sin(step * 5.13 + phase) * 0.48;
        arcPoint.copy(forkPoint).addScaledVector(radialX, Math.cos(flicker) * 0.12)
          .addScaledVector(radialY, Math.sin(flicker) * 0.14).addScaledVector(heading, 0.07);
        weatherPath.setXYZ(cursor, forkPoint.x, forkPoint.y, forkPoint.z);
        weatherPath.setXYZ(cursor + 1, arcPoint.x, arcPoint.y, arcPoint.z);
        weatherColor.setXYZ(cursor, 0.61, 0.31, 0.96);
        weatherColor.setXYZ(cursor + 1, 0.49 - step * 0.14, 0.28 - step * 0.065, 0.85 - step * 0.16);
        cursor += 2;
        forkPoint.copy(arcPoint);
      }
    }
    for (let i = 0; i < cursor; i += 2) {
      arcStart.fromBufferAttribute(weatherPath, i);
      arcEnd.fromBufferAttribute(weatherPath, i + 1);
      const bright = weatherColor.getZ(i);
      const channel = 0.54 + 0.46 * Math.sin(phase * 2.13 - i * 0.30) ** 2;
      electricGlow.segment(arcStart, arcEnd, (0.025 + bright * 0.039) * (release ? 1.46 : 1), strength * bright * channel * (0.63 + live * 0.66));
    }
    electricGlow.show();
  }

  function buildGust(t, origin, heading, strength, release) {
    const sweep = release ? t * 4.8 : 0;
    const gather = release ? 1 : T.MathUtils.smoothstep(t, 0.02, 0.83);
    const taper = release ? 1 + t * 1.8 : 1 - gather * 0.48;
    let cursor = 0;
    for (let streak = 0; streak < 22; streak++) {
      const angle = streak * 2.399 + t * (6.5 + streak % 7 * 0.29);
      const distance = 1.25 + streak % 6 * 0.54;
      const radius = distance * taper;
      const depth = 0.42 + streak % 7 * 0.84 + sweep;
      for (let step = 0; step <= 5; step++) {
        const fraction = step / 5;
        const sweepAngle = angle + fraction * (0.38 + gather * 0.73);
        const sweepRadius = radius * (1 - fraction * 0.21);
        arcPoint.copy(origin).addScaledVector(radialX, Math.cos(sweepAngle) * sweepRadius)
          .addScaledVector(radialY, Math.sin(sweepAngle) * sweepRadius * 0.73)
          .addScaledVector(heading, depth + fraction * 0.73);
        if (step) {
          const low = 0.31 + 0.56 * Math.sin((step - 1) / 5 * Math.PI);
          const high = 0.31 + 0.56 * Math.sin(fraction * Math.PI);
          weatherPath.setXYZ(cursor, lastPoint.x, lastPoint.y, lastPoint.z);
          weatherPath.setXYZ(cursor + 1, arcPoint.x, arcPoint.y, arcPoint.z);
          weatherColor.setXYZ(cursor, low * 0.60, low * 0.78, low);
          weatherColor.setXYZ(cursor + 1, high * 0.60, high * 0.78, high);
          cursor += 2;
        }
        lastPoint.copy(arcPoint);
      }
    }
    weatherGeometry.setDrawRange(0, cursor);
    weather.material.opacity = strength * (0.50 + gather * 0.34);
    debris.visible = strength > 0.16 && gather > 0.14;
    if (debris.visible) {
      for (let i = 0; i < debris.count; i++) {
        const seed = i * 2.399;
        const angle = seed + t * (4.4 + i % 9 * 0.56);
        const radius = (0.76 + i % 12 * 0.28) * taper;
        particle.position.copy(origin).addScaledVector(radialX, Math.cos(angle) * radius)
          .addScaledVector(radialY, Math.sin(angle) * radius * 0.83)
          .addScaledVector(heading, i % 11 * 0.52 + 0.46 + sweep);
        const size = (0.018 + i % 7 * 0.007) * strength;
        particle.rotation.set(seed - t * 12, angle, seed + t * 7);
        particle.scale.set(size * 1.8, size * 0.67, size * 0.26);
        particle.updateMatrix();
        debris.setMatrixAt(i, particle.matrix);
      }
      debris.instanceMatrix.needsUpdate = true;
    }
  }

  function launchWeather(element, t, origin, heading, amplification, release = false) {
    if (element === 'water' && release && t < 0.21) {
      const splash = 1 - t / 0.21;
      distort.point.copy(origin).addScaledVector(heading, t * 7);
      distort.age = t;
      distort.ice = 0.81;
      distort.amplitude = splash * 0.24 * amplification;
      return;
    }
    if (element === 'fire' && release && t < 0.23) {
      const kick = 1 - t / 0.23;
      distort.point.copy(origin).addScaledVector(heading, t * 7.2);
      distort.age = t;
      distort.ice = 0;
      distort.amplitude = kick * 0.38 * amplification;
      distort.heat = kick * 0.50 * amplification;
      return;
    }
    if (element !== 'thunder' && element !== 'storm') return;
    const storm = element === 'storm';
    const strength = release ? Math.max(0, 1 - t / (storm ? 0.38 : 0.18)) : T.MathUtils.smoothstep(t, 0.03, 0.59);
    if (strength < 0.025) return;
    radialX.set(-heading.z, 0, heading.x).normalize();
    radialY.crossVectors(radialX, heading).normalize();
    if (storm) {
      buildGust(t, origin, heading, strength, release);
      weather.visible = true;
      weatherPath.needsUpdate = weatherColor.needsUpdate = true;
      distort.point.copy(origin).addScaledVector(heading, 1.7);
      distort.age = release ? t + 0.03 : 0.025 + (1 - t) * 0.23;
      distort.ice = 0;
      distort.amplitude = strength * (release ? 0.67 : 0.17) * amplification;
    } else {
      buildLightning(release ? 0.92 + t : t, origin, heading, strength, release);
      if (!release) {
        const pulse = 0.68 + Math.abs(Math.sin(t * 59)) ** 4 * 0.32;
        light.intensity = (5 + 21 * pulse) * strength * amplification;
        for (let i = 0; i < 16; i++) {
          const progress = Math.min(1, t / (0.66 + i % 5 * 0.082));
          const angle = i * 2.399 + progress * 3.1;
          const radius = (1 - progress) ** 1.2 * (0.34 + i % 7 * 0.135) + 0.03;
          arcStart.copy(origin).addScaledVector(radialX, Math.cos(angle) * radius)
            .addScaledVector(radialY, Math.sin(angle) * radius)
            .addScaledVector(heading, Math.sin(i * 9.5) * radius);
          cloudAt(12 + i, arcStart, 0.033 + progress * 0.048, i % 5, strength * pulse * 0.77, i % 3 === 0 ? 0xf6b8ff : 0xae40ff);
        }
        cloudAt(29, origin, 0.09 + strength * 0.22, 1, strength * pulse * 0.96, 0xffc2ff);
      }
      distort.point.copy(origin).addScaledVector(heading, 0.65);
      distort.age = release ? t + 0.04 : 0.014;
      distort.ice = 0;
      distort.amplitude = strength * (release ? 0.45 : 0.06) * amplification;
      distort.violet = strength * (release ? 0.68 : 0.45) * amplification;
    }
  }

  function charge(element, t, origin, heading, amplification = 1) {
    const palette = palettes[element];
    light.color.set(palette.light);
    light.position.copy(origin).addScaledVector(heading, -0.16);
    light.intensity = 1.7 + 9 * t * t;
    radialX.set(-heading.z, 0, heading.x).normalize();
    radialY.crossVectors(heading, radialX).normalize();
    const count = element === 'thunder' ? 11 : element === 'water' ? 7 : 23;
    for (let i = 0; i < count; i++) {
      const time = Math.max(0, (t - (i % 5) * 0.022) / (1 - (i % 5) * 0.022));
      const angle = i * 2.399 + time * 6.3;
      const radius = (1 - time) ** 1.38 * (0.30 + i % 6 * 0.11) + 0.045;
      const position = origin.clone().addScaledVector(radialX, Math.cos(angle) * radius)
        .addScaledVector(radialY, Math.sin(angle) * radius)
        .addScaledVector(heading, Math.sin(i * 17) * radius * 0.58);
      const opacity = T.MathUtils.smoothstep(time, 0, 0.28) * (0.25 + time * 0.65);
      const color = element === 'thunder' ? palette.smoke : i % 4 === 0 ? palette.core : palette.edge;
      cloudAt(i, position, 0.078 + (1 - time) * 0.13, time * (element === 'fire' ? 8 : 3), opacity, color);
    }
    if (element === 'fire') {
      const swell = Math.sin(t * Math.PI);
      for (let i = 0; i < 7; i++) {
        const angle = i * 0.32 + t * 3.5;
        const radius = (0.41 - t * 0.34) * (1 - i * 0.035);
        const position = origin.clone().addScaledVector(radialX, Math.cos(angle) * radius)
          .addScaledVector(radialY, Math.sin(angle) * radius)
          .addScaledVector(heading, (i - 3) * 0.019);
        cloudAt(23 + i, position, 0.16 + swell * 0.25, 2 + i * 0.45 + t * 2, swell * (0.78 - i * 0.046), i % 3 ? 0xff671c : 0xffb230);
        clouds[23 + i].rotateZ(angle - Math.PI * 0.5);
      }
      const gathered = T.MathUtils.smoothstep(t, 0.06, 0.88);
      embers.visible = true;
      embers.count = 34;
      for (let i = 0; i < embers.count; i++) {
        const phase = i * 2.399 + t * (4.2 + i % 7 * 0.63);
        const distance = (0.13 + i % 12 * 0.060) * (1 - gathered * 0.84);
        sparkPoint.copy(origin).addScaledVector(radialX, Math.cos(phase) * distance)
          .addScaledVector(radialY, Math.sin(phase) * distance)
          .addScaledVector(heading, (i % 8 - 4) * (0.05 + (1 - t) * 0.09));
        const size = (0.005 + i % 5 * 0.0016) * T.MathUtils.smoothstep(t, 0.07, 0.48) * (0.72 + gathered * 0.45);
        emberAt(i, sparkPoint, size, 2.2, phase);
      }
      embers.instanceMatrix.needsUpdate = true;
      light.intensity = (2 + 16 * gathered + Math.sin(t * 63) ** 2 * 7 * gathered) * amplification;
      distort.point.copy(origin);
      distort.age = 0.02;
      distort.ice = 0;
      distort.amplitude = gathered * 0.18 * amplification;
      distort.heat = gathered * 0.49 * amplification;
    }
    if (element === 'ice') {
      iceCrystals.gather(origin, heading, radialX, radialY, t);
      const buildup = T.MathUtils.smoothstep(t, 0.18, 0.90);
      for (let i = 0; i < 7; i++) {
        const angle = i * 2.399 + t * 4.9;
        const radius = 0.09 + (1 - t) * (0.19 + i % 3 * 0.060);
        arcPoint.copy(origin).addScaledVector(radialX, Math.cos(angle) * radius)
          .addScaledVector(radialY, Math.sin(angle) * radius * 0.72)
          .addScaledVector(heading, 0.12 - t * 0.18);
        cloudAt(23 + i, arcPoint, 0.18 + (1 - t) * 0.17, 2 + t * 5, buildup * (0.38 + i % 4 * 0.09), i % 2 ? 0x94d5ff : 0xe8faff);
      }
      light.position.copy(origin).addScaledVector(heading, 0.08);
      light.intensity = 3.4 + buildup * 10.4 * amplification;
      distort.point.copy(origin);
      distort.ice = 1;
      distort.age = 0.018;
      distort.amplitude = buildup * 0.20 * amplification;
    }
    if (element === 'water') {
      const gathered = T.MathUtils.smoothstep(t, 0.15, 0.86);
      waterFx.charge(origin, heading, radialX, radialY, t);
      light.intensity = 1.5 + gathered * 6.3 * amplification;
      distort.point.copy(origin);
      distort.ice = 0.83;
      distort.age = 0.016;
      distort.amplitude = gathered * 0.16 * amplification;
    }
    const attributes = chargeGeometry.attributes.position;
    const curl = 1 - T.MathUtils.smoothstep(t, 0.17, 1);
    ribbons.visible = t > 0.10 && element !== 'thunder' && element !== 'ice' && element !== 'water';
    ribbons.material.color.set(palette.core);
    ribbons.material.opacity = T.MathUtils.smoothstep(t, 0.10, 0.32) * (0.43 + 0.4 * t);
    for (let i = 0; i < attributes.count; i++) {
      const arc = Math.floor(i / 24);
      const step = (Math.floor(i % 24 / 2) + i % 2) / 12;
      const angle = arc * Math.PI / 2 + t * 5.8 + step * (0.43 + curl * 1.12);
      const radius = (0.37 + arc * 0.072 - step * 0.19) * curl + 0.043;
      arcPoint.copy(origin).addScaledVector(radialX, Math.cos(angle) * radius)
        .addScaledVector(radialY, Math.sin(angle) * radius)
        .addScaledVector(heading, (step - 0.48) * curl * 0.32);
      attributes.setXYZ(i, arcPoint.x, arcPoint.y, arcPoint.z);
    }
    attributes.needsUpdate = true;
    launchWeather(element, t, origin, heading, amplification);
  }

  function trail(element, flight, t, duration, surface) {
    const palette = palettes[element];
    light.color.set(palette.light);
    const [hx, hy, hz] = flight.at(t);
    light.position.set(hx, hy, -hz);
    const fade = surface === 'air' ? 1 - T.MathUtils.smoothstep(t, duration - 0.19, duration) : 1;
    if (element === 'water') waterFx.trail(flight, t, fade);
    light.intensity = (element === 'fire' ? 18 : 8) * fade;
    wake.visible = t > 0.04;
    wake.material.uniforms.tint.value.set(palette.edge);
    wake.material.uniforms.opacity.value = (element === 'storm' ? 0.85 : element === 'water' ? 0.34 : 0.74) * fade;
    for (let i = 0; i < 24; i++) {
      const fraction = i / 23;
      const time = Math.max(0, t - 0.11 * fraction);
      const [x, y, z] = flight.at(time);
      const [nx, ny, nz] = flight.at(time + 0.006);
      point.set(x, y, -z);
      tangent.set(nx - x, ny - y, z - nz).normalize();
      const width = (0.035 + fraction * 0.068) * (0.54 + T.MathUtils.smoothstep(t, 0.02, 0.35) * 0.76);
      const drift = Math.sin(time * 53 + fraction * 5) * fraction * (element === 'storm' ? 0.18 : 0.064);
      point.x += drift;
      point.y -= fraction * fraction * 0.12;
      for (let j = 0; j < 2; j++) {
        const vertex = i * 2 + j;
        wakeVertices.setXYZ(vertex, point.x, point.y, point.z);
        wakeAxis.setXYZ(vertex, tangent.x, tangent.y, tangent.z);
        wakeWidths.setX(vertex, width);
      }
    }
    wakeVertices.needsUpdate = true;
    wakeAxis.needsUpdate = wakeWidths.needsUpdate = true;
    for (let i = 0; i < 10; i++) {
      const sample = t - i * 0.009;
      if (sample < 0) break;
      const [x, y, z] = flight.at(sample);
      const swirl = 0.042 + i * 0.011;
      const angle = t * 13 + i * 0.84;
      const position = new T.Vector3(x + Math.cos(angle) * swirl, y + Math.sin(angle) * swirl, -z);
      const growth = T.MathUtils.smoothstep(sample, 0, 0.22);
      const opacity = (1 - i / 11) * (element === 'fire' ? 0.74 : element === 'water' ? 0.24 : 0.53) * fade;
      cloudAt(i, position, 0.045 + growth * 0.11 + i * 0.027 * growth, element === 'fire' ? i * 0.63 : i * 0.24, opacity, i < 3 ? palette.core : palette.edge);
    }
    if (element === 'thunder' && t > 0.10) {
      const phase = Math.floor(t * 32) * 0.81;
      for (let arc = 0; arc < 4; arc++) {
        const sample = Math.max(0, t - arc * 0.021);
        const [x, y, z] = flight.at(sample);
        const angle = arc * 2.399 + phase * 2.1;
        arcStart.set(x, y, -z);
        for (let step = 1; step <= 5; step++) {
          const radial = step * 0.086 + (Math.sin(step * 7.7 + phase) * 0.06);
          arcEnd.set(x + Math.cos(angle) * radial, y + Math.sin(angle + phase + step * 0.56) * radial, -z + step * 0.15);
          electricGlow.segment(arcStart, arcEnd, (0.093 - step * 0.009) * (1 + t * 0.49), (0.64 - step * 0.067) * fade);
          arcStart.copy(arcEnd);
        }
      }
      electricGlow.show();
    }
    if (element === 'ice') {
      motes.visible = t > 0.035;
      motes.material.color.set(0xb9eaff);
      motes.material.emissive.set(0x458ac9);
      motes.material.opacity = 0.88 * fade;
      for (let i = 0; i < motes.count; i++) {
        const drift = (i + 1) / motes.count * 0.30;
        const [x, y, z] = flight.at(Math.max(0, t - drift));
        const angle = i * 2.399 + t * 7.2;
        const radius = 0.025 + drift * (0.52 + i % 9 * 0.08);
        particle.position.set(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius - drift * drift * 1.64, -z + drift * 0.38);
        particle.rotation.set(angle * 0.67, angle, t * 8.4 - i);
        const size = t > drift ? (0.016 + i % 6 * 0.008) * (1 - drift * 1.92) * fade : 0;
        particle.scale.set(size, size * 1.71, size * 0.71);
        particle.updateMatrix();
        motes.setMatrixAt(i, particle.matrix);
      }
      motes.instanceMatrix.needsUpdate = true;
    }
    if (element === 'fire') {
      embers.visible = true;
      embers.count = 54;
      for (let i = 0; i < embers.count; i++) {
        const age = (i + 1) / embers.count * 0.33;
        const sample = Math.max(0, t - age);
        const [x, y, z] = flight.at(sample);
        const phase = i * 2.399 + t * (5 + i % 5);
        const spread = age * (0.25 + i % 9 * 0.14);
        sparkPoint.set(x + Math.cos(phase) * spread, y + (0.61 + Math.sin(phase)) * spread, -z + age * 1.19);
        const size = t > age ? (0.010 + i % 7 * 0.0040) * (1 - age * 2.1) * fade : 0;
        emberAt(i, sparkPoint, size, 1.1 + i % 5 * 0.37, phase);
      }
      embers.instanceMatrix.needsUpdate = true;
    }
  }

  function impact(element, position, surface, direction, now, shotIndex, groundHeight) {
    type = element;
    contact = surface;
    hit.copy(position);
    if (element === 'thunder') thunderNetwork = strikePaths(hit, surface === 'ground' ? hit.y : 0.03, direction, shotIndex);
    if (element === 'storm') stormVortex.start(hit, groundHeight, direction, shotIndex);
    const reachedWall = surface !== 'ground';
    surfaceNormal.set(0, reachedWall ? 0 : 1, reachedWall ? 1 : 0);
    surfaceTangent.set(1, 0, 0);
    surfaceBitangent.crossVectors(surfaceNormal, surfaceTangent);
    bounce.copy(direction).reflect(surfaceNormal);
    surfaceWave.position.copy(hit).addScaledVector(surfaceNormal, 0.062);
    surfaceWave.rotation.set(reachedWall ? 0 : -Math.PI / 2, 0, 0);
    if (element === 'water') waterFx.leaveWet(hit, surface, now);
    if (element === 'fire') {
      const decal = new T.Mesh(new T.PlaneGeometry(reachedWall ? 3.6 : 5.0, reachedWall ? 3.6 : 5.0), decalMaterial.clone());
      decal.material.uniforms.heat.value = 1;
      decal.userData.burnedAt = now;
      decal.position.copy(position);
      if (reachedWall) {
        decal.position.z = wall.front.z + 0.018 + scorch.children.length * 0.0005;
      } else {
        decal.position.y = hit.y + 0.048 + scorch.children.length * 0.001;
        decal.rotation.x = -Math.PI / 2;
      }
      scorch.add(decal);
    }
    if (element === 'ice' && reachedWall) {
      if (frostStart === null) {
        frostStart = now;
        frost.material.uniforms.spread.value = 0;
        frost.material.uniforms.center.value.set(
          T.MathUtils.clamp(0.5 + (hit.x - wall.front.x) / wall.width, 0, 1),
          T.MathUtils.clamp(0.5 + (hit.y - wall.front.y) / wall.height, 0, 1)
        );
      }
      frost.visible = true;
      iceCrystals.spread(hit.x, hit.y, now);
      iceCrystals.update(now);
    }
  }

  function thunderStrike(age, amplification) {
    if (age >= 1) return;
    const primary = Math.exp(-Math.max(0, age - 0.118) * 10);
    const returnStroke = Math.exp(-(((age - 0.263) / 0.071) ** 2));
    const echo = Math.exp(-(((age - 0.44) / 0.098) ** 2));
    const aftershock = Math.exp(-(((age - 0.67) / 0.104) ** 2));
    const settle = 1 - T.MathUtils.smoothstep(age, 0.77, 1);
    const flicker = Math.min(1, primary + returnStroke * 0.81 + echo * 0.42 + aftershock * 0.39) * settle;
    for (const { points, width, start } of thunderNetwork) {
      const ageOnBranch = age - start;
      if (ageOnBranch < 0) continue;
      const progress = Math.min(1, ageOnBranch / (width > 0.5 ? 0.09 : 0.12)) * (points.length - 1);
      const widthPulse = 0.72 + 0.28 * flicker;
      for (let i = 1; i <= Math.ceil(progress); i++) {
        const thin = width > 0.5 ? 1 : 1 - i / points.length * 0.48;
        arcEnd.copy(points[i - 1]).lerp(points[i], Math.min(1, progress + 1 - i));
        const travel = ((1 - i / points.length) * 0.40 + start);
        const rebound = Math.exp(-(((age - 0.25 - travel * 0.48) / 0.062) ** 2)) * settle;
        electricGlow.segment(points[i - 1], arcEnd, width * widthPulse * thin,
          (flicker * (0.48 + width * 0.77) + rebound * 0.36) * amplification);
      }
    }
    electricGlow.show();
    const glow = flicker * T.MathUtils.smoothstep(age, 0.025, 0.105);
    light.intensity = Math.max(light.intensity, 375 * glow * amplification);
    floorFill.intensity = Math.max(floorFill.intensity, glow * 141 * amplification);
    distort.violet = (glow * 0.79 + 0.24 * Math.exp(-age * 3.1)) * amplification;
  }

  function burst(t, amplification = 1) {
    const palette = palettes[type];
    const fire = type === 'fire';
    const ice = type === 'ice';
    const water = type === 'water';
    const storm = type === 'storm';
    const electric = type === 'thunder';
    const opening = electric ? 0.14 : ice ? 0.18 : 0.10;
    const release = Math.max(0, t - opening);
    const decay = Math.exp(-release * 4.6);
    const flash = Math.min(1, release * 32) * decay;
    const snap = Math.exp(-t * 24);
    const flashPower = Math.max(flash, snap * 0.78);
    light.color.set(palette.light);
    light.position.copy(hit);
    light.position.y = Math.max(0.45, hit.y + 0.5);
    light.position.z += 0.6;
    light.intensity = (fire ? 290 : water ? 93 : 160) * flashPower * amplification;
    floorFill.color.set(palette.light);
    floorFill.position.set(hit.x, 1.6, hit.z + 1.2);
    floorFill.intensity = (fire ? 112 : 54) * flashPower;
    distort.point.copy(hit);
    distort.age = release;
    distort.ice = ice || type === 'water' ? 1 : 0;
    distort.amplitude = flashPower * (fire ? 1.0 : 0.68) * amplification;
    if (storm) {
      stormVortex.draw(t, amplification);
      distort.point.y += 1.05;
      distort.amplitude = t < 1 ? (1 - t) * 0.52 * amplification : 0;
    }
    if (fire) {
      const collapse = Math.exp(-t * 3.1);
      const roll = Math.exp(-Math.max(0, t - 0.11) * 4.6);
      distort.heat = (flashPower * 0.46 + collapse * 0.32) * amplification;
      light.intensity = Math.max(light.intensity, (111 * collapse + 185 * roll * (0.61 + Math.sin(t * 38) ** 2 * 0.39)) * amplification);
      embers.visible = t < 1.32;
      embers.count = 70;
      for (let i = 0; i < embers.count; i++) {
        const phase = i * 2.399;
        const speed = 0.75 + i % 12 * 0.53;
        const spread = (1 - Math.exp(-t * 3.2)) * speed;
        const flightY = Math.sin(phase) * spread * 0.70 + t * (1.9 + i % 6 * 0.38) - t * t * 2.8;
        sparkPoint.copy(hit).addScaledVector(surfaceNormal, 0.13 + t * (0.4 + i % 8 * 0.28));
        sparkPoint.x += Math.cos(phase) * spread;
        sparkPoint.y = Math.max(contact === 'ground' ? hit.y + 0.08 : 0.07, sparkPoint.y + flightY);
        sparkPoint.z += Math.sin(i * 11.22) * spread * 0.67;
        const extinction = 1 - T.MathUtils.smoothstep(t, 0.25 + i % 8 * 0.044, 0.64 + i % 9 * 0.07);
        const size = (0.018 + i % 7 * 0.009) * extinction;
        emberAt(i, sparkPoint, size, 1.37 + roll * 2.1, phase + t * 6);
      }
      embers.instanceMatrix.needsUpdate = true;
    }
    surfaceWave.visible = t < (ice || electric ? 1 : 0.87);
    impactAge.value = t;
    const extinction = 1 - T.MathUtils.smoothstep(t, 0.68, 1);
    ringStrength.value = (0.66 + flash * 0.34) * Math.exp(-t * (water || ice || electric ? 2.9 : 4.9)) * amplification * extinction;
    ringColor.value.set(palette.edge);
    surfaceWave.material.uniforms.style.value = water ? 1 : ice ? 2 : electric ? 3 : 0;
    if (water) waterFx.splash(hit, surfaceNormal, surfaceTangent, surfaceBitangent, bounce, t, contact === 'ground');

    chips.visible = !water && !storm && (contact === 'wall' || contact === 'ground') && t < 0.87;
    if (chips.visible) {
      chips.material.color.set(contact === 'wall' ? 0x838a80 : 0x8a7258);
      chips.material.opacity = 0.99 * (1 - T.MathUtils.smoothstep(t, 0.39, 0.92));
      for (let i = 0; i < chips.count; i++) {
        const angle = i * 2.399;
        const forward = 0.85 + i % 9 * 0.32;
        const spread = 2.6 * (0.28 + i % 7 / 7);
        ejection.copy(surfaceNormal).multiplyScalar(forward)
          .addScaledVector(surfaceTangent, Math.cos(angle) * spread)
          .addScaledVector(surfaceBitangent, Math.sin(angle) * spread)
          .addScaledVector(bounce, 0.54 + i % 5 * 0.25);
        particle.position.copy(hit).addScaledVector(ejection, t);
        particle.position.y = Math.max(contact === 'ground' ? hit.y + 0.025 : 0.025, particle.position.y - t * t * 5.4);
        const size = 0.026 + i % 8 * 0.013;
        particle.scale.set(size, size * 0.68, size * 0.86);
        particle.rotation.set(angle + t * 12, angle * 1.2 + t * 7, t * 13);
        particle.updateMatrix();
        chips.setMatrixAt(i, particle.matrix);
      }
      chips.instanceMatrix.needsUpdate = true;
    }

    shards.visible = ice && t < 1;
    if (shards.visible) {
      shards.material.opacity = 0.90 * extinction;
      for (let i = 0; i < shards.count; i++) {
        const row = Math.floor(i / 6);
        const angle = i % 6 * Math.PI / 3 + (row % 3 === 0 ? 0 : row % 3 === 1 ? 0.21 : -0.21);
        const radial = row * (row % 3 === 0 ? 0.44 : 0.38);
        const delay = 0.025 + row * 0.051;
        const grow = T.MathUtils.smoothstep(t, delay, delay + 0.19);
        const fan = 0.36 + row * 0.075;
        ejection.copy(surfaceNormal).multiplyScalar(0.92)
          .addScaledVector(surfaceTangent, Math.cos(angle) * fan)
          .addScaledVector(surfaceBitangent, Math.sin(angle) * fan).normalize();
        const length = (row === 0 ? 0.99 + i % 3 * 0.15 : 0.41 + i % 5 * 0.11) * grow;
        particle.position.copy(hit).addScaledVector(ejection, length * 0.88)
          .addScaledVector(surfaceTangent, Math.cos(angle) * radial)
          .addScaledVector(surfaceBitangent, Math.sin(angle) * radial);
        particle.position.y = Math.max(contact === 'ground' ? hit.y + 0.12 : 0.12, particle.position.y);
        particle.quaternion.setFromUnitVectors(up, ejection);
        particle.rotateY(angle);
        particle.scale.set(length * 0.25, length, length * 0.31);
        particle.updateMatrix();
        shards.setMatrixAt(i, particle.matrix);
      }
      shards.instanceMatrix.needsUpdate = true;
    }

    const cloudCount = storm || ((ice || electric) && t >= 1) ? 0 : 30;
    for (let i = 0; i < cloudCount; i++) {
      const angle = i * 2.399;
      const height = Math.sin(i * 4.17);
      const radial = (1.0 - Math.exp(-release * 3.7)) * (0.75 + i % 7 * 0.39);
      const x = Math.cos(angle) * radial;
      const y = Math.sin(angle) * radial;
      const spin = release * (electric ? 2.4 : 1.1);
      // Perpendicular derivatives of a smooth scalar field make the spark flow curl.
      const curlX = Math.sin(x * 1.7 + spin) * Math.cos(y * 1.7 + spin);
      const curlY = -Math.cos(x * 1.7 + spin) * Math.sin(y * 1.7 + spin);
      const position = new T.Vector3(hit.x + x + curlX * release * 1.25, Math.max(0.12, hit.y + y * 0.71 + curlY * release + release * (fire ? 2.2 : 0.75)), hit.z + height * radial * 0.7 + 0.32);
      const initial = Math.sin(Math.min(1, t / opening) * Math.PI / 2);
      const darkSmoke = fire && i > 18 && release > 0.27;
      const opacity = (water ? 0.27 : 0.85 + i % 3 * 0.07) * Math.max(0, 1 - t / 1.38) * initial;
      const frame = fire ? (t < opening ? 0 : 2 + release * 10 + i % 3) : release * 5;
      const color = darkSmoke ? 0x392725 : release === 0 ? palette.smoke : i % 3 ? palette.edge : palette.core;
      cloudAt(i, position, (0.51 + i % 6 * 0.12 + release * 1.3) * (fire ? 1.65 : 1.35), frame, opacity, color);
    }

    if (type === 'thunder') thunderStrike(t, amplification);
    motes.visible = !water && !storm && release > 0 && t < (ice || electric ? 1 : 1.34);
    if (motes.visible) {
      motes.material.color.set(palette.core);
      motes.material.emissive.set(palette.edge);
      motes.material.opacity = Math.min(1, release * 18) * Math.max(0, 1 - release / 1.26);
      for (let i = 0; i < motes.count; i++) {
        const phase = i * 2.399;
        const radial = (1 - Math.exp(-release * 3.1)) * (0.75 + i % 11 * 0.34);
        const x = Math.cos(phase) * radial;
        const y = Math.sin(phase) * radial;
        const a = x * 1.8 + release * 3.7;
        const b = y * 1.8 + release * 2.5;
        const flowX = Math.sin(a) * Math.cos(b);
        const flowY = -Math.cos(a) * Math.sin(b);
        const swirl = (electric ? 2.6 : 1.35) * release;
        particle.position.set(hit.x + x + flowX * swirl,
          Math.max(0.09, hit.y + y + flowY * swirl + release * (fire ? 1.9 : 0.72) - release * release * 1.7),
          hit.z + Math.sin(i * 13.17) * radial * 0.5 + 0.52);
        const size = (0.039 + i % 9 * 0.014) * (ice ? Math.min(1.55, 0.4 + release * 6) : 0.77);
        particle.rotation.set(phase + release * 6.5, phase, release * 5);
        particle.scale.set(size, size * (ice ? 2.6 : 1.5), size);
        particle.updateMatrix();
        motes.setMatrixAt(i, particle.matrix);
      }
      motes.instanceMatrix.needsUpdate = true;
    }
  }

  function updateMarks(now) {
    waterFx.update(now);
    for (const decal of scorch.children) {
      const seconds = (now - decal.userData.burnedAt) / 1000;
      if (decal.material.uniforms.heat.value > 0) decal.material.uniforms.heat.value = 1 - T.MathUtils.smoothstep(seconds, 0.10, 2.8);
    }
    iceCrystals.update(now);
    if (frostStart === null) return;
    const elapsed = (now - frostStart) / 1000;
    frost.material.uniforms.spread.value = 1.26 * T.MathUtils.smoothstep(elapsed, 0.11, 1.25);
  }

  function resetMarks() {
    resetFrame();
    iceCrystals.reset();
    waterFx.clear();
    for (const decal of [...scorch.children]) {
      decal.geometry.dispose();
      decal.material.dispose();
      scorch.remove(decal);
    }
    frost.visible = false;
    frostStart = null;
  }

  function dispose() {
    atlas.dispose();
    decalMaterial.dispose();
    waterFx.dispose();
  }
  function faceCamera(camera) {
    for (const cloud of clouds) {
      if (cloud.visible) cloud.quaternion.copy(camera.quaternion);
    }
  }
  return { resetFrame, charge, launchWeather, trail, impact, burst, updateMarks, resetMarks, faceCamera, distort, dispose };
}

export function makeDisplacementPass(renderer) {
  const target = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: true });
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const uniforms = {
    image: { value: target.texture }, center: { value: new T.Vector2() }, aspect: { value: 1 },
    age: { value: 0 }, strength: { value: 0 }, ice: { value: 0 }, violet: { value: 0 }, flame: { value: 0 }
  };
  scene.add(new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
    uniforms, vertexShader, depthTest: false, depthWrite: false,
    fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D image;
      uniform vec2 center;
      uniform float aspect, age, strength, ice, violet, flame;
      ${noiseShader}
      void main() {
        vec2 ratio = vec2(aspect, 1.0);
        vec2 p = (vUv - center) * ratio;
        float r = length(p);
        vec2 direction = p / max(r, 0.001);
        float wave = r - (0.025 + age * 0.73);
        float ring = exp(-abs(wave) * 47.0) * sin(wave * 96.0);
        float heat = (noise(p * 59.0 + age * vec2(2.0, -12.0)) - 0.5) * exp(-r * 15.0);
        vec2 lens = direction * (ring * 0.033 + heat * (0.029 + flame * 0.12)) * strength / ratio;
        vec2 prism = direction * exp(-r * 18.0) * ice * strength * 0.014 / ratio;
        vec2 uv = vUv + lens;
        vec4 sampled = texture2D(image, uv);
        sampled.r = texture2D(image, uv + prism).r;
        sampled.b = texture2D(image, uv - prism).b;
        if (violet > 0.0) {
          float luminance = dot(sampled.rgb, vec3(0.2126,0.7152,0.0722));
          float glare = exp(-r * 5.9);
          float shade = violet * (1.0 - smoothstep(0.35,1.7,luminance)) * (0.64 - glare * 0.39);
          sampled.rgb = mix(sampled.rgb, sampled.rgb * vec3(0.58,0.37,0.86), shade);
          sampled.rgb += vec3(0.22,0.024,0.38) * violet * glare * 0.57;
        }
        if (flame > 0.0) {
          float warmth = flame * exp(-r * 5.8);
          sampled.rgb = mix(sampled.rgb, sampled.rgb * vec3(1.17, 0.83, 0.60), warmth);
          sampled.rgb += vec3(0.34, 0.074, 0.006) * warmth * (0.73 + heat);
        }
        gl_FragColor = sampled;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  })));
  const point = new T.Vector3();
  const size = new T.Vector2();
  const previousViewport = new T.Vector4();
  return {
    render(input, view, effect, inset) {
      if (!inset && effect.amplitude < 0.008 && effect.violet < 0.008) {
        renderer.render(input, view);
        return;
      }
      if (inset) size.set(inset.z, inset.w).multiplyScalar(renderer.getPixelRatio()).floor();
      else renderer.getDrawingBufferSize(size);
      target.setSize(size.x, size.y);
      point.copy(effect.point).project(view);
      uniforms.center.value.set(point.x * 0.5 + 0.5, point.y * 0.5 + 0.5);
      uniforms.aspect.value = view.aspect;
      uniforms.age.value = effect.age;
      uniforms.strength.value = effect.amplitude;
      uniforms.ice.value = effect.ice;
      uniforms.violet.value = effect.violet;
      uniforms.flame.value = effect.heat;
      renderer.setRenderTarget(target);
      renderer.render(input, view);
      renderer.setRenderTarget(null);
      if (inset) {
        renderer.getViewport(previousViewport);
        renderer.setViewport(inset);
        const autoClear = renderer.autoClear;
        renderer.autoClear = false;
        renderer.render(scene, camera);
        renderer.autoClear = autoClear;
        renderer.setViewport(previousViewport);
        return;
      }
      renderer.render(scene, camera);
    }
  };
}
