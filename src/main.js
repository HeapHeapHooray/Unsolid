import { SceneManager } from './engine/SceneManager.js';
import { PhysicsWorld, initPhysicsEngine } from './engine/PhysicsWorld.js';
import { AudioEngine } from './engine/AudioEngine.js';
import { MachineRunner } from './engine/MachineRunner.js';
import { EditorController } from './editor/EditorController.js';
import { LevelVerifier } from './campaign/LevelVerifier.js';
import { CircuitEngine } from './circuit/CircuitEngine.js';
import { CircuitEditor } from './circuit/CircuitEditor.js';
import { HUD } from './ui/HUD.js';

async function bootstrap() {
  const statusText = document.getElementById('status-text');
  const engineMetric = document.getElementById('metric-engine');
  const viewport = document.getElementById('viewport');

  // Render the 3D workbench immediately while Rapier3D WASM initializes
  const sceneManager = new SceneManager(viewport);
  sceneManager.render();
  if (statusText) statusText.textContent = 'Loading Rapier3D WebAssembly…';

  try {
    await initPhysicsEngine();
    if (engineMetric) engineMetric.textContent = 'Rapier3D WASM';
  } catch (err) {
    console.error('Failed to initialize Rapier3D WASM:', err);
    if (statusText) statusText.textContent = `Physics init failed: ${err?.message || err}`;
    return;
  }

  const physicsWorld = new PhysicsWorld();
  const audioEngine = new AudioEngine();
  const runner = new MachineRunner(sceneManager, physicsWorld, audioEngine);
  const editor = new EditorController(sceneManager, runner, audioEngine);
  const verifier = new LevelVerifier(runner, audioEngine);

  const circuitCanvas = document.getElementById('circuit-canvas');
  const circuitEngine = new CircuitEngine();
  const circuitEditor = new CircuitEditor(circuitCanvas, circuitEngine, audioEngine);

  const hud = new HUD({
    sceneManager,
    runner,
    editor,
    verifier,
    audio: audioEngine,
    circuitEngine,
    circuitEditor,
  });

  if (statusText) statusText.textContent = 'Ready to build';

  let lastTime = performance.now();
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    if (hud.mode === 'circuit') {
      circuitEngine.update(dt, runner.speed);
      circuitEditor.render(dt);
      return;
    }

    sceneManager.update(dt);
    // When verifier is actively stepping physics itself, let verifier drive stepping
    if (!verifier.isRunning) {
      runner.update(dt);
    }
    sceneManager.render();
  }
  requestAnimationFrame(animate);
}

bootstrap();
