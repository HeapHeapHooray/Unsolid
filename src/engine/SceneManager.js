import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export let BOARD_WIDTH = 44;
export let BOARD_DEPTH = 32;

/**
 * Generates a warm architectural birch/drafting-table canvas texture with grid lines.
 */
function createWorkbenchTexture(boardW = BOARD_WIDTH, boardD = BOARD_DEPTH) {
  const scale = Math.max(4, Math.min(32, Math.floor(2048 / Math.max(boardW, boardD))));
  const w = Math.round(boardW * scale);
  const h = Math.round(boardD * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Warm natural wood-linen drafting board base
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, 40, w * 0.5, h * 0.5, w * 0.7);
  grad.addColorStop(0, '#f4ecdf');
  grad.addColorStop(1, '#e7dcc9');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal wood grain streaks
  ctx.save();
  for (let i = 0; i < 180; i++) {
    const y = (i / 180) * h;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(138, 108, 74, 0.035)' : 'rgba(255, 252, 245, 0.04)';
    ctx.lineWidth = 1 + (i % 3);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(w * 0.33, y + Math.sin(i) * 4, w * 0.66, y - Math.cos(i) * 4, w, y);
    ctx.stroke();
  }
  ctx.restore();

  // Minor grid (1 unit)
  ctx.strokeStyle = 'rgba(105, 86, 65, 0.11)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= boardW; x++) {
    const px = x * scale + 0.5;
    ctx.moveTo(px, 0);
    ctx.lineTo(px, h);
  }
  for (let z = 0; z <= boardD; z++) {
    const pz = z * scale + 0.5;
    ctx.moveTo(0, pz);
    ctx.lineTo(w, pz);
  }
  ctx.stroke();

  // Major grid (4 units)
  ctx.strokeStyle = 'rgba(105, 86, 65, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let x = 0; x <= boardW; x += 4) {
    const px = x * scale + 0.5;
    ctx.moveTo(px, 0);
    ctx.lineTo(px, h);
  }
  for (let z = 0; z <= boardD; z += 4) {
    const pz = z * scale + 0.5;
    ctx.moveTo(0, pz);
    ctx.lineTo(w, pz);
  }
  ctx.stroke();

  // Subtle origin crosshair
  ctx.strokeStyle = 'rgba(197, 106, 45, 0.32)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 18, h / 2);
  ctx.lineTo(w / 2 + 18, h / 2);
  ctx.moveTo(w / 2, h / 2 - 18);
  ctx.lineTo(w / 2, h / 2 + 18);
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/**
 * Creates a crisp 3D label badge mesh (plane lying flat or billboarded).
 */
export function createLabelBadge(text, {
  bg = '#2c241d',
  fg = '#faf6ee',
  width = 0.72,
  height = 0.34,
  fontSize = 44,
} = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(8, 8, 240, 112, 24);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = fg;
  ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
  const geo = new THREE.PlaneGeometry(width, height);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

export class SceneManager {
  constructor(container) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#dfd7ca');
    this.scene.fog = new THREE.Fog('#dfd7ca', 42, 95);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 900);
    this.camera.position.set(0, 18, 20);
    this.scene.fog = new THREE.Fog('#dfd7ca', 80, 320);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);

    // Controls: Left-click is reserved for placing/painting; Right-drag orbits, Middle/Shift+Right pans
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.minDistance = 5;
    this.controls.maxDistance = 380;
    this.controls.target.set(0, 0, 0);
    this.controls.mouseButtons = {
      LEFT: null,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.ROTATE,
    };

    this.isTopView = false;
    this.savedCameraPos = this.camera.position.clone();
    this.savedTarget = this.controls.target.clone();
    this.cameraAnim = null;

    this.machineGroup = new THREE.Group();
    this.machineGroup.name = 'MachineGroup';
    this.scene.add(this.machineGroup);

    this.overlayGroup = new THREE.Group();
    this.overlayGroup.name = 'OverlayGroup';
    this.scene.add(this.overlayGroup);

    this._setupLighting();
    this._setupWorkbench();

    this._onResize = this._onResize.bind(this);
    window.addEventListener('resize', this._onResize);
  }

  _setupLighting() {
    const hemi = new THREE.HemisphereLight('#fff9ef', '#9a8670', 0.82);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fff5e4', 1.45);
    sun.position.set(22, 38, 24);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 160;
    const d = 32;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.025;
    this.sunLight = sun;
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight('#cce3ef', 0.42);
    rim.position.set(-18, 14, -14);
    this.scene.add(rim);
  }

  _setupWorkbench() {
    this.workbenchGroup = new THREE.Group();
    this.workbenchGroup.name = 'WorkbenchGroup';
    this.scene.add(this.workbenchGroup);

    // Soft studio floor below table for visual depth
    const floorGeo = new THREE.PlaneGeometry(1400, 1400);
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#d5cbbd',
      roughness: 0.95,
      metalness: 0.0,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -3.5;
    floor.receiveShadow = true;
    this.scene.add(floor);

    this.resizeWorkbench(44, 32);
  }

  resizeWorkbench(width = 44, depth = 32) {
    const w = Math.max(44, Math.ceil(width / 4) * 4);
    const d = Math.max(32, Math.ceil(depth / 4) * 4);
    if (this.workbenchMesh && BOARD_WIDTH === w && BOARD_DEPTH === d) return;

    BOARD_WIDTH = w;
    BOARD_DEPTH = d;

    while (this.workbenchGroup.children.length > 0) {
      this.workbenchGroup.remove(this.workbenchGroup.children[0]);
    }

    const boardGeo = new THREE.BoxGeometry(w, 0.8, d);
    const boardTex = createWorkbenchTexture(w, d);
    const topMat = new THREE.MeshStandardMaterial({
      map: boardTex,
      roughness: 0.78,
      metalness: 0.04,
    });
    const sideMat = new THREE.MeshStandardMaterial({
      color: '#8f6b47',
      roughness: 0.72,
      metalness: 0.08,
    });

    this.workbenchMesh = new THREE.Mesh(boardGeo, [
      sideMat, sideMat, topMat, sideMat, sideMat, sideMat,
    ]);
    this.workbenchMesh.position.set(0, -0.4, 0);
    this.workbenchMesh.receiveShadow = true;
    this.workbenchMesh.name = 'Workbench';
    this.workbenchGroup.add(this.workbenchMesh);

    const trimMat = new THREE.MeshStandardMaterial({
      color: '#b88b43',
      roughness: 0.36,
      metalness: 0.72,
    });
    const trimThick = 0.18;
    const trimH = 0.24;
    const north = new THREE.Mesh(new THREE.BoxGeometry(w + trimThick * 2, trimH, trimThick), trimMat);
    north.position.set(0, -0.05, -d / 2 - trimThick / 2);
    const south = north.clone();
    south.position.z = d / 2 + trimThick / 2;
    const west = new THREE.Mesh(new THREE.BoxGeometry(trimThick, trimH, d), trimMat);
    west.position.set(-w / 2 - trimThick / 2, -0.05, 0);
    const east = west.clone();
    east.position.x = w / 2 + trimThick / 2;
    this.workbenchGroup.add(north, south, west, east);

    if (this.sunLight) {
      const sd = Math.max(28, Math.max(w, d) * 0.62);
      this.sunLight.shadow.camera.left = -sd;
      this.sunLight.shadow.camera.right = sd;
      this.sunLight.shadow.camera.top = sd;
      this.sunLight.shadow.camera.bottom = -sd;
      this.sunLight.shadow.camera.far = Math.max(180, sd * 2.5);
      this.sunLight.shadow.camera.updateProjectionMatrix();
    }
    const maxSpan = Math.max(w, d);
    this.scene.fog.near = Math.max(65, maxSpan * 1.15);
    this.scene.fog.far = Math.max(220, maxSpan * 2.8);
  }

  /**
   * Dynamically adjusts renderer fillrate & shadow quality for massive compiled machines (e.g. RAM).
   */
  setPerformanceTier(isLargeScene) {
    const targetPr = isLargeScene ? Math.min(window.devicePixelRatio || 1, 1.25) : Math.min(window.devicePixelRatio || 1, 2);
    if (this.renderer.getPixelRatio() !== targetPr) {
      this.renderer.setPixelRatio(targetPr);
      this._onResize();
    }
    if (this.sunLight) {
      this.sunLight.castShadow = !isLargeScene;
    }
  }

  toggleTopView() {
    this.isTopView = !this.isTopView;
    if (this.isTopView) {
      this.savedCameraPos.copy(this.camera.position);
      this.savedTarget.copy(this.controls.target);
      const topH = Math.min(280, Math.max(30, Math.max(BOARD_WIDTH, BOARD_DEPTH) * 0.95));
      this.focusCamera(
        new THREE.Vector3(this.controls.target.x, topH, this.controls.target.z + 0.01),
        new THREE.Vector3(this.controls.target.x, 0, this.controls.target.z)
      );
    } else {
      this.focusCamera(this.savedCameraPos.clone(), this.savedTarget.clone());
    }
    return this.isTopView;
  }

  focusCamera(pos, target) {
    this.cameraAnim = {
      startPos: this.camera.position.clone(),
      endPos: pos,
      startTarget: this.controls.target.clone(),
      endTarget: target,
      t: 0,
      duration: 0.42,
    };
  }

  frameMachine(parts = []) {
    if (!parts.length) {
      this.focusCamera(new THREE.Vector3(0, 17, 19), new THREE.Vector3(0, 0, 0));
      return;
    }
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of parts) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.z);
      maxZ = Math.max(maxZ, p.z);
    }
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    const spanX = maxX - minX;
    const spanZ = maxZ - minZ;
    // Auto-expand workbench if compiled circuit exceeds default 44x32 table
    const neededW = Math.max(44, Math.ceil((Math.max(Math.abs(minX), Math.abs(maxX)) * 2 + 10) / 4) * 4);
    const neededD = Math.max(32, Math.ceil((Math.max(Math.abs(minZ), Math.abs(maxZ)) * 2 + 10) / 4) * 4);
    this.resizeWorkbench(neededW, neededD);

    const span = Math.max(spanX, spanZ, 8);
    const dist = Math.min(Math.max(span * 1.12, 13), 240);
    this.isTopView = false;
    this.focusCamera(
      new THREE.Vector3(cx, dist * 0.82, cz + dist * 0.86),
      new THREE.Vector3(cx, 0, cz)
    );
  }

  update(dt) {
    if (this.cameraAnim) {
      this.cameraAnim.t += dt / this.cameraAnim.duration;
      const ease = 1 - Math.pow(1 - Math.min(this.cameraAnim.t, 1), 3);
      this.camera.position.lerpVectors(this.cameraAnim.startPos, this.cameraAnim.endPos, ease);
      this.controls.target.lerpVectors(this.cameraAnim.startTarget, this.cameraAnim.endTarget, ease);
      if (this.cameraAnim.t >= 1) {
        this.cameraAnim = null;
      }
    }
    this.controls.update();
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  _onResize() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }
}
