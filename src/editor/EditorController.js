import * as THREE from 'three';
import { BOARD_WIDTH, BOARD_DEPTH } from '../engine/SceneManager.js';
import { DOMINO_SPACING, createArrowChevron } from '../parts/PartUtils.js';
import { getPartDef } from '../parts/PartRegistry.js';
import { generatePartId } from './Serializer.js';

const FOOTPRINTS = {
  domino: { w: 0.44, h: 1.0, d: 0.17 },
  hinged_domino: { w: 0.56, h: 1.0, d: 0.42 },
  splitter: { w: 1.72, h: 0.9, d: 1.72 },
  bridge: { w: 0.88, h: 1.45, d: 4.78 },
  blocker: { w: 2.3, h: 0.95, d: 2.1 },
  and_gate: { w: 2.3, h: 1.35, d: 2.2 },
  rocker: { w: 2.8, h: 1.15, d: 2.6 },
  marble_chute: { w: 0.72, h: 1.35, d: 4.15 },
  pusher: { w: 0.82, h: 0.72, d: 1.15 },
  bell: { w: 0.96, h: 1.38, d: 0.96 },
};

export class EditorController {
  constructor(sceneManager, runner, audioEngine) {
    this.sceneManager = sceneManager;
    this.runner = runner;
    this.audio = audioEngine;

    this.selectedType = 'domino';
    this.tool = 'place'; // 'place' | 'brush' | 'erase'
    this.rotation = 0;
    this.allowedTypes = null; // null = all parts allowed (Sandbox)

    this.undoStack = [];
    this.redoStack = [];
    this.maxHistory = 60;

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    this.isBrushing = false;
    this.brushPoints = [];
    this.brushPreviewGroup = new THREE.Group();
    this.sceneManager.overlayGroup.add(this.brushPreviewGroup);

    this.ghostGroup = new THREE.Group();
    this.ghostGroup.visible = false;
    this.sceneManager.overlayGroup.add(this.ghostGroup);
    this._rebuildGhost();

    this.onStateChange = null;
    this.onNotify = null;

    this._bindEvents();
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
    if (this.tool === 'erase') this.tool = 'place';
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
        this.selectedType = this.allowedTypes?.has('hinged_domino') && !this.allowedTypes?.has('domino')
          ? 'hinged_domino'
          : 'domino';
      }
    }
    this.tool = tool;
    this._rebuildGhost();
    this.onStateChange?.();
  }

  rotate(delta = Math.PI / 4) {
    this.rotation = (this.rotation + delta) % (Math.PI * 2);
    this.ghostGroup.rotation.y = this.rotation;
    this.onStateChange?.();
  }

  clearHistory() {
    this.undoStack = [];
    this.redoStack = [];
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
    this.audio?.playPlace();
    this.onStateChange?.();
  }

  _rebuildGhost() {
    while (this.ghostGroup.children.length > 0) {
      this.ghostGroup.remove(this.ghostGroup.children[0]);
    }
    if (this.tool === 'erase') {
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

    // Subtle crisp outline wireframe
    const edges = new THREE.EdgesGeometry(boxGeo);
    const line = new THREE.LineSegments(
      edges,
      new THREE.LineBasicMaterial({ color: '#c56a2d', transparent: true, opacity: 0.85 })
    );
    line.position.y = fp.h / 2;
    this.ghostGroup.add(line);

    // Forward direction chevron on floor
    const arrow = createArrowChevron('#c56a2d', 0.85);
    arrow.position.set(0, 0.03, fp.d / 2 + 0.35);
    this.ghostGroup.add(arrow);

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

  _hitPartId() {
    const hits = this.raycaster.intersectObjects(this.sceneManager.machineGroup.children, true);
    for (const hit of hits) {
      if (hit.object.userData?.partId) {
        return hit.object.userData.partId;
      }
    }
    return null;
  }

  _snapCoord(v, step = 0.5) {
    return Math.round(v / step) * step;
  }

  _onPointerMove(e) {
    this._updatePointer(e);
    const pt = this._hitGround();

    if (this.isBrushing && pt) {
      this._appendBrushPoint(pt);
      return;
    }

    if (this.runner.running || this.tool === 'erase' || !pt) {
      this.ghostGroup.visible = false;
      return;
    }

    const step = this.tool === 'brush' ? 0.25 : 0.5;
    this.ghostGroup.visible = true;
    this.ghostGroup.position.set(this._snapCoord(pt.x, step), 0, this._snapCoord(pt.z, step));
    this.ghostGroup.rotation.y = this.rotation;
  }

  _onPointerDown(e) {
    // Only handle Left-click for editing/interaction (Right-drag orbits!)
    if (e.button !== 0) return;

    this._updatePointer(e);
    const clickedId = this._hitPartId();

    // During Play mode: allow clicking Pushers to manually fire impulses!
    if (this.runner.running) {
      if (clickedId) {
        const inst = this.runner.getInstanceById(clickedId);
        if (inst?.type === 'pusher') {
          inst.triggerPulse();
          this.onNotify?.(`Fired pusher ${inst.data.props?.label || ''}`);
        }
      }
      return;
    }

    // Shift+Click on an existing Rocker toggles initial state (0/1), or Pusher toggles active (1/0)
    if (e.shiftKey && clickedId) {
      const bp = this.runner.getBlueprint();
      const target = bp.find((p) => p.id === clickedId);
      if (target && !target.locked) {
        if (target.type === 'rocker') {
          this._pushHistory();
          target.props = { ...target.props, initialState: target.props?.initialState ? 0 : 1 };
          this.runner.reset();
          this.audio?.playLatchClick(target.props.initialState);
          this.onNotify?.(`Rocker initial state → ${target.props.initialState}`);
          return;
        }
        if (target.type === 'pusher') {
          this._pushHistory();
          const nextActive = target.props?.active === false ? true : false;
          target.props = { ...target.props, active: nextActive };
          this.runner.reset();
          this.audio?.playLatchClick(nextActive ? 1 : 0);
          this.onNotify?.(`Pusher ${target.props?.label || ''} → ${nextActive ? 'ON (1)' : 'OFF (0)'}`);
          return;
        }
      }
    }

    // Erase tool
    if (this.tool === 'erase') {
      if (clickedId) {
        const target = this.runner.getBlueprint().find((p) => p.id === clickedId);
        if (target?.locked) {
          this.onNotify?.('Fixed level fixture cannot be erased');
          return;
        }
        this._pushHistory();
        this.runner.removePartById(clickedId);
        this.audio?.playDelete();
        this.onStateChange?.();
      }
      return;
    }

    const pt = this._hitGround();
    if (!pt) return;

    // Domino Brush start
    if (this.tool === 'brush') {
      this.isBrushing = true;
      this.brushPoints = [{ x: pt.x, z: pt.z }];
      this._rebuildBrushPreview();
      return;
    }

    // Snap-Place single part
    const sx = this._snapCoord(pt.x, 0.5);
    const sz = this._snapCoord(pt.z, 0.5);

    this._pushHistory();
    const extraProps = {};
    if (this.selectedType === 'pusher') {
      const count = this.runner.getBlueprint().filter((p) => p.type === 'pusher').length;
      extraProps.label = String.fromCharCode(65 + (count % 26));
      extraProps.delay = 0.25;
      extraProps.active = true;
    } else if (this.selectedType === 'bell') {
      const count = this.runner.getBlueprint().filter((p) => p.type === 'bell').length;
      extraProps.label = count === 0 ? 'OUT' : `OUT${count + 1}`;
      extraProps.toneIndex = count;
    }

    this.runner.addPartData({
      id: generatePartId(this.selectedType),
      type: this.selectedType,
      x: sx,
      z: sz,
      rotation: this.rotation,
      locked: false,
      props: extraProps,
    });
    this.audio?.playPlace();
    this.onStateChange?.();
  }

  _appendBrushPoint(pt) {
    const last = this.brushPoints[this.brushPoints.length - 1];
    const dx = pt.x - last.x;
    const dz = pt.z - last.z;
    const dist = Math.hypot(dx, dz);
    if (dist < DOMINO_SPACING) return;

    // Interpolate evenly spaced dominoes along long fast drags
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

  _onPointerUp() {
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
      // Skip if right on top of an existing domino
      const tooClose = newParts.some(
        (p) => Math.hypot(p.x - cur.x, p.z - cur.z) < 0.36
      );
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
