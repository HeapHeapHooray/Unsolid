<p align="center">
  <img src="./assets/Unsolid_logo.png" alt="Unsolid Logo" width="260" />
</p>

<h1 align="center">Unsolid</h1>

<p align="center">
  <strong>Reactivity · Synergy · Universal Machines</strong><br />
  A 3D Three.js + Rapier3D WebAssembly physics sandbox and guided puzzle campaign teaching the essence of computing through Turing-equivalent, domino-centric Rube-Goldberg machines.
</p>

<p align="center">
  <a href="https://unsolid.vercel.app/"><strong>▶ Play Live at unsolid.vercel.app</strong></a>
</p>

---

## Quick Start

Play directly in your browser at **[https://unsolid.vercel.app/](https://unsolid.vercel.app/)**.

To run locally (zero build step and no Node.js required), serve the directory with Python 3:

```bash
python3 -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000).

## Core Mechanisms

Every logical and sequential primitive is built out of visible 3D domino physics — no black-box chips. Standing dominoes remain armed upright until explicitly struck, eliminating floor/baseplate jitter while preserving tactile 3D cascades.

| Category | Mechanism | Role |
| :--- | :--- | :--- |
| **Propagation** | **Standard Domino** | Potential energy & kinetic wave propagation (supports Grid-Snap and Free-Mode **Domino Brush**) |
| **Propagation** | **Hinged Domino** | One-way excitable diode domino with iron backstop; swings forward and resets upright for clocks & loops |
| **Propagation** | **Y-Splitter / Merge** | 1-to-2 signal fan-out forward, or 2-to-1 Boolean **OR** merge when rotated 180° (toggleable to **Hinged / Auto-Reset**) |
| **Propagation** | **3D Overpass Bridge** | 5-step arched overpass carrying one domino track cleanly above a perpendicular track (toggleable to **Hinged / Auto-Reset**) |
| **Logic & Synergy** | **Blocker Arm (NOT / Inhibit)** | Side `STOP` wave sweeps the bridge tile laterally and locks a guard bar across the track (toggleable to **Hinged / Auto-Reset**) |
| **Logic & Synergy** | **Dual-Latch Gate (AND)** | Timing-tolerant twin-pin brass hammer release — fires only when both `A` and `B` unlock (toggleable to **Hinged / Auto-Reset**) |
| **State & Universality** | **Memory Rocker** | 1-bit read/write latch (`SET →1`, `RESET →0`) and conditional marble router (`READ` → `OUT 0` or `OUT 1`) |
| **Rube-Goldberg** | **Marble Chute Relay** | Falling domino pulls a release pin to launch a steel ball down an inclined rail track |
| **Triggers & Sensors** | **Impulse Pusher** | One-shot input pulse generator (can be activated **ON** / deactivated **OFF**, or pulsed manually during Play) |
| **Triggers & Sensors** | **Clock Pusher (`CLK`)** | Periodic pulse generator with configurable clock period and start delay |
| **Triggers & Sensors** | **Goal Bell** | Harmonic brass chime sensor that counts strikes and verifies campaign truth tables |

## Guided Campaign & Sandbox

### 10-Level Campaign (with Automated Truth-Table Verification)
1. **Chapter 1 · Reactivity**: *1.1 First Spark*, *1.2 The Fork*, *1.3 The Overpass*
2. **Chapter 2 · Logic From Motion**: *2.1 Either Way (OR)*, *2.2 The Guard (NOT / Inhibit)*, *2.3 Two Keys (AND)*, *2.4 Half Adder*
3. **Chapter 3 · Rhythm & Universality**: *3.1 The Heartbeat (Clock)*, *3.2 Remembering (1-Bit Latch)*, *3.3 The Halting Machine*

Every level includes an *Essence of Computing* concept card, a Hint, a loadable working **Reference** contraption, and a live **Test Level** truth-table runner.

### Open Sandbox & Showcase Blueprints
Switch to **Sandbox** mode to unlock all mechanisms, export/import machines as JSON blueprints, and inspect or remix 4 built-in showcase contraptions:
- **Rube-Goldberg Marble Cascade**
- **Excitable Domino Oscillator**
- **1-Bit Domino Half-Adder**
- **Turing Toggle Flip-Flop (`0 ↔ 1`)**

## Simulation & Editor Features

- **Speed Controls (`0.5×` – `16×`)**: Inspect collisions in slow motion or fast-forward long circuits (`[` / `]` or `-` / `+`).
- **Preserve Kinetic Energy (`⚡`, optional toggle)**: Off by default on Rapier3D WASM; toggle on (`E`) to boost angular momentum on ultra-long or experimental cascades.
- **Grid Snap vs. Free Mode (`G`)**: Defaults to `0.5`-unit **Grid Snap** (including 45°-constrained Grid Brush) with one-click toggle to smooth **Free Mode** curves.
- **Part Inspector (`V` / Select)**: Click any Pusher, Rocker, Splitter, Bridge, Blocker, AND Gate, or Bell to toggle Active **ON/OFF**, switch One-Shot ↔ Periodic `CLK`, configure timing/labels, toggle **Hinged / Auto-Reset**, rotate, or delete.
- **Procedural Web Audio Foley**: Synthesized wooden clacks, metallic bell chimes, mechanical latch clicks, and marble impacts (`M` to mute).

## Controls

| Input | Action |
| :--- | :--- |
| **Left Click / Drag** | Place part, paint with **Domino Brush**, or drag-erase in **Erase** mode |
| **Right Drag** | Orbit camera |
| **Quick Right Click** | Instantly erase the clicked unlocked part |
| **Middle Drag / Scroll** | Pan / Zoom |
| **Click Pusher (during Play)** | Manually trigger an impulse pulse |
| **Click Pusher (paused)** | Open Part Inspector to deactivate/activate (`ON`/`OFF`) or configure `CLK` |
| **Shift + Click Pusher / Rocker** | Quick-toggle Pusher `ON`/`OFF` or Rocker initial bit `0`/`1` |
| **R / Shift+R** | Rotate placement or selected part ±45° |
| **B** | Toggle Domino Brush |
| **G** | Toggle Grid Snap / Free Mode |
| **V** | Toggle Select / Inspect Tool |
| **X / Delete** | Delete selected part or toggle Erase Tool |
| **Space** | Play / Pause simulation |
| **Backspace** | Reset machine to upright state |
| **[ / ] (or - / +)** | Step simulation speed down / up (`0.5×` – `16×`) |
| **E** | Toggle Preserve Kinetic Energy (`⚡`) |
| **T** | Toggle Top-Down Blueprint View |
| **M** | Mute / Unmute foley audio |
| **Ctrl+Z / Ctrl+Y** | Undo / Redo |
