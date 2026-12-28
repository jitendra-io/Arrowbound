# Arrowbound

A two-player, turn-based 3D archery duel. Choose Dense Forest, Waterfall, or Mountains. Each archer starts with 150 health and six arrows. Both quivers refill when empty. A duel ends when an archer is knocked out or a player leaves.

## Run

```sh
npm install
npm start
```

Open [localhost:3000](http://localhost:3000) in a browser with WebGL.

- **Local duel** lets two players take turns on one device.
- **Play online** asks each player for a display name and uses a private five-character room code. Both players must open the same server address. For a LAN match, the second device opens your computer’s LAN address with port 3000. For internet play, deploy the Node server on a host that supports WebSockets.

Move your pointer or drag on the arena to aim. Adjust power using the slider. Use the arrow keys to fine-tune aim, keys 1–5 to select an element, and Space to shoot. Aim above the target to account for drop and lead into the crosswind.

Aim directly at the opposing archer. Normal hits deal 10 HP to the head, 7 to the body, and 4 to a limb. Each player's Normal-hit count unlocks Storm and Water at 2 hits, Ice and Fire at 3, and Thunder at 4. Misses and elemental shots leave your hit count unchanged until your second elemental shot. Earned unlocks stay available until you fire your second elemental shot.

Normal arrows are available in every quiver. Each player may fire two different unlocked elemental arrows before counting Normal hits from zero to earn them again. Direct-hit damage ranks Thunder, Ice, Fire, Water, Storm, and Normal.

Hold the left or right arrow key while defending, or hold an on-screen dodge button. Online, A/D also moves you. In local play, Player 1 uses A/D and Player 2 uses J/L. Both players can move during an incoming shot, and each faces the arena from their own end.

The opposing archer reacts to hits, and both players can watch the incoming arrow. Fire leaves scorch marks, Thunder produces branching arcs, Storm raises a one-second tornado, Water splashes on impact, and Ice spreads across the stone backstop. The game reduces camera shake and distortion when the browser reports a reduced-motion preference.
