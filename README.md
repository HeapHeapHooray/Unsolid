# Unsolid

**Unsolid** is a 3D Three.js physics sandbox and guided puzzle campaign that teaches the essence of computing — **reactivity** and **synergy** — through **Turing-equivalent, domino-centric Rube-Goldberg machines**.

## Quick Start

No Node.js or build step required! Serve the folder with Python 3 and open it in any modern browser:

```bash
python3 -m http.server 8000
```

Then visit [http://localhost:8000](http://localhost:8000).

## Core Mechanisms

- **Standard Domino** — Potential energy & kinetic wave propagation (supports click-and-drag **Domino Brush** curves).
- **Hinged Domino** — Excitable spring-hinged domino that resets upright after firing, enabling clocks, loops, and iteration.
- **Y-Splitter / Merge** — Signal fan-out (COPY) forward, or Boolean **OR** merge when rotated 180°.
- **3D Overpass Bridge** — Stepped arch carrying one domino signal cleanly over a perpendicular track.
- **Blocker Arm (NOT / Inhibit)** — Side trigger sweeps away the bridge tile and locks a crimson guard bar across the track.
- **Dual-Latch Gate (AND)** — Twin-pin mechanical hammer release; timing-independent physical **AND**.
- **Memory Rocker (1-Bit Latch & Router)** — Counterweighted seesaw with `SET (→1)`, `RESET (→0)`, and `READ` marble diverter routing to `OUT 0` or `OUT 1`.
- **Marble Chute Relay** — Fast sloped steel-ball relay for long-range Rube-Goldberg cascades.
- **Impulse Pusher & Goal Bell** — Signal generators and resonant harmonic output sensors.

## Controls

| Input | Action |
| :--- | :--- |
| **Left Click / Drag** | Snap-place part or paint curve with **Domino Brush** |
| **Right Drag** | Orbit camera |
| **Middle Drag / Scroll** | Pan / Zoom |
| **Click Pusher (during Play)** | Manually trigger an impulse pulse |
| **Shift + Click Rocker / Pusher (paused)** | Toggle initial bit state (`0`/`1`) or Pusher ON/OFF |
| **R / Shift+R** | Rotate selected part ±45° |
| **B** | Toggle Domino Brush |
| **X** | Toggle Erase Tool |
| **Space** | Play / Pause |
| **Backspace** | Reset machine to upright state |
| **T** | Toggle Top-Down Blueprint View |
| **M** | Mute / Unmute procedural Web Audio foley |
| **Ctrl+Z / Ctrl+Y** | Undo / Redo |
