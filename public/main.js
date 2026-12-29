import { arenas, arrows, DISTANCE, DUEL_DISTANCES, LIMIT, MAX_HEALTH, NAME_LIMIT, POWER_LIMIT, IMPACT_SECONDS, PRESENTATION_DELAY_MS, newMatch, arrowAvailable, startShot, resolveShot, flightResolveMs, strafe, crosswind, displayName } from './rules.js';
import { createView } from './scene.js';

const byId = id => document.getElementById(id);
const viewport = byId('viewport');
const dialog = byId('dialog');
const content = byId('dialog-content');
const reticle = byId('reticle');
const power = byId('power');
const shotIdentity = byId('shot-identity');
const distanceOptions = DUEL_DISTANCES.map(distance => '<option value="' + distance + '">' + distance + ' m</option>').join('');
const incomingFrame = byId('incoming-view');
const opponentLabel = byId('opponent-label');
const unlockNotice = byId('unlock-notice');
let state = newMatch('forest');
let mode = 'lobby';
let player = 0;
let names = [];
let onlineName = '';
let socket;
let busy = false;
let activeShot = null;
let pending = null;
let drawing = false;
let impactLanded = false;
let localTimer;
let commitTimer;
let ready = false;
let lastImpact = 0;
let unlockFlash;
let unlockTimer;
let positions = [0, 0];
const directions = [0, 0];
const heldMoves = new Map();
const nameEscapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeName = name => name.replace(/[&<>"']/g, character => nameEscapes[character]);
const playerName = index => (mode === 'online' && names[index]) || ['Nightwing', 'Dreadhorn'][index];
let element = 'normal';
const selectedElements = ['normal', 'normal'];
let aim = { yaw: 0, pitch: 0.112 };
let view;
try {
  view = createView(byId('world'), incomingFrame);
} catch {
  byId('render-error').hidden = false;
}

const arenaButtons = Object.entries(arenas).map(([key, arena]) => {
  const button = document.createElement('button');
  button.className = 'arena-option';
  button.innerHTML = '<canvas aria-hidden="true"></canvas><span><strong></strong><small></small></span><em></em>';
  button.querySelector('strong').textContent = arena.name;
  button.querySelector('small').textContent = arena.subtitle;
  button.addEventListener('click', () => {
    if (mode !== 'lobby') return;
    state = newMatch(key);
    showTurn();
  });
  byId('arenas').append(button);
  view?.thumbnail(key, button.querySelector('canvas'));
  return { key, button };
});

const elementButtons = Object.entries(arrows).map(([key, arrow], index) => {
  const button = document.createElement('button');
  button.className = 'element';
  button.style.setProperty('--element', arrow.color);
  button.title = arrow.description + ' [' + (index + 1) + ']';
  button.innerHTML = '<span class="element-icon" aria-hidden="true"></span><span class="element-text"><strong>' + arrow.name + '</strong><small></small></span>';
  button.firstElementChild.textContent = arrow.mark;
  button.setAttribute('aria-label', arrow.name);
  button.addEventListener('click', () => selectArrow(key));
  byId('elements').append(button);
  return { key, button };
});

function selectArrow(key) {
  const archer = loadoutPlayer();
  if (!arrowAvailable(state, archer, key)) return;
  selectedElements[archer] = key;
  element = key;
  for (const item of elementButtons) item.button.setAttribute('aria-pressed', item.key === key);
  byId('ability').textContent = arrows[key].description;
  updateAim();
}

function loadoutPlayer() {
  return mode === 'online' ? player : state.turn;
}

function clearUnlock() {
  clearTimeout(unlockTimer);
  unlockFlash = undefined;
  unlockNotice.hidden = true;
  for (const { button } of elementButtons) button.classList.remove('unlocking');
}

function showUnlock(next) {
  if (next.unlimitedElements) return;
  const archer = next.last.player;
  if (mode === 'online' && archer !== player) return;
  const keys = Object.keys(arrows).filter(key =>
    state.normalHits[archer] < arrows[key].unlockAt && next.normalHits[archer] >= arrows[key].unlockAt
  );
  if (!keys.length) return;
  clearUnlock();
  unlockFlash = { archer, keys };
  for (const { key, button } of elementButtons) {
    if (keys.includes(key)) button.classList.add('unlocking');
  }
  unlockNotice.style.setProperty('--unlock-color', arrows[keys[0]].color);
  byId('unlock-names').textContent = keys.map(key => arrows[key].name).join(' and ') + ' unlocked';
  byId('unlock-player').textContent = (mode === 'local' ? 'Player ' + (archer + 1) + ' · ' : '') + next.normalHits[archer] + ' Normal hits';
  unlockNotice.hidden = false;
  unlockTimer = setTimeout(clearUnlock, 2350);
}

function canShoot() {
  return mode !== 'lobby' && !busy && !state.finished && (mode === 'local' || player === state.turn);
}

function currentShot() {
  return { ...aim, power: Number(power.value), element, originX: positions[state.turn] };
}

function updatePositions(next) {
  if (!next) return;
  positions = next;
  view?.setPositions(positions);
  if (canShoot()) updateAim();
}

function updateMovement() {
  const next = [0, 0];
  for (const { archer, direction } of heldMoves.values()) next[archer] = direction;
  if (mode === 'online' && directions[player] !== next[player] && socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ type: 'move', direction: next[player] }));
  }
  directions[0] = next[0];
  directions[1] = next[1];
}

function releaseMoveKeys() {
  heldMoves.clear();
  updateMovement();
}

function resetMovement(initial = [0, 0]) {
  releaseMoveKeys();
  updatePositions([...initial]);
}

function beginMove(id, slot, direction) {
  if (mode === 'lobby' || state.finished || dialog.open || heldMoves.has(id)) return;
  if (mode === 'online' && slot !== 0) return;
  heldMoves.set(id, { archer: mode === 'online' ? player : slot, direction });
  updateMovement();
}

const movementKeys = { KeyA: [0, -1], KeyD: [0, 1], KeyJ: [1, -1], KeyL: [1, 1] };
function defendingSlot() {
  if (state.finished || pending?.finished) return null;
  if (mode === 'online' && state.turn !== player) return 0;
  if (mode === 'local' && activeShot) return activeShot.opponent;
  return null;
}
window.addEventListener('blur', releaseMoveKeys);
document.addEventListener('keyup', event => {
  if (heldMoves.delete(event.code)) updateMovement();
});
for (const button of document.querySelectorAll('[data-strafe]')) {
  const [slot, direction] = button.dataset.strafe.split(',').map(Number);
  button.addEventListener('pointerdown', event => {
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    const mover = Object.hasOwn(button.dataset, 'defender') ? defendingSlot() : slot;
    if (mover !== null) beginMove(event.pointerId, mover, direction);
  });
  for (const eventName of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    button.addEventListener(eventName, event => {
      if (heldMoves.delete(event.pointerId)) updateMovement();
    });
  }
}

let previousMove = performance.now();
function localMovement(now) {
  const seconds = Math.min(0.10, (now - previousMove) / 1000);
  previousMove = now;
  if (mode === 'local' && !state.finished && !pending?.finished && directions.some(Boolean)) {
    const next = [...positions];
    strafe(next, directions, seconds);
    if (next.some((x, index) => x !== positions[index])) updatePositions(next);
  }
  requestAnimationFrame(localMovement);
}
requestAnimationFrame(localMovement);

function updateAim() {
  byId('power-value').value = power.value + '%';
  const active = canShoot();
  const point = view?.preview(currentShot(), state.shots, active);
  reticle.hidden = !point;
  if (point) {
    reticle.style.left = point[0] + '%';
    reticle.style.top = point[1] + '%';
  }
  opponentLabel.hidden = !active || !view;
  if (!opponentLabel.hidden) {
    const [x, y] = view.opponentMarker();
    opponentLabel.style.left = x + '%';
    opponentLabel.style.top = y + '%';
    opponentLabel.textContent = playerName(1 - state.turn);
  }
}

function render() {
  const arena = arenas[state.arena];
  const shot = activeShot;
  const incoming = mode === 'online' && shot && shot.player !== player;
  const shared = mode === 'local' && shot;
  shotIdentity.hidden = !shot;
  byId('dodge-controls').hidden = !shot || defendingSlot() === null || impactLanded;
  incomingFrame.hidden = !(view && shared);
  viewport.dataset.view = incoming ? 'receiving' : 'shooter';
  if (shot) {
    const arrow = arrows[shot.element];
    viewport.style.setProperty('--shot-color', arrow.color);
    byId('shot-element-icon').textContent = arrow.mark;
    byId('shot-element-name').textContent = arrow.name + ' arrow';
    byId('shot-source').textContent = incoming ? (drawing ? 'Draw by ' : 'Incoming from ') + playerName(shot.player) : shared ? playerName(shot.player) + ' → ' + playerName(shot.opponent) : 'Your shot';
    byId('incoming-title').textContent = playerName(shot.opponent) + (drawing ? ' · Opponent drawing' : ' · Incoming');
  }
  byId('mode').textContent = { lobby: 'Arena lobby', local: 'Local duel', online: 'Online duel' }[mode];
  byId('arena-name').textContent = arena.name;
  const perspective = mode === 'online' ? player : state.turn;
  byId('zone').textContent = (arena.subtitle + (mode === 'lobby' ? '' : perspective === 0 ? ' · NORTH END' : ' · SOUTH END')).toUpperCase();
  const wind = crosswind(state.arena, shot?.index ?? state.shots);
  byId('wind').textContent = (wind > 0 ? '→ ' : '← ') + Math.abs(wind).toFixed(1) + ' m/s²';
  byId('round').textContent = 'ROUND ' + (Math.floor(state.shots / 2) + 1) + ' · ' + (state.distance ?? DISTANCE) + ' m';
  const visibleState = impactLanded && pending ? pending : state;
  const archer = loadoutPlayer();
  element = arrowAvailable(visibleState, archer, selectedElements[archer]) ? selectedElements[archer] : 'normal';
  byId('ability').textContent = arrows[element].description;
  byId('power-remaining').textContent = visibleState.unlimitedElements ? 'Unlimited elemental arrows' : (POWER_LIMIT - visibleState.usedPowers[archer].length) + ' power arrows left';
  byId('normal-hits').hidden = Boolean(visibleState.unlimitedElements);
  byId('normal-hits').textContent = 'Normal hits: ' + visibleState.normalHits[archer];
  for (const [index, { key, button }] of elementButtons.entries()) {
    const arrow = arrows[key];
    const available = arrowAvailable(visibleState, archer, key);
    button.disabled = !available || busy || (mode === 'online' && !canShoot());
    button.setAttribute('aria-pressed', key === element);
    button.classList.toggle('unlocking', unlockFlash?.archer === archer && unlockFlash.keys.includes(key));
    const used = visibleState.usedPowers[archer].includes(key);
    const locked = !visibleState.unlimitedElements && visibleState.normalHits[archer] < arrow.unlockAt;
    const caption = key === 'normal' ? '10 HP headshot' : used ? 'Used' : locked ? arrow.unlockAt + ' Normal hits' : 'Unlocked';
    button.querySelector('small').textContent = caption;
    button.title = locked ? 'Unlock with ' + arrow.unlockAt + ' successful Normal hits' : used ? 'Available to earn again after your second elemental shot' : arrow.description + ' [' + (index + 1) + ']';
  }
  byId('players').innerHTML = visibleState.health.map((hp, index) => {
    const active = mode !== 'lobby' && !state.finished && state.turn === index;
    const name = escapeName(playerName(index)) + (mode === 'online' && player === index ? ' · You' : '');
    const ammo = Array.from({ length: LIMIT }, (_, arrow) => '<i class="' + (arrow >= visibleState.remaining[index] ? 'used' : '') + '"></i>').join('');
    return '<div class="player ' + (active ? 'active' : '') + '" style="--accent:' + (index ? '#f2b68f' : '#c5f18b') + '"><div class="player-icon">P' + (index + 1) + '</div><div><b>' + name + '</b><progress class="health-bar" max="' + MAX_HEALTH + '" value="' + hp + '" aria-label="Player ' + (index + 1) + ' health"></progress><div class="ammo" role="img" aria-label="' + visibleState.remaining[index] + ' arrows remaining">' + ammo + '</div></div><span class="health-value">' + hp + '<small>HP</small></span></div>';
  }).join('');
  for (const { key, button } of arenaButtons) {
    button.setAttribute('aria-pressed', key === state.arena);
    button.querySelector('em').textContent = key === state.arena ? '✓' : '';
    button.disabled = mode !== 'lobby';
  }
  let status = 'Ready to duel';
  let tip = 'Two players · Six arrows per quiver';
  if (mode !== 'lobby') {
    if (state.finished) status = state.winner === null ? 'Draw' : playerName(state.winner) + ' wins';
    else if (busy) status = drawing ? (incoming ? 'Opponent drawing bow' : 'Drawing bow') : incoming ? 'Incoming arrow' : 'Arrow released';
    else if (mode === 'online') status = canShoot() ? 'Your turn' : 'Opponent’s turn';
    else status = 'Player ' + (state.turn + 1) + ' to shoot';
    tip = canShoot() ? 'Aim at the opposing archer · Space to shoot' : state.finished ? 'Duel complete' : incoming || shared ? 'Hold ← or → to dodge' : 'Watch the shot';
  }
  byId('stage-status').textContent = status;
  byId('stage-tip').textContent = tip;
  byId('lobby-actions').hidden = mode !== 'lobby';
  byId('exit').hidden = mode === 'lobby';
  byId('movement').hidden = mode === 'lobby' || state.finished;
  byId('local-movement').hidden = mode !== 'local';
  byId('movement-label').textContent = mode === 'local' ? 'Nightwing · A / D' : 'Move · A / D';
  byId('shoot').disabled = !canShoot();
  power.disabled = !canShoot();
  updateAim();
}

function showTurn() {
  aim = { yaw: 0, pitch: 0.112 * (state.distance ?? DISTANCE) / DISTANCE };
  byId('shot-callout').hidden = true;
  view?.setArena(state.arena, state.distance);
  view?.setTurn(state.shots, state.turn, mode === 'online' && player !== state.turn);
  render();
}

function startLocal() {
  const unlimitedElements = mode === 'local' ? state.unlimitedElements : byId('local-unlimited-elements').checked;
  const distance = mode === 'local' ? state.distance : Number(byId('local-distance').value);
  clearUnlock();
  view?.enableSound();
  dialog.close();
  mode = 'local';
  state = newMatch(state.arena, unlimitedElements, distance);
  selectedElements.fill('normal');
  resetMovement();
  showTurn();
  viewport.focus({ preventScroll: true });
}

function exitMatch() {
  clearUnlock();
  clearTimeout(localTimer);
  clearTimeout(commitTimer);
  releaseMoveKeys();
  const oldSocket = socket;
  socket = undefined;
  oldSocket?.close();
  busy = false;
  drawing = false;
  impactLanded = false;
  ready = false;
  activeShot = null;
  pending = null;
  state = newMatch(state.arena);
  mode = 'lobby';
  resetMovement();
  showTurn();
}

function receiveLaunch(shot, delay = 0) {
  busy = true;
  drawing = Boolean(view);
  impactLanded = false;
  ready = false;
  activeShot = shot;
  pending = null;
  render();
  const viewMode = mode === 'local' ? 'shared' : shot.player === player ? 'shooter' : 'receiver';
  view?.shoot(shot, viewMode, delay, showImpact, () => {
    if (activeShot !== shot) return;
    drawing = false;
    byId('stage-status').textContent = viewMode === 'receiver' ? 'Incoming arrow' : 'Arrow released';
    if (viewMode === 'receiver') byId('shot-source').textContent = 'Incoming from ' + playerName(shot.player);
    if (viewMode === 'shared') byId('incoming-title').textContent = playerName(shot.opponent) + ' · Incoming';
    viewport.dataset.view = viewMode === 'receiver' ? 'receiving' : 'shooter';
    incomingFrame.hidden = viewMode !== 'shared';
  });
}

function receiveImpact(next) {
  if (activeShot?.index !== next.last.index) return;
  pending = next;
  if (view) view.resolve(next.last);
  else showImpact();
}

function showImpact() {
  if (!pending) return;
  const { damage, zone, knockout, element: landedElement } = pending.last;
  impactLanded = true;
  lastImpact = performance.now();
  drawing = false;
  render();
  const callout = byId('shot-callout');
  callout.dataset.element = landedElement;
  const splash = landedElement === 'thunder' ? 'Lightning arc · ' : 'Frost burst · ';
  const label = knockout ? 'Knockout · ' : { head: 'Headshot · ', body: 'Body hit · ', limb: 'Limb hit · ', wallSplash: 'Wall splash · ', splash }[zone];
  callout.textContent = damage ? label + '−' + damage + ' HP' : 'Miss';
  callout.hidden = false;
  showUnlock(pending);
  commitWhenReady();
}

function commitWhenReady() {
  if (!ready || !impactLanded) return;
  clearTimeout(commitTimer);
  commitTimer = setTimeout(commitShot, Math.max(0, lastImpact + 1150 - performance.now()));
}

function commitShot() {
  if (!pending) return;
  state = pending;
  pending = null;
  activeShot = null;
  busy = false;
  drawing = false;
  impactLanded = false;
  if (state.finished) {
    releaseMoveKeys();
    view?.setTurn(state.last.index, state.last.player, mode === 'online' && player !== state.last.player, state.last.knockout);
    byId('shot-callout').hidden = true;
    render();
    showResults();
  } else {
    showTurn();
  }
}

function release() {
  if (!canShoot()) return;
  view?.enableSound();
  const shot = currentShot();
  if (mode === 'online') {
    if (socket?.readyState !== WebSocket.OPEN) return;
    busy = true;
    socket.send(JSON.stringify({ type: 'shot', shot }));
    render();
    return;
  }
  const fired = startShot(state, state.turn, shot, positions);
  if (!fired) return;
  receiveLaunch(fired);
  localTimer = setTimeout(() => {
    receiveImpact(resolveShot(state, fired, positions));
    localTimer = setTimeout(() => {
      ready = true;
      commitWhenReady();
    }, IMPACT_SECONDS * 1000);
  }, flightResolveMs(fired, state.arena, state.distance));
}

function showDialog(html) {
  releaseMoveKeys();
  content.innerHTML = html;
  if (!dialog.open) dialog.showModal();
}

function showResults() {
  const title = state.winner === null ? 'It’s a draw' : escapeName(playerName(state.winner)) + ' wins' + (state.last.knockout ? ' by knockout' : '');
  showDialog('<span class="eyebrow">DUEL COMPLETE</span><h2>' + title + '</h2><p>' + escapeName(playerName(0)) + ' · ' + state.health[0] + ' HP<br>' + escapeName(playerName(1)) + ' · ' + state.health[1] + ' HP</p>' +
    (mode === 'local' ? '<button class="primary" id="rematch">Play again <span>↗</span></button>' : '') +
    '<button class="secondary" id="return-lobby">Back to arenas</button>');
  byId('rematch')?.addEventListener('click', startLocal);
  byId('return-lobby').addEventListener('click', () => { dialog.close(); exitMatch(); });
}

function onlineMenu(message = '') {
  showDialog('<span class="eyebrow">PRIVATE MATCH</span><h2>Play online</h2><p>Enter your name, then create a room or join with a friend’s code.</p><label class="name-field">Display name<input id="player-name" maxlength="' + NAME_LIMIT + '" autocomplete="nickname" required></label><fieldset class="room-options"><legend>Room settings</legend><label><input type="checkbox" id="unlimited-elements"> Unlimited elemental arrows</label><small>All arrows are available from the first turn for both players.</small><label for="room-distance">Distance <select id="room-distance">' + distanceOptions + '</select></label></fieldset><button id="host" class="primary">Create room <span>↗</span></button><form id="join" class="join-row"><input id="room-input" aria-label="Room code" maxlength="5" minlength="5" pattern="[A-Za-z2-9]{5}" required placeholder="Room code"><button class="secondary">Join</button></form><p id="room-message" role="status"></p><button id="cancel-online" class="secondary">Cancel</button>');
  const nameInput = byId('player-name');
  nameInput.value = onlineName;
  nameInput.addEventListener('input', () => nameInput.setCustomValidity(''));
  function enter(request) {
    const name = displayName(nameInput.value);
    nameInput.setCustomValidity(name ? '' : 'Enter a display name.');
    if (!nameInput.reportValidity()) return;
    onlineName = name;
    connect({ ...request, name });
  }
  byId('room-message').textContent = message;
  byId('room-message').hidden = !message;
  byId('host').addEventListener('click', () => enter({
    type: 'create', arena: state.arena, unlimitedElements: byId('unlimited-elements').checked,
    distance: Number(byId('room-distance').value)
  }));
  byId('join').addEventListener('submit', event => {
    event.preventDefault();
    enter({ type: 'join', code: byId('room-input').value.trim().toUpperCase() });
  });
  byId('cancel-online').addEventListener('click', () => dialog.close());
}

function connect(request) {
  view?.enableSound();
  socket?.close();
  showDialog('<h2>Connecting…</h2><button class="secondary" id="cancel-connect">Cancel</button>');
  byId('cancel-connect').addEventListener('click', () => dialog.close());
  const client = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
  socket = client;
  client.addEventListener('open', () => client.send(JSON.stringify(request)));
  client.addEventListener('message', event => {
    if (socket !== client) return;
    const result = JSON.parse(event.data);
    if (result.type === 'room') {
      showDialog('<span class="eyebrow">ROOM CODE</span><h2>Waiting for player 2</h2><p class="room-code"></p><p>Share this code and this game’s address with your opponent.</p><button class="secondary" id="cancel-room">Cancel room</button>');
      content.querySelector('.room-code').textContent = result.code;
      byId('cancel-room').addEventListener('click', () => dialog.close());
    } else if (result.type === 'start') {
      player = result.player;
      names = result.names;
      mode = 'online';
      state = result.state;
      selectedElements.fill('normal');
      resetMovement(result.positions);
      dialog.close();
      showTurn();
      viewport.focus({ preventScroll: true });
    } else if (result.type === 'position') {
      updatePositions(result.positions);
    } else if (result.type === 'launch') {
      updatePositions(result.positions);
      receiveLaunch(result.shot, PRESENTATION_DELAY_MS);
    } else if (result.type === 'impact') {
      updatePositions(result.positions);
      receiveImpact(result.state);
    } else if (result.type === 'ready') {
      ready = true;
      commitWhenReady();
    } else if (result.type === 'error' || result.type === 'closed') {
      exitMatch();
      onlineMenu(result.message || 'The other player left. The room is closed.');
    }
  });
  client.addEventListener('close', () => {
    if (socket !== client) return;
    exitMatch();
    onlineMenu('The connection closed. Try creating or joining the room again.');
  });
}

dialog.addEventListener('close', () => {
  if (mode !== 'lobby' || dialog.open) return;
  const oldSocket = socket;
  socket = undefined;
  oldSocket?.close();
});

byId('local-distance').innerHTML = distanceOptions;
byId('local').addEventListener('click', startLocal);
byId('online').addEventListener('click', () => onlineMenu());
byId('exit').addEventListener('click', exitMatch);
byId('shoot').addEventListener('click', release);
power.addEventListener('input', updateAim);
byId('help').addEventListener('click', () => {
  showDialog('<span class="eyebrow">FIELD GUIDE</span><h2>How to play</h2><p>You start with 150 health and six arrows. Both quivers refill when empty. The duel ends when an archer is knocked out or a player leaves.</p><p>Successful Normal hits unlock Storm and Water at 2, Ice and Fire at 3, and Thunder at 4. Misses and elemental shots leave your hit count unchanged until your second elemental shot. You can fire up to two different unlocked elemental arrows. After your second elemental shot, earn them again with a new set of Normal hits. An elemental arrow that hits the wall deals splash damage, with stronger damage closer to the opponent.</p><p>Move with A / D to dodge. In local play, Nightwing uses A / D and Dreadhorn uses J / L. Aim with the pointer or arrow keys, press 1–5 for an element or 6 for Normal, and press Space to shoot.</p><button class="primary" id="close-help">Back to the arena</button>');
  byId('close-help').addEventListener('click', () => dialog.close());
});

function pointAt(event) {
  if (!canShoot()) return;
  const position = view?.aimFromPointer(event.clientX, event.clientY);
  if (!position) return;
  aim = position;
  updateAim();
}
viewport.addEventListener('pointerdown', pointAt);
viewport.addEventListener('pointermove', event => {
  if (event.pointerType === 'mouse' || event.buttons) pointAt(event);
});

document.addEventListener('keydown', event => {
  const sideways = event.code === 'ArrowLeft' || event.code === 'ArrowRight';
  const defender = sideways ? defendingSlot() : null;
  if (defender !== null && !dialog.open) {
    event.preventDefault();
    beginMove(event.code, defender, event.code === 'ArrowLeft' ? -1 : 1);
    return;
  }
  const move = Object.hasOwn(movementKeys, event.code) && movementKeys[event.code];
  if (move && mode !== 'lobby' && !dialog.open && (!(event.target instanceof HTMLInputElement) || event.target.type === 'range')) {
    event.preventDefault();
    beginMove(event.code, ...move);
    return;
  }
  if (dialog.open || !canShoot() || event.target instanceof HTMLInputElement) return;
  const key = event.key;
  if (/^[1-6]$/.test(key)) selectArrow(Object.keys(arrows)[Number(key) - 1]);
  if (key === ' ' && !(event.target instanceof HTMLButtonElement)) {
    event.preventDefault();
    if (!event.repeat) release();
  }
  if (key.startsWith('Arrow')) {
    event.preventDefault();
    const step = event.shiftKey ? 0.015 : 0.004;
    aim.yaw = Math.min(0.45, Math.max(-0.45, aim.yaw + (key === 'ArrowRight' ? step : key === 'ArrowLeft' ? -step : 0)));
    aim.pitch = Math.min(0.75, Math.max(-0.16, aim.pitch + (key === 'ArrowUp' ? step : key === 'ArrowDown' ? -step : 0)));
    updateAim();
  }
});

showTurn();
selectArrow(element);
