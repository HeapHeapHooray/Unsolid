import { getCircuitPartDef, getPinLocalPos } from './CircuitDefs.js';

const GRID_STEP = 20;
const PIN_HIT_RADIUS = 13;

/**
 * Interactive 2D drafting-studio Logic Circuit Schematic Canvas Editor.
 * Supports placing gates, dragging nodes, drawing wires with fan-out,
 * toggling INPUT switches & RAM cells live, panning/zooming, and animated high signals.
 */
export class CircuitEditor {
  constructor(canvas, engine, audioEngine) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.engine = engine;
    this.audio = audioEngine;

    this.panX = 120;
    this.panY = 80;
    this.zoom = 1.0;

    this.placeType = null; // When non-null, clicking empty canvas drops this gate
    this.selectedNodeId = null;
    this.selectedWireId = null;
    this.hoveredPin = null; // { nodeId, kind: 'in'|'out', pinId, x, y }

    // Drag states
    this.draggingNode = null; // { node, offsetX, offsetY, moved }
    this.wiringFrom = null;   // { nodeId, pinId, x, y }
    this.pointerWorld = { x: 0, y: 0 };
    this.isPanning = false;
    this.panStart = { x: 0, y: 0, panX: 0, panY: 0 };

    this.animPhase = 0;
    this.onStateChange = null;
    this.onNotify = null;

    this._bindEvents();
    this.resize();
  }

  setPlaceType(type) {
    this.placeType = type;
    this.canvas.classList.toggle('placing', Boolean(type));
    this.onStateChange?.();
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    this.canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.viewW = rect.width;
    this.viewH = rect.height;
  }

  fitView() {
    this.resize();
    if (this.engine.nodes.length === 0) {
      this.zoom = 1;
      this.panX = this.viewW * 0.15;
      this.panY = this.viewH * 0.15;
      return;
    }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const n of this.engine.nodes) {
      const def = getCircuitPartDef(n.type);
      const hw = (def?.width || 80) / 2 + 40;
      const hh = (def?.height || 50) / 2 + 40;
      minX = Math.min(minX, n.x - hw);
      maxX = Math.max(maxX, n.x + hw);
      minY = Math.min(minY, n.y - hh);
      maxY = Math.max(maxY, n.y + hh);
    }
    // Account for left/right floating HUD sidebars
    const usableW = Math.max(260, this.viewW - 620);
    const usableH = Math.max(220, this.viewH - 170);
    const z = Math.min(1.3, Math.max(0.55, Math.min(usableW / (maxX - minX), usableH / (maxY - minY))));
    this.zoom = z;
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    this.panX = this.viewW / 2 - cx * z;
    this.panY = this.viewH / 2 - cy * z;
  }

  screenToWorld(sx, sy) {
    return {
      x: (sx - this.panX) / this.zoom,
      y: (sy - this.panY) / this.zoom,
    };
  }

  _snap(v) {
    return Math.round(v / GRID_STEP) * GRID_STEP;
  }

  _getPinWorld(node, kind, pinId) {
    const def = getCircuitPartDef(node.type);
    if (!def) return null;
    const list = kind === 'in' ? def.inputs : def.outputs;
    const idx = list.findIndex((p) => p.id === pinId);
    if (idx === -1) return null;
    const lp = getPinLocalPos(def, kind, idx);
    return { x: node.x + lp.x, y: node.y + lp.y };
  }

  _findPinAt(wx, wy) {
    for (let i = this.engine.nodes.length - 1; i >= 0; i--) {
      const n = this.engine.nodes[i];
      const def = getCircuitPartDef(n.type);
      if (!def) continue;
      for (const kind of ['out', 'in']) {
        const list = kind === 'in' ? def.inputs : def.outputs;
        for (let p = 0; p < list.length; p++) {
          const lp = getPinLocalPos(def, kind, p);
          const px = n.x + lp.x;
          const py = n.y + lp.y;
          if (Math.hypot(wx - px, wy - py) <= PIN_HIT_RADIUS / this.zoom) {
            return { nodeId: n.id, kind, pinId: list[p].id, x: px, y: py };
          }
        }
      }
    }
    return null;
  }

  _findNodeAt(wx, wy) {
    for (let i = this.engine.nodes.length - 1; i >= 0; i--) {
      const n = this.engine.nodes[i];
      const def = getCircuitPartDef(n.type);
      if (!def) continue;
      if (
        wx >= n.x - def.width / 2 &&
        wx <= n.x + def.width / 2 &&
        wy >= n.y - def.height / 2 &&
        wy <= n.y + def.height / 2
      ) {
        return n;
      }
    }
    return null;
  }

  _findRamCellAt(node, wx, wy) {
    if (node.type !== 'RAM') return -1;
    const cellW = 20;
    const cellH = 22;
    const gap = 4;
    const totalW = 4 * cellW + 3 * gap;
    const startX = node.x - totalW / 2 + 8;
    const startY = node.y + 8;
    for (let i = 0; i < 4; i++) {
      const cx = startX + i * (cellW + gap);
      if (wx >= cx && wx <= cx + cellW && wy >= startY && wy <= startY + cellH) {
        return i;
      }
    }
    return -1;
  }

  _findWireAt(wx, wy) {
    const threshold = 9 / this.zoom;
    for (const w of this.engine.wires) {
      const n1 = this.engine.nodes.find((n) => n.id === w.fromNode);
      const n2 = this.engine.nodes.find((n) => n.id === w.toNode);
      if (!n1 || !n2) continue;
      const p1 = this._getPinWorld(n1, 'out', w.fromPin);
      const p2 = this._getPinWorld(n2, 'in', w.toPin);
      if (!p1 || !p2) continue;

      const cpOffset = Math.max(40, Math.abs(p2.x - p1.x) * 0.45);
      const c1x = p1.x + cpOffset;
      const c1y = p1.y;
      const c2x = p2.x - cpOffset;
      const c2y = p2.y;

      for (let s = 0; s <= 24; s++) {
        const t = s / 24;
        const u = 1 - t;
        const bx = u * u * u * p1.x + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * p2.x;
        const by = u * u * u * p1.y + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * p2.y;
        if (Math.hypot(wx - bx, wy - by) <= threshold) {
          return w;
        }
      }
    }
    return null;
  }

  deleteSelected() {
    if (this.selectedNodeId) {
      this.engine.removeNode(this.selectedNodeId);
      this.selectedNodeId = null;
      this.audio?.playDelete();
      this.onStateChange?.();
      return true;
    }
    if (this.selectedWireId) {
      this.engine.removeWire(this.selectedWireId);
      this.selectedWireId = null;
      this.audio?.playDelete();
      this.onStateChange?.();
      return true;
    }
    return false;
  }

  _bindEvents() {
    window.addEventListener('resize', () => this.resize());
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const before = this.screenToWorld(sx, sy);
      const factor = e.deltaY < 0 ? 1.1 : 0.91;
      this.zoom = Math.min(2.2, Math.max(0.4, this.zoom * factor));
      this.panX = sx - before.x * this.zoom;
      this.panY = sy - before.y * this.zoom;
    }, { passive: false });

    this.canvas.addEventListener('pointerdown', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const w = this.screenToWorld(sx, sy);
      this.pointerWorld = w;

      // Middle click or Right-drag pans; quick Right-click deletes node/wire!
      if (e.button === 1 || e.button === 2) {
        if (e.button === 2) {
          const hitNode = this._findNodeAt(w.x, w.y);
          if (hitNode) {
            this.engine.removeNode(hitNode.id);
            if (this.selectedNodeId === hitNode.id) this.selectedNodeId = null;
            this.audio?.playDelete();
            this.onStateChange?.();
            return;
          }
          const hitWire = this._findWireAt(w.x, w.y);
          if (hitWire) {
            this.engine.removeWire(hitWire.id);
            if (this.selectedWireId === hitWire.id) this.selectedWireId = null;
            this.audio?.playDelete();
            this.onStateChange?.();
            return;
          }
        }
        this.isPanning = true;
        this.panStart = { x: sx, y: sy, panX: this.panX, panY: this.panY };
        return;
      }

      if (e.button !== 0) return;

      // 1. Check pin click to start wiring
      const pin = this._findPinAt(w.x, w.y);
      if (pin) {
        if (pin.kind === 'out') {
          this.wiringFrom = pin;
        } else {
          // Clicking an input pin disconnects existing wire if not wiring
          const existing = this.engine.wires.find((wr) => wr.toNode === pin.nodeId && wr.toPin === pin.pinId);
          if (existing) {
            this.engine.removeWire(existing.id);
            this.audio?.playDelete();
          }
        }
        return;
      }

      // 2. Check node click (drag, toggle INPUT, toggle RAM cell)
      const hitNode = this._findNodeAt(w.x, w.y);
      if (hitNode) {
        this.selectedNodeId = hitNode.id;
        this.selectedWireId = null;
        this.draggingNode = {
          node: hitNode,
          offsetX: w.x - hitNode.x,
          offsetY: w.y - hitNode.y,
          startX: w.x,
          startY: w.y,
          moved: false,
        };
        this.onStateChange?.();
        return;
      }

      // 3. Place new component if one is selected in palette
      if (this.placeType) {
        const added = this.engine.addNode(this.placeType, this._snap(w.x), this._snap(w.y));
        if (added) {
          this.selectedNodeId = added.id;
          this.selectedWireId = null;
          this.audio?.playPlace();
          this.onStateChange?.();
        }
        return;
      }

      // 4. Select wire or deselect
      const hitWire = this._findWireAt(w.x, w.y);
      this.selectedNodeId = null;
      this.selectedWireId = hitWire ? hitWire.id : null;
      this.onStateChange?.();
    });

    window.addEventListener('pointermove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (this.isPanning) {
        this.panX = this.panStart.panX + (sx - this.panStart.x);
        this.panY = this.panStart.panY + (sy - this.panStart.y);
        return;
      }

      const w = this.screenToWorld(sx, sy);
      this.pointerWorld = w;

      if (this.draggingNode) {
        if (Math.hypot(w.x - this.draggingNode.startX, w.y - this.draggingNode.startY) > 5) {
          this.draggingNode.moved = true;
        }
        if (this.draggingNode.moved) {
          this.draggingNode.node.x = this._snap(w.x - this.draggingNode.offsetX);
          this.draggingNode.node.y = this._snap(w.y - this.draggingNode.offsetY);
        }
        return;
      }

      this.hoveredPin = this._findPinAt(w.x, w.y);
    });

    window.addEventListener('pointerup', (e) => {
      if (this.isPanning) {
        this.isPanning = false;
        return;
      }

      if (this.wiringFrom) {
        const rect = this.canvas.getBoundingClientRect();
        const w = this.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
        const pin = this._findPinAt(w.x, w.y);
        if (pin && pin.kind === 'in' && pin.nodeId !== this.wiringFrom.nodeId) {
          this.engine.addWire(this.wiringFrom.nodeId, this.wiringFrom.pinId, pin.nodeId, pin.pinId);
          this.audio?.playPlace();
        }
        this.wiringFrom = null;
        return;
      }

      if (this.draggingNode) {
        const { node, moved } = this.draggingNode;
        this.draggingNode = null;
        if (!moved) {
          const rect = this.canvas.getBoundingClientRect();
          const w = this.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
          if (node.type === 'INPUT') {
            this.engine.toggleInput(node.id);
            this.audio?.playLatchClick(node.state.value);
          } else if (node.type === 'RAM') {
            const cell = this._findRamCellAt(node, w.x, w.y);
            if (cell >= 0) {
              this.engine.toggleRamCell(node.id, cell);
              this.audio?.playLatchClick(node.state.mem[cell]);
            }
          }
        }
      }
    });
  }

  render(dt) {
    this.animPhase = (this.animPhase + dt * 45) % 1000;
    const ctx = this.ctx;
    const w = this.viewW || this.canvas.width;
    const h = this.viewH || this.canvas.height;

    // Warm drafting-paper background
    ctx.fillStyle = '#efe7da';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(this.panX, this.panY);
    ctx.scale(this.zoom, this.zoom);

    this._drawGrid(ctx, w, h);
    this._drawWires(ctx);
    this._drawPendingWire(ctx);
    this._drawNodes(ctx);
    this._drawPlaceGhost(ctx);

    ctx.restore();
  }

  _drawPlaceGhost(ctx) {
    if (!this.placeType || this.draggingNode || this.wiringFrom || this.isPanning) return;
    const def = getCircuitPartDef(this.placeType);
    if (!def) return;
    const gx = this._snap(this.pointerWorld.x);
    const gy = this._snap(this.pointerWorld.y);

    ctx.save();
    ctx.translate(gx, gy);
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = def.color;
    ctx.strokeStyle = '#1c1611';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.roundRect(-def.width / 2, -def.height / 2, def.width, def.height, 8);
    ctx.fill();
    ctx.stroke();
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(def.short, 0, 0);
    ctx.restore();
  }

  _drawGrid(ctx, viewW, viewH) {
    const minX = Math.floor((-this.panX / this.zoom) / GRID_STEP) * GRID_STEP - GRID_STEP;
    const maxX = Math.ceil(((viewW - this.panX) / this.zoom) / GRID_STEP) * GRID_STEP + GRID_STEP;
    const minY = Math.floor((-this.panY / this.zoom) / GRID_STEP) * GRID_STEP - GRID_STEP;
    const maxY = Math.ceil(((viewH - this.panY) / this.zoom) / GRID_STEP) * GRID_STEP + GRID_STEP;

    ctx.strokeStyle = 'rgba(105, 86, 65, 0.09)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = minX; x <= maxX; x += GRID_STEP) {
      ctx.moveTo(x, minY);
      ctx.lineTo(x, maxY);
    }
    for (let y = minY; y <= maxY; y += GRID_STEP) {
      ctx.moveTo(minX, y);
      ctx.lineTo(maxX, y);
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(105, 86, 65, 0.17)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    const major = GRID_STEP * 5;
    for (let x = Math.floor(minX / major) * major; x <= maxX; x += major) {
      ctx.moveTo(x, minY);
      ctx.lineTo(x, maxY);
    }
    for (let y = Math.floor(minY / major) * major; y <= maxY; y += major) {
      ctx.moveTo(minX, y);
      ctx.lineTo(maxX, y);
    }
    ctx.stroke();
  }

  _drawWireCurve(ctx, p1, p2, active, selected) {
    const cp = Math.max(42, Math.abs(p2.x - p1.x) * 0.45);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.bezierCurveTo(p1.x + cp, p1.y, p2.x - cp, p2.y, p2.x, p2.y);

    if (selected) {
      ctx.strokeStyle = '#c56a2d';
      ctx.lineWidth = 5;
      ctx.stroke();
    }

    ctx.strokeStyle = active ? '#2a9c5f' : '#857766';
    ctx.lineWidth = active ? 3.4 : 2.3;
    ctx.stroke();

    // Subtle animated energy dashes flowing along active HIGH wires
    if (active) {
      ctx.save();
      ctx.strokeStyle = '#a8f0c6';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 14]);
      ctx.lineDashOffset = -this.animPhase;
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawWires(ctx) {
    for (const w of this.engine.wires) {
      const n1 = this.engine.nodes.find((n) => n.id === w.fromNode);
      const n2 = this.engine.nodes.find((n) => n.id === w.toNode);
      if (!n1 || !n2) continue;
      const p1 = this._getPinWorld(n1, 'out', w.fromPin);
      const p2 = this._getPinWorld(n2, 'in', w.toPin);
      if (!p1 || !p2) continue;
      const val = this.engine.getWireValue(w);
      this._drawWireCurve(ctx, p1, p2, Boolean(val), w.id === this.selectedWireId);
    }
  }

  _drawPendingWire(ctx) {
    if (!this.wiringFrom) return;
    const p1 = { x: this.wiringFrom.x, y: this.wiringFrom.y };
    const p2 = this.hoveredPin && this.hoveredPin.kind === 'in'
      ? { x: this.hoveredPin.x, y: this.hoveredPin.y }
      : this.pointerWorld;
    ctx.save();
    ctx.setLineDash([6, 6]);
    const cp = Math.max(40, Math.abs(p2.x - p1.x) * 0.45);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.bezierCurveTo(p1.x + cp, p1.y, p2.x - cp, p2.y, p2.x, p2.y);
    ctx.strokeStyle = '#c56a2d';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.restore();
  }

  _drawNodes(ctx) {
    for (const n of this.engine.nodes) {
      const def = getCircuitPartDef(n.type);
      if (!def) continue;
      const sig = this.engine.getNodeSignal(n.id);
      const selected = n.id === this.selectedNodeId;

      ctx.save();
      ctx.translate(n.x, n.y);

      const hw = def.width / 2;
      const hh = def.height / 2;

      // Soft drop shadow
      ctx.shadowColor = 'rgba(45, 34, 22, 0.16)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 3;

      this._drawGateBody(ctx, n, def, sig, hw, hh, selected);

      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;

      // Draw pins
      for (let i = 0; i < def.inputs.length; i++) {
        const pin = def.inputs[i];
        const lp = getPinLocalPos(def, 'in', i);
        const high = Boolean(sig.in[pin.id]);
        const hov = this.hoveredPin && this.hoveredPin.nodeId === n.id && this.hoveredPin.kind === 'in' && this.hoveredPin.pinId === pin.id;
        this._drawPin(ctx, lp.x, lp.y, pin.label, 'in', high, hov);
      }
      for (let i = 0; i < def.outputs.length; i++) {
        const pin = def.outputs[i];
        const lp = getPinLocalPos(def, 'out', i);
        const high = Boolean(sig.out[pin.id]);
        const hov = this.hoveredPin && this.hoveredPin.nodeId === n.id && this.hoveredPin.kind === 'out' && this.hoveredPin.pinId === pin.id;
        this._drawPin(ctx, lp.x, lp.y, pin.label, 'out', high, hov);
      }

      ctx.restore();
    }
  }

  _drawGateBody(ctx, n, def, sig, hw, hh, selected) {
    const strokeCol = selected ? '#c56a2d' : '#3a3026';
    const strokeW = selected ? 2.8 : 1.9;

    if (n.type === 'INPUT') {
      const on = Boolean(n.state.value);
      ctx.fillStyle = on ? '#d97630' : '#fbf7f0';
      ctx.beginPath();
      ctx.roundRect(-hw, -hh, def.width, def.height, 10);
      ctx.fill();
      ctx.lineWidth = strokeW;
      ctx.strokeStyle = strokeCol;
      ctx.stroke();

      ctx.shadowColor = 'transparent';
      ctx.fillStyle = on ? '#ffffff' : '#272019';
      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${n.label}: ${on ? '1' : '0'}`, 0, 0);
      return;
    }

    if (n.type === 'OUTPUT') {
      const on = Boolean(n.state.value);
      ctx.fillStyle = on ? '#2b9c5e' : '#fbf7f0';
      ctx.beginPath();
      ctx.roundRect(-hw, -hh, def.width, def.height, 22);
      ctx.fill();
      ctx.lineWidth = strokeW;
      ctx.strokeStyle = strokeCol;
      ctx.stroke();

      ctx.shadowColor = 'transparent';
      ctx.fillStyle = on ? '#ffffff' : '#272019';
      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${n.label} ${on ? '●' : '○'}`, 0, 0);
      return;
    }

    // Standard ANSI/IEEE gate silhouettes for AND / NAND / OR / XOR / NOT
    ctx.fillStyle = '#fffdf8';
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = strokeW;

    if (n.type === 'AND' || n.type === 'NAND') {
      const bodyR = n.type === 'NAND' ? hw - 9 : hw;
      ctx.beginPath();
      ctx.moveTo(-hw, -hh);
      ctx.lineTo(0, -hh);
      ctx.arc(0, 0, hh, -Math.PI / 2, Math.PI / 2);
      ctx.lineTo(-hw, hh);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (n.type === 'NAND') {
        ctx.beginPath();
        ctx.arc(bodyR + 2, 0, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else if (n.type === 'OR' || n.type === 'XOR') {
      const shift = n.type === 'XOR' ? 6 : 0;
      ctx.beginPath();
      ctx.moveTo(-hw + shift, -hh);
      ctx.quadraticCurveTo(4, -hh, hw, 0);
      ctx.quadraticCurveTo(4, hh, -hw + shift, hh);
      ctx.quadraticCurveTo(-hw + shift + 16, 0, -hw + shift, -hh);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (n.type === 'XOR') {
        ctx.beginPath();
        ctx.moveTo(-hw, -hh);
        ctx.quadraticCurveTo(-hw + 16, 0, -hw, hh);
        ctx.stroke();
      }
    } else if (n.type === 'NOT') {
      ctx.beginPath();
      ctx.moveTo(-hw, -hh);
      ctx.lineTo(hw - 12, 0);
      ctx.lineTo(-hw, hh);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(hw - 6, 0, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (n.type === 'MUX' || n.type === 'DEMUX') {
      // Classic trapezoid symbol!
      ctx.beginPath();
      if (n.type === 'MUX') {
        ctx.moveTo(-hw, -hh);
        ctx.lineTo(hw, -hh + 14);
        ctx.lineTo(hw, hh - 14);
        ctx.lineTo(-hw, hh);
      } else {
        ctx.moveTo(-hw, -hh + 14);
        ctx.lineTo(hw, -hh);
        ctx.lineTo(hw, hh);
        ctx.lineTo(-hw, hh - 14);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // IC Chip package (SR_LATCH & RAM)
      ctx.beginPath();
      ctx.roundRect(-hw, -hh, def.width, def.height, 8);
      ctx.fill();
      ctx.stroke();

      // Colored header strip on IC packages
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.roundRect(-hw + 1, -hh + 1, def.width - 2, 22, [7, 7, 0, 0]);
      ctx.fill();
    }

    ctx.shadowColor = 'transparent';

    // Labels & internal readouts
    if (n.type === 'RAM') {
      ctx.fillStyle = '#fff';
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('RAM 4×1', 0, -hh + 12);

      // Draw interactive 4-bit memory cell strip [b0 b1 b2 b3]
      const mem = n.state.mem || [0, 0, 0, 0];
      const activeAddr = n.state.addr || 0;
      const cellW = 20;
      const cellH = 22;
      const gap = 4;
      const totalW = 4 * cellW + 3 * gap;
      const startX = -totalW / 2 + 8;
      const startY = 8;

      ctx.fillStyle = '#695b4d';
      ctx.font = '600 9.5px "JetBrains Mono", monospace';
      ctx.fillText(`ADDR ${activeAddr.toString(2).padStart(2, '0')} (click bits)`, 8, -4);

      for (let i = 0; i < 4; i++) {
        const cx = startX + i * (cellW + gap);
        const isSel = i === activeAddr;
        const bit = mem[i] ? 1 : 0;
        ctx.fillStyle = bit ? '#2a9c5f' : '#ebe3d5';
        ctx.strokeStyle = isSel ? '#c56a2d' : '#8c7d6b';
        ctx.lineWidth = isSel ? 2.4 : 1.1;
        ctx.beginPath();
        ctx.roundRect(cx, startY, cellW, cellH, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = bit ? '#fff' : '#272019';
        ctx.font = '700 11px "JetBrains Mono", monospace';
        ctx.fillText(String(bit), cx + cellW / 2, startY + cellH / 2 + 0.5);
      }
    } else if (n.type === 'SR_LATCH') {
      ctx.fillStyle = '#fff';
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SR LATCH', 0, -hh + 12);

      const q = n.state.q ? 1 : 0;
      ctx.fillStyle = q ? '#2a9c5f' : '#695b4d';
      ctx.font = '700 14px "JetBrains Mono", monospace';
      ctx.fillText(`Q=${q}`, 0, 10);
    } else {
      ctx.fillStyle = def.color;
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const xOff = n.type === 'NOT' ? -10 : 0;
      ctx.fillText(def.short, xOff, 0);
    }
  }

  _drawPin(ctx, x, y, label, kind, high, hovered) {
    ctx.beginPath();
    ctx.arc(x, y, hovered ? 7 : 5, 0, Math.PI * 2);
    ctx.fillStyle = hovered ? '#c56a2d' : (high ? '#2a9c5f' : '#fffdf8');
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = high ? '#1e6e43' : '#3a3026';
    ctx.stroke();

    if (label) {
      ctx.fillStyle = '#5c4e3f';
      ctx.font = '600 9.5px "JetBrains Mono", monospace';
      ctx.textBaseline = 'middle';
      ctx.textAlign = kind === 'in' ? 'left' : 'right';
      ctx.fillText(label, kind === 'in' ? x + 9 : x - 9, y);
    }
  }
}
