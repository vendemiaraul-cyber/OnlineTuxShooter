# Tux Shooter: Maps

A fan-made 3D arena shooter with open source mascots, alone against the CPU or online with friends (up to 9 players in a room). It isn't made or approved by any of the projects it borrows from.

- `game/`: the game. Plain JavaScript modules and three.js, no build step.
- `rooms/`: **WebGocket rooms**, the room server, in Go with the standard library only.

## How online works

One player opens a room and gets a 4-letter code. The Go server introduces the others, then the browsers connect **directly, over UDP** (WebRTC data channels), split the way WebGocket does it:

- **Lite** carries positions 30 times a second. Late packets are thrown away.
- **Pro** carries what has to arrive: kills, shots, sounds.

If a direct line is not possible or breaks, both go through the Go server by WebSocket. The player who opened the room runs the match, and the CPU plays every free fighter. Nothing is stored. Players connected directly can see each other's IP address.

This is not the original WebGocket (QUIC from a server), because that needs a machine that accepts UDP.

The game is a static site on Vercel. The room server runs as one copy on Render, because a room lives in one server's memory. `SITES` lists the web addresses that may use it.

## Try it at home

    cd rooms && go build -o rooms-server . && SITE=../game PORT=8080 ./rooms-server

Then open http://localhost:8080.

## Licence and credits

Own code: GNU GPL 3 or later (see `LICENSE`). Written by Claude for BelgiumPegman, who came up with the game and WebGocket.

Characters, maps, models, sounds, Freedoom and the small Linux belong to their authors, each under its own free licence. The full list is behind **Credits** in the game, in `game/LICENSES.txt` and in `game/chill/LICENSES-CHILL.txt`: Larry Ewing and Julian "XGhost" Schönbächler (Tux), Tyson Tan for KDE and Krita (Konqi, Katie, Kiki), Vic Wang (Kiki's look), Karen Rustad Tölva and RayMarch (Ferris), Renee French, Justin Ribeiro, David and Takao Sumitomo (Gopher), Google (Android robot), ZAQraven and Etienne Suvasa (GNU), MiniBjorn and STKRudy85 for SuperTuxKart (Puffy, of OpenBSD), JunglePenguin, samuncle, vlj and Totoplus62 for SuperTuxKart (Xue, the Xfce mouse), Joe Palrang, Sun and OpenJDK (Duke), the SuperTuxKart, SuperTux, LibreQuake and Freedoom teams, and more.
