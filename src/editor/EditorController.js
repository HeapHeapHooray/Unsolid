import * as THREE from 'three';
import { BOARD_WIDTH, BOARD_DEPTH } from '../engine/SceneManager.js';
import { DOMINO_SPACING, createArrowChevron } from '../parts/PartUtils.js';
import { getPartDef } from '../parts/PartRegistry.js';
import { generatePartId } from './Serializer.js';

const FOOTPRINTS = {
  domino: { w: 0.44, h: 1.0, d: 0.17 },
  hinged_domino: { w: 0.56, h: 1.0, d: 0.42 },
  splitter: { w: 1.72, h: 0.9, d: 1.72 },
  bridge: { w: 0.88, h: 1.45, d: 4.95 },
  blocker: { w: 2.3, h: 0.95, d: 2.1 },
  and_gate: { w: 2.3, h: 1.35, d: 2.2 },
  rocker: { w: 2.8, h: 1.15, d: 2.6 },
  marble_chute: { w: 0.72, h: 1.35, d: 4.15 },
  pusher: { w: 0.82, h: 0.72, d: 1.15 },
  clock_pusher: { w: 0.82, h: 0.78, d: 1.15 },
  bell: { w: 0.96, h: 1.38, d: 0.96 },
};

function isPusherType(type) {
  return type === 'pusher' || type === 'clock_pusher';
}

export class EditorController {
  constructor(sceneManager, runner, audioEngine) {
    this.sceneManager = sceneManager;
    this.runner = runner;
    this.audio = audioEngine;

    this.selectedType = 'domino';
    this.tool = 'place'; // 'place' | 'brush' | 'select' | 'erase'
    this.snapToGrid = true; // Snap-to-grid by default (toggleable to Free Mode!)
    this.rotation = 0;
    this.allowedTypes = null; // null = all parts allowed (Sandbox)
    this.selectedPartId = null;

    this.undoStack = [];
    this.redoStack = [];
    this.maxHistory = 60;

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    this.isBrushing = false;
    this.isErasingDrag = false;
    this.eraseDragPushed = false;
    this.brushPoints = [];
    this.brushPreviewGroup = new THREE.Group();
    this.sceneManager.overlayGroup.add(this.brushPreviewGroup);

    // Track right-click vs right-drag so quick RMB click erases without breaking OrbitControls
    this._rmbDownPos = null;

    // Ghost preview for Snap Place / Brush
    this.ghostGroup = new THREE.Group();
    this.ghostGroup.visible = false;
    this.sceneManager.overlayGroup.add(this.ghostGroup);
    this._rebuildGhost();

    // Hover & selection highlight rings on the workbench
    this.hoverRing = this._makeRing('#d93b3b', 0.65);
    this.hoverRing.visible = false;
    this.selectRing = this._makeRing('#e09b2d', 0.85);
    this.selectRing.visible = false;
    this.sceneManager.overlayGroup.add(this.hoverRing, this.selectRing);

    this.onStateChange = null;
    this.onSelectionChange = null;
    this.onNotify = null;

    this._bindEvents();
  }

  _makeRing(color, opacity) {
    const geo = new THREE.RingGeometry(0.46, 0.62, 32);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.035;
    return mesh;
  }

  _positionRingOnPart(ring, part) {
    if (!part) {
      ring.visible = false;
      return;
    }
    const fp = FOOTPRINTS[part.type] || { w: 0.7, d: 0.7 };
    const radius = Math.max(fp.w, fp.d) * 0.62;
    ring.scale.set(radius / 0.54, radius / 0.54, 1);
    ring.position.set(part.x, 0.04, part.z);
    ring.visible = true;
  }

  _bindEvents() {
    const dom = this.sceneManager.renderer.domElement;
    dom.addEventListener('pointermove', (e) => this._onPointerMove(e));
    dom.addEventListener('pointerdown', (e) => this._onPointerDown(e));
    window.addEventListener('pointerup', (e) => this._onPointerUp(e));
    dom.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  setAllowedTypes(types) {
    this.allowedTypes = types ? new Set(types) : null;
    if (this.allowedTypes && !this.allowedTypes.has(this.selectedType)) {
      this.selectedType = [...this.allowedTypes][0] || 'domino';
      this._rebuildGhost();
    }
  }

  setSelectedType(type) {
    if (this.allowedTypes && !this.allowedTypes.has(type)) return false;
    this.selectedType = type;
    if (this.tool === 'erase' || this.tool === 'select') this.tool = 'place';
    const def = getPartDef(type);
    if (this.tool === 'brush' && !def?.brushable) {
      this.tool = 'place';
    }
    this._rebuildGhost();
    this.onStateChange?.();
    return true;
  }

  setTool(tool) {
    if (tool === 'brush') {
      const def = getPartDef(this.selectedType);
      if (!def?.brushable) {
        this.selectedType =
          this.allowedTypes?.has('hinged_domino') && !this.allowedTypes?.has('domino')
            ? 'hinged_domino'
            : 'domino';
      }
    }
    this.tool = tool;
    this.hoverRing.visible = false;
    const vp = this.sceneManager.container;
    if (vp) {
      vp.classList.toggle('tool-erase', tool === 'erase');
      vp.classList.toggle('tool-select', tool === 'select');
    }
    this._rebuildGhost();
    this.onStateChange?.();
  }

  setSnapToGrid(enabled) {
    this.snapToGrid = Boolean(enabled);
    this.onStateChange?.();
    return this.snapToGrid;
  }

  toggleSnapToGrid() {
    return this.setSnapToGrid(!this.snapToGrid);
  }

  selectPart(partId) {
    const part = partId ? this.runner.getBlueprint().find((p) => p.id === partId) || null : null;
    this.selectedPartId = part ? part.id : null;
    this._positionRingOnPart(this.selectRing, part);
    this.onSelectionChange?.(part);
    return part;
  }

  getSelectedPart() {
    if (!this.selectedPartId) return null;
    return this.runner.getBlueprint().find((p) => p.id === this.selectedPartId) || null;
  }

  updatePartProps(partId, propPatch, { allowWhenLocked = false } = {}) {
    const bp = this.runner.getBlueprint();
    const target = bp.find((p) => p.id === partId);
    if (!target) return null;
    if (target.locked && !allowWhenLocked) {
      this.onNotify?.('Fixed level fixture cannot be modified');
      return null;
    }
    this._pushHistory();
    target.props = { ...(target.props || {}), ...propPatch };
    this.runner.reset();
    this._positionRingOnPart(this.selectRing, target);
    this.onSelectionChange?.(target);
    this.onStateChange?.();
    return target;
  }

  rotateSelectedPart(delta = Math.PI / 4) {
    const target = this.getSelectedPart();
    if (!target) return false;
    if (target.locked) {
      this.onNotify?.('Fixed level fixture cannot be rotated');
      return false;
    }
    this._pushHistory();
    target.rotation = (target.rotation + delta) % (Math.PI * 2);
    this.runner.reset();
    this._positionRingOnPart(this.selectRing, target);
    this.audio?.playPlace();
    this.onSelectionChange?.(target);
    this.onStateChange?.();
    return true;
  }

  deletePartById(partId, { pushUndo = true } = {}) {
    if (!partId) return false;
    const target = this.runner.getBlueprint().find((p) => p.id === partId);
    if (!target) return false;
    if (target.locked) {
      this.onNotify?.('Fixed level fixture cannot be erased');
      return false;
    }
    if (pushUndo) this._pushHistory();
    this.runner.removePartById(partId);
    if (this.selectedPartId === partId) {
      this.selectPart(null);
    }
    this.hoverRing.visible = false;
    this.audio?.playDelete();
    this.onStateChange?.();
    return true;
  }

  deleteSelectedPart() {
    if (!this.selectedPartId) return false;
    return this.deletePartById(this.selectedPartId);
  }

  rotate(delta = Math.PI / 4) {
    if (this.tool === 'select' && this.selectedPartId) {
      this.rotateSelectedPart(delta);
      return;
    }
    this.rotation = (this.rotation + delta) % (Math.PI * 2);
    this.ghostGroup.rotation.y = this.rotation;
    this.onStateChange?.();
  }

  clearHistory() {
    this.undoStack = [];
    this.redoStack = [];
    this.selectPart(null);
  }

  _pushHistory() {
    const snapshot = this.runner.getBlueprint().map((p) => ({
      ...p,
      props: p.props ? { ...p.props } : {},
    }));
    this.undoStack.push(snapshot);
    if (this.undoStack.length > this.maxHistory) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  undo() {
    if (this.undoStack.length === 0) return;
    const current = this.runner.getBlueprint().map((p) => ({
      ...p,
      props: p.props ? { ...p.props } : {},
    }));
    this.redoStack.push(current);
    const prev = this.undoStack.pop();
    this.runner.setBlueprint(prev);
    this.selectPart(this.selectedPartId);
    this.audio?.playDelete();
    this.onStateChange?.();
  }

  redo() {
    if (this.redoStack.length === 0) return;
    const current = this.runner.getBlueprint().map((p) => ({
      ...p,
      props: p.props ? { ...p.props } : {},
    }));
    this.undoStack.push(current);
    const next = this.redoStack.pop();
    this.runner.setBlueprint(next);
    this.selectPart(this.selectedPartId);
    this.audio?.playPlace();
    this.onStateChange?.();
  }

  _rebuildGhost() {
    while (this.ghostGroup.children.length > 0) {
      this.ghostGroup.remove(this.ghostGroup.children[0]);
    }
    if (this.tool === 'erase' || this.tool === 'select') {
      this.ghostGroup.visible = false;
      return;
    }

    const fp = FOOTPRINTS[this.selectedType] || { w: 0.6, h: 1.0, d: 0.6 };
    const def = getPartDef(this.selectedType);
    const color = def?.swatch || '#c56a2d';

    const boxGeo = new THREE.BoxGeometry(fp.w, fp.h, fp.d);
    const mat = new THREE.MeshStandardMaterial({
      color,
      transparent: true,
      opacity: 0.42,
      roughness: 0.4,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(boxGeo, mat);
    mesh.position.y = fp.h / 2;
    this.ghostGroup.add(mesh);

    const edges = new THREE.EdgesGeometry(boxGeo);
    const line = new THREE.LineSegments(
      edges,
      new THREE.LineBasicMaterial({ color: '#c56a2d', transparent: true, opacity: 0.85 })
    );
    line.position.y = fp.h / 2;
    this.ghostGroup.add(line);

    const arrow = createArrowChevron('#c56a2d', 0.85);
    arrow.position.set(0, 0.03, fp.d / 2 + 0.35);
    this.ghostGroup.add(arrow);

    // High-contrast floor target reticle around ghost so placement point stands out clearly
    const ringR = Math.max(fp.w, fp.d) * 0.65 + 0.22;
    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(ringR - 0.04, ringR + 0.09, 32),
      new THREE.MeshBasicMaterial({ color: '#1c1611', transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false })
    );
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.022;
    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(ringR - 0.02, ringR + 0.05, 32),
      new THREE.MeshBasicMaterial({ color: '#ff7a24', transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false })
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.028;
    this.ghostGroup.add(outerRing, innerRing);

    this.ghostGroup.rotation.y = this.rotation;
  }

  _updatePointer(e) {
    const rect = this.sceneManager.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.sceneManager.camera);
  }

  _hitGround() {
    const pt = new THREE.Vector3();
    const ok = this.raycaster.ray.intersectPlane(this.groundPlane, pt);
    if (!ok) return null;
    const halfW = BOARD_WIDTH / 2 - 0.8;
    const halfD = BOARD_DEPTH / 2 - 0.8;
    if (Math.abs(pt.x) > halfW || Math.abs(pt.z) > halfD) return null;
    return pt;
  }

  /**
   * Finds the hovered/clicked part using 3D mesh + InstancedMesh raycasting
   * PLUS a fast ground-proximity fallback so thin dominoes are never missed!
   */
  _hitPartId(groundPt = null, maxFallbackDist = 0.48) {
    // Fast ground-plane check on huge scenes avoids raycasting thousands of instanced matrices on mousemove
    const bp = this.runner.getBlueprint();
    const pt = groundPt || this._hitGround();
    if (bp.length > 800) {
      if (!pt) return null;
      let bestId = null;
      let bestDistSq = Math.pow(Math.max(maxFallbackDist, 0.95), 2);
      for (let i = 0; i < bp.length; i++) {
        const p = bp[i];
        const dx = p.x - pt.x;
        const dz = p.z - pt.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestId = p.id;
        }
      }
      return bestId;
    }

    const hits = this.raycaster.intersectObjects(this.sceneManager.machineGroup.children, true);
    for (const hit of hits) {
      if (hit.object.userData?.isDominoBatch && hit.instanceId !== undefined) {
        const partId = hit.object.userData.instanceToPartId?.[hit.instanceId];
        if (partId) return partId;
      }
      if (hit.object.userData?.partId) {
        return hit.object.userData.partId;
      }
    }
    if (!pt) return null;
    let bestId = null;
    let bestDist = maxFallbackDist;
    for (let i = 0; i < bp.length; i++) {
      const p = bp[i];
      const d = Math.hypot(p.x - pt.x, p.z - pt.z);
      if (d < bestDist) {
        bestDist = d;
        bestId = p.id;
      }
    }
    return bestId;
  }

  _snapCoord(v, step = 0.5) {
    return Math.round(v / step) * step;
  }

  _onPointerMove(e) {
    this._updatePointer(e);
    const pt = this._hitGround();

    if (this.isErasingDrag) {
      const hitId = this._hitPartId(pt, 0.52);
      if (hitId) {
        const target = this.runner.getBlueprint().find((p) => p.id === hitId);
        if (target && !target.locked) {
          this.deletePartById(hitId, { pushUndo: !this.eraseDragPushed });
          this.eraseDragPushed = true;
        }
      }
      return;
    }

    if (this.isBrushing && pt) {
      this._appendBrushPoint(pt);
      return;
    }

    // Show crimson target ring in Erase mode, or subtle hover in Select mode
    if (this.tool === 'erase' || this.tool === 'select') {
      this.ghostGroup.visible = false;
      const hoverId = this._hitPartId(pt, 0.5);
      const hoverPart = hoverId ? this.runner.getBlueprint().find((p) => p.id === hoverId) : null;
      if (hoverPart && (this.tool === 'select' || !hoverPart.locked)) {
        this.hoverRing.material.color.set(this.tool === 'erase' ? '#d93b3b' : '#2a8553');
        this._positionRingOnPart(this.hoverRing, hoverPart);
      } else {
        this.hoverRing.visible = false;
      }
      return;
    }

    this.hoverRing.visible = false;

    if (this.runner.running || !pt) {
      this.ghostGroup.visible = false;
      return;
    }

    this.ghostGroup.visible = true;
    if (this.snapToGrid) {
      this.ghostGroup.position.set(this._snapCoord(pt.x, 0.5), 0, this._snapCoord(pt.z, 0.5));
    } else {
      this.ghostGroup.position.set(pt.x, 0, pt.z);
    }
    this.ghostGroup.rotation.y = this.rotation;
  }

  _onPointerDown(e) {
    // Track quick right-click (no drag) for instant erase!
    if (e.button === 2) {
      this._rmbDownPos = { x: e.clientX, y: e.clientY };
      return;
    }

    // Only handle Left-click for editing/interaction
    if (e.button !== 0) return;

    this._updatePointer(e);
    const pt = this._hitGround();
    const clickedId = this._hitPartId(pt, this.tool === 'erase' || this.tool === 'select' ? 0.52 : 0.34);

    // Erase tool: works even if simulation is currently running (auto-resets & erases!), plus supports drag-erase!
    if (this.tool === 'erase') {
      if (this.runner.running) this.runner.reset();
      this.isErasingDrag = true;
      this.eraseDragPushed = false;
      if (clickedId) {
        const deleted = this.deletePartById(clickedId, { pushUndo: true });
        if (deleted) this.eraseDragPushed = true;
      }
      return;
    }

    // During Play mode: allow clicking Pushers to manually fire impulses!
    if (this.runner.running) {
      if (clickedId) {
        const inst = this.runner.getInstanceById(clickedId);
        if (inst && isPusherType(inst.data.type)) {
          inst.triggerPulse();
          this.onNotify?.(`Fired pusher ${inst.data.props?.label || ''}`);
        }
      }
      return;
    }

    // Select / Inspect tool
    if (this.tool === 'select') {
      this.selectPart(clickedId);
      return;
    }

    // Shift+Click quick toggle on Pusher (ON/OFF — works on ALL pushers!) or Rocker (0/1)
    if (e.shiftKey && clickedId) {
      const target = this.runner.getBlueprint().find((p) => p.id === clickedId);
      if (target) {
        if (isPusherType(target.type)) {
          const nextActive = target.props?.active === false ? true : false;
          this.updatePartProps(target.id, { active: nextActive }, { allowWhenLocked: true });
          this.selectPart(target.id);
          this.audio?.playLatchClick(nextActive ? 1 : 0);
          this.onNotify?.(`Pusher ${target.props?.label || ''} → ${nextActive ? 'ON (1)' : 'OFF (0)'}`);
          return;
        }
        if (target.type === 'rocker' && !target.locked) {
          const nextBit = target.props?.initialState ? 0 : 1;
          this.updatePartProps(target.id, { initialState: nextBit });
          this.selectPart(target.id);
          this.audio?.playLatchClick(nextBit);
          this.onNotify?.(`Rocker initial state → ${nextBit}`);
          return;
        }
      }
    }

    // Left-clicking directly on an existing Pusher (or Rocker) while paused opens its Inspector so you can toggle ON/OFF easily!
    if (clickedId && this.tool === 'place') {
      const existing = this.runner.getBlueprint().find((p) => p.id === clickedId);
      if (existing && (isPusherType(existing.type) || existing.type === 'rocker')) {
        this.selectPart(existing.id);
        return;
      }
    }

    if (!pt) return;

    // Domino Brush start
    if (this.tool === 'brush') {
      this.isBrushing = true;
      const startX = this.snapToGrid ? this._snapCoord(pt.x, 0.5) : pt.x;
      const startZ = this.snapToGrid ? this._snapCoord(pt.z, 0.5) : pt.z;
      this.brushPoints = [{ x: startX, z: startZ }];
      this._rebuildBrushPreview();
      return;
    }

    // Place single part (snapped to 0.5 grid or free)
    const sx = this.snapToGrid ? this._snapCoord(pt.x, 0.5) : Number(pt.x.toFixed(3));
    const sz = this.snapToGrid ? this._snapCoord(pt.z, 0.5) : Number(pt.z.toFixed(3));

    this._pushHistory();
    const extraProps = {};
    if (this.selectedType === 'pusher') {
      const count = this.runner.getBlueprint().filter((p) => isPusherType(p.type)).length;
      extraProps.label = String.fromCharCode(65 + (count % 26));
      extraProps.delay = 0.25;
      extraProps.repeatInterval = 0;
      extraProps.active = true;
    } else if (this.selectedType === 'clock_pusher') {
      extraProps.label = 'CLK';
      extraProps.delay = 0.25;
      extraProps.repeatInterval = 3.5;
      extraProps.active = true;
    } else if (this.selectedType === 'bell') {
      const count = this.runner.getBlueprint().filter((p) => p.type === 'bell').length;
      extraProps.label = count === 0 ? 'OUT' : `OUT${count + 1}`;
      extraProps.toneIndex = count;
    }

    const newId = generatePartId(this.selectedType);
    this.runner.addPartData({
      id: newId,
      type: this.selectedType,
      x: sx,
      z: sz,
      rotation: this.rotation,
      locked: false,
      props: extraProps,
    });
    if (
      isPusherType(this.selectedType) ||
      this.selectedType === 'rocker' ||
      this.selectedType === 'splitter' ||
      this.selectedType === 'bridge' ||
      this.selectedType === 'blocker' ||
      this.selectedType === 'and_gate'
    ) {
      this.selectPart(newId);
    }
    this.audio?.playPlace();
    this.onStateChange?.();
  }

  _appendBrushPoint(pt) {
    const last = this.brushPoints[this.brushPoints.length - 1];
    const dx = pt.x - last.x;
    const dz = pt.z - last.z;
    const dist = Math.hypot(dx, dz);

    if (this.snapToGrid) {
      const gridStep = 0.5;
      if (dist < gridStep) return;

      // Quantize drag direction to clean 45-degree grid axes (cardinals land on exact 0.5 grid lines!)
      const qAngle = Math.round(Math.atan2(dx, dz) / (Math.PI / 4)) * (Math.PI / 4);
      const ux = Math.sin(qAngle);
      const uz = Math.cos(qAngle);
      const steps = Math.floor(dist / gridStep);
      for (let i = 1; i <= steps; i++) {
        let nx = last.x + ux * gridStep * i;
        let nz = last.z + uz * gridStep * i;
        // Snap exact cardinal steps cleanly to avoid floating drift
        if (Math.abs(ux) < 0.01) nx = this._snapCoord(nx, 0.5);
        if (Math.abs(uz) < 0.01) nz = this._snapCoord(nz, 0.5);
        this.brushPoints.push({ x: nx, z: nz });
      }
      this._rebuildBrushPreview();
      return;
    }

    // Free-mode smooth curve brush
    if (dist < DOMINO_SPACING) return;
    const steps = Math.floor(dist / DOMINO_SPACING);
    const ux = dx / dist;
    const uz = dz / dist;
    for (let i = 1; i <= steps; i++) {
      this.brushPoints.push({
        x: last.x + ux * DOMINO_SPACING * i,
        z: last.z + uz * DOMINO_SPACING * i,
      });
    }
    this._rebuildBrushPreview();
  }

  _rebuildBrushPreview() {
    while (this.brushPreviewGroup.children.length > 0) {
      this.brushPreviewGroup.remove(this.brushPreviewGroup.children[0]);
    }
    if (this.brushPoints.length === 0) return;

    const geo = new THREE.BoxGeometry(0.42, 1.0, 0.15);
    const color = this.selectedType === 'hinged_domino' ? '#dfa73d' : '#f4e8d2';
    const mat = new THREE.MeshStandardMaterial({
      color,
      transparent: true,
      opacity: 0.58,
      roughness: 0.4,
    });

    for (let i = 0; i < this.brushPoints.length; i++) {
      const cur = this.brushPoints[i];
      let angle = this.rotation;
      if (this.brushPoints.length > 1) {
        const next = this.brushPoints[Math.min(i + 1, this.brushPoints.length - 1)];
        const prev = this.brushPoints[Math.max(i - 1, 0)];
        angle = Math.atan2(next.x - prev.x, next.z - prev.z);
      }
      const m = new THREE.Mesh(geo, mat);
      m.position.set(cur.x, 0.5, cur.z);
      m.rotation.y = angle;
      this.brushPreviewGroup.add(m);
    }
  }

  _onPointerUp(e) {
    // Quick Right-Click (moved < 5px) -> instant erase!
    if (e.button === 2 && this._rmbDownPos) {
      const moved = Math.hypot(e.clientX - this._rmbDownPos.x, e.clientY - this._rmbDownPos.y);
      this._rmbDownPos = null;
      if (moved < 5) {
        this._updatePointer(e);
        const pt = this._hitGround();
        const hitId = this._hitPartId(pt, 0.52);
        if (hitId) {
          if (this.runner.running) this.runner.reset();
          this.deletePartById(hitId, { pushUndo: true });
        }
      }
      return;
    }

    if (this.isErasingDrag) {
      this.isErasingDrag = false;
      this.eraseDragPushed = false;
      return;
    }

    if (!this.isBrushing) return;
    this.isBrushing = false;

    const pts = this.brushPoints;
    this.brushPoints = [];
    this._rebuildBrushPreview();

    if (pts.length === 0) return;

    this._pushHistory();
    const existing = this.runner.getBlueprint();
    const newParts = [...existing];
    let added = 0;

    for (let i = 0; i < pts.length; i++) {
      const cur = pts[i];
      const tooClose = newParts.some((p) => Math.hypot(p.x - cur.x, p.z - cur.z) < 0.36);
      if (tooClose) continue;

      let angle = this.rotation;
      if (pts.length > 1) {
        const next = pts[Math.min(i + 1, pts.length - 1)];
        const prev = pts[Math.max(i - 1, 0)];
        angle = Math.atan2(next.x - prev.x, next.z - prev.z);
      }

      newParts.push({
        id: generatePartId(this.selectedType),
        type: this.selectedType,
        x: cur.x,
        z: cur.z,
        rotation: angle,
        locked: false,
        props: {},
      });
      added += 1;
    }

    if (added > 0) {
      this.runner.setBlueprint(newParts);
      this.audio?.playPlace();
      this.onStateChange?.();
    }
  }
}
