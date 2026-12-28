export const arenas = {
  forest: { name: 'Dense Forest', subtitle: 'The Emerald Wilds', wind: 1.4 },
  waterfall: { name: 'Waterfall', subtitle: 'The Silver Cascade', wind: -2 },
  mountains: { name: 'Mountains', subtitle: 'The Frostline Peaks', wind: 2.7 }
};

export const arrows = {
  fire: { name: 'Fire', color: '#fa8851', mark: '♨', description: 'Burns for 10 extra damage on a direct hit.', reach: 0, splash: 0, wallSplash: 9, bonus: 10, unlockAt: 3 },
  thunder: { name: 'Thunder', color: '#f6cb64', mark: 'ϟ', description: 'Adds 20 damage on a hit or arcs for 16 on a close miss.', reach: 0.78, splash: 16, wallSplash: 16, bonus: 20, unlockAt: 4 },
  storm: { name: 'Storm', color: '#bd9cff', mark: '↻', description: 'Adds 3 damage on a hit and ignores crosswind.', reach: 0, splash: 0, wallSplash: 5, bonus: 3, unlockAt: 2 },
  water: { name: 'Water', color: '#64d9e3', mark: '◇', description: 'Adds 6 damage on a hit and drops more slowly.', reach: 0, splash: 0, wallSplash: 7, bonus: 6, unlockAt: 2 },
  ice: { name: 'Ice', color: '#a2c9ff', mark: '❄', description: 'Adds 15 damage on a hit or deals 12 on a close miss.', reach: 1.12, splash: 12, wallSplash: 12, bonus: 15, unlockAt: 3 },
  normal: { name: 'Normal', color: '#dddec9', mark: '↗', description: 'Deals 10 HP on a headshot, 7 on a body hit, and 4 on a limb hit.', reach: 0, splash: 0, bonus: 0, unlockAt: 0 }
};
const normalDamage = { head: 10, body: 7, limb: 4, splash: 0, miss: 0 };

export const DISTANCE = 46;
export const DUEL_DISTANCES = [DISTANCE, 60, 75];
export const BACKSTOP = { width: 16.4, height: 4.8, offset: 1.9 };
export const LAUNCH_HEIGHT = 2.7;
export const MAX_HEALTH = 150;
export const LIMIT = 6;
export const POWER_LIMIT = 2;
export const DRAW_SECONDS = 0.74;
export const IMPACT_SECONDS = 1.42;
export const PRESENTATION_DELAY_MS = 130;
export const NAME_LIMIT = 24;

export function displayName(value) {
  if (typeof value !== 'string') return '';
  return [...value.replace(/[\p{Cc}\p{Cf}]/gu, '').trim().replace(/\s+/gu, ' ')].slice(0, NAME_LIMIT).join('').trimEnd();
}
export const SIDE_LIMIT = 2.85;
const STRAFE_SPEED = 5.4;

export const archerBody = {
  head: { center: [0.06, 4.05, 0.01], radii: [0.53, 0.6, 0.45] },
  torso: { center: [0, 2.67, 0], radii: [0.43, 0.72, 0.31] },
  limbs: [
    [[-0.42, 3.13, 0.01], [-0.79, 2.92, 0.25], 0.21, false],
    [[-0.79, 2.92, 0.25], [-1.55, 2.72, 0.32], 0.17, true],
    [[0.37, 3.10, 0], [0.82, 2.88, 0.17], 0.22, false],
    [[0.82, 2.88, 0.17], [0.51, 3.22, 0.46], 0.18, true],
    [[-0.17, 2.16, 0], [-0.46, 1.05, 0.16], 0.24, false],
    [[-0.46, 1.05, 0.16], [-0.53, 0.21, 0.35], 0.20, true],
    [[0.24, 2.17, 0], [0.49, 1.05, -0.19], 0.24, false],
    [[0.49, 1.05, -0.19], [0.59, 0.23, -0.28], 0.20, true]
  ]
};

export function newMatch(arena, unlimitedElements = false, distance = DISTANCE) {
  return {
    arena, unlimitedElements, distance: DUEL_DISTANCES.includes(distance) ? distance : DISTANCE,
    turn: 0, health: [MAX_HEALTH, MAX_HEALTH], remaining: [LIMIT, LIMIT],
    usedPowers: [[], []], normalHits: [0, 0],
    shots: 0, last: null, winner: null, finished: false
  };
}

export function arrowAvailable(state, player, element) {
  if (!Object.hasOwn(arrows, element) || state.remaining[player] <= 0) return false;
  const used = state.usedPowers[player];
  return state.unlimitedElements || element === 'normal' || (state.normalHits[player] >= arrows[element].unlockAt &&
    used.length < POWER_LIMIT && !used.includes(element));
}

export function strafe(positions, directions, seconds) {
  for (let i = 0; i < 2; i++) {
    positions[i] = Math.max(-SIDE_LIMIT, Math.min(SIDE_LIMIT, positions[i] + directions[i] * STRAFE_SPEED * seconds));
  }
}

export function crosswind(arena, shots) {
  return arenas[arena].wind * (0.75 + 0.25 * Math.cos(Math.floor(shots / 2) * 1.7));
}

export function trajectory(shot, arena, index, distance = DISTANCE) {
  const originX = shot.originX ?? 0;
  const speed = 18.5 + shot.power * 0.40;
  const drag = shot.element === 'storm' ? 0.09 : shot.element === 'water' ? 0.11 : 0.15;
  const forward = speed * Math.cos(shot.pitch) * Math.cos(shot.yaw);
  const side = speed * Math.cos(shot.pitch) * Math.sin(shot.yaw);
  const up = speed * Math.sin(shot.pitch);
  const wind = shot.element === 'storm' ? 0 : crosswind(arena, index);
  const gravity = shot.element === 'water' ? 6.4 : 9.8;
  const travel = time => -Math.expm1(-drag * time) / drag;
  const timeAtDistance = distance => -Math.log1p(-drag * distance / forward) / drag;
  const height = time => {
    const inertial = travel(time);
    return LAUNCH_HEIGHT + up * inertial - gravity * (time - inertial) / drag;
  };
  const planeTime = timeAtDistance(distance);
  let above = 0;
  let below = 1;
  while (height(below) > 0) below *= 2;
  for (let i = 0; i < 25; i++) {
    const middle = (above + below) / 2;
    if (height(middle) > 0) above = middle;
    else below = middle;
  }
  return {
    duration: Math.min(planeTime, below),
    reachesTarget: planeTime <= below,
    floorTime: below,
    timeAtDistance,
    at(t) {
      const inertial = travel(t);
      const drift = (t - inertial) / drag;
      return [originX + side * inertial + wind * drift, LAUNCH_HEIGHT + up * inertial - gravity * drift, forward * inertial];
    },
    velocityAt(t) {
      const retained = Math.exp(-drag * t);
      const response = (1 - retained) / drag;
      return [side * retained + wind * response, up * retained - gravity * response, forward * retained];
    }
  };
}

function ellipsoid(point, center, radii, expansion) {
  return point.reduce((sum, axis, i) => sum + ((axis - center[i]) / (radii[i] + expansion)) ** 2, 0) <= 1;
}

function capsule([x, y, z], [ax, ay, az], [bx, by, bz], radius) {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const factor = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / (dx * dx + dy * dy + dz * dz)));
  return (x - ax - factor * dx) ** 2 + (y - ay - factor * dy) ** 2 + (z - az - factor * dz) ** 2 <= radius ** 2;
}

export function wallContact(flight, distance) {
  const time = flight.timeAtDistance(distance + BACKSTOP.offset);
  if (!flight.reachesTarget || time > flight.floorTime) return null;
  const [x, y] = flight.at(time);
  return Math.abs(x) <= BACKSTOP.width / 2 && y >= 0 && y <= BACKSTOP.height ? { time, x, y } : null;
}

function attack(flight, ability, position, distance) {
  const maxDepth = Math.min(distance + 0.72, flight.at(flight.floorTime)[2]);
  for (let depth = distance - 0.78; depth <= maxDepth; depth += 0.048) {
    const [x, y] = flight.at(flight.timeAtDistance(depth));
    const point = [x - position, y, distance - depth];
    const { head, torso } = archerBody;
    if (ellipsoid(point, head.center, head.radii, 0)) return { zone: 'head', force: 43, depth };
    if (ellipsoid(point, torso.center, torso.radii, 0) || capsule(point, [0, 3.15, 0.02], [0.05, 3.60, 0.04], 0.21)) {
      return { zone: 'body', force: 28, depth };
    }
    if (archerBody.limbs.some(([from, to, radius]) => capsule(point, from, to, radius))) {
      return { zone: 'limb', force: 19, depth };
    }
  }

  const wall = ability.wallSplash && wallContact(flight, distance);
  if (wall) {
    const lateralGap = Math.max(0, Math.abs(wall.x - position) - 0.5);
    const verticalGap = Math.max(0, Math.abs(wall.y - 2.4) - 1.4);
    const proximity = 1 - Math.min(1, Math.hypot(lateralGap, verticalGap) / 5);
    const force = Math.max(1, Math.round(ability.wallSplash * (0.25 + proximity * 0.75)));
    return { zone: 'wallSplash', force, depth: null };
  }

  if (ability.splash && flight.reachesTarget) {
    const [x, y] = flight.at(flight.timeAtDistance(distance));
    const point = [x - position, y, 0];
    const { head, torso } = archerBody;
    if (ellipsoid(point, head.center, head.radii, ability.reach) ||
      ellipsoid(point, torso.center, torso.radii, ability.reach) ||
      archerBody.limbs.some(([from, to, radius]) => capsule(point, from, to, radius + ability.reach))) {
      return { zone: 'splash', force: ability.splash, depth: null };
    }
  }
  return { zone: 'miss', force: 0, depth: null };
}

export function flightResolveMs(shot, arena, distance = DISTANCE) {
  return (DRAW_SECONDS + trajectory(shot, arena, shot.index, distance).duration) * 1000;
}

export function startShot(state, player, shot, positions) {
  if (state.finished || state.turn !== player || !shot || !Object.hasOwn(arrows, shot.element)) return null;
  if (!arrowAvailable(state, player, shot.element)) return null;
  if (![shot.yaw, shot.pitch, shot.power].every(Number.isFinite)) return null;
  if (Math.abs(shot.yaw) > 0.45 || shot.pitch < -0.16 || shot.pitch > 0.75 || shot.power < 25 || shot.power > 100) return null;
  return { element: shot.element, yaw: shot.yaw, pitch: shot.pitch, power: shot.power, player, opponent: 1 - player, index: state.shots, originX: positions[player] };
}

export function resolveShot(state, shot, positions) {
  const { player, opponent } = shot;
  const distance = state.distance ?? DISTANCE;
  const flight = trajectory(shot, state.arena, shot.index, distance);
  const ability = arrows[shot.element];
  const defenderX = -positions[opponent];
  const { zone, force, depth } = attack(flight, ability, defenderX, distance);
  const health = [...state.health];
  const remaining = [...state.remaining];
  const usedPowers = state.usedPowers.map((used, index) =>
    !state.unlimitedElements && index === player && shot.element !== 'normal' ? [...used, shot.element] : used);
  const normalHits = [...state.normalHits];
  const baseDamage = shot.element === 'normal' ? normalDamage[zone] : force + (depth === null ? 0 : ability.bonus);
  const damage = Math.min(health[opponent], baseDamage);
  if (shot.element === 'normal' && damage > 0) normalHits[player]++;
  if (usedPowers[player].length === POWER_LIMIT) {
    usedPowers[player] = [];
    normalHits[player] = 0;
  }
  health[opponent] -= damage;
  remaining[player]--;
  const shots = state.shots + 1;
  const knockout = health[opponent] === 0;
  if (!knockout && remaining.every(count => count === 0)) remaining.fill(LIMIT);
  return {
    ...state, health, remaining, usedPowers, normalHits, shots, finished: knockout,
    winner: knockout ? player : null,
    turn: knockout ? player : opponent,
    last: { ...shot, damage, zone, depth, knockout, defenderX }
  };
}
