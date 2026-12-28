import { SceneManager } from './engine/SceneManager.js';
import { PhysicsWorld } from './engine/PhysicsWorld.js';
import { AudioEngine } from './engine/AudioEngine.js';
import { MachineRunner } from './engine/MachineRunner.js';
import { EditorController } from './editor/EditorController.js';
import { LevelVerifier } from './campaign/LevelVerifier.js';
import { HUD } from './ui/HUD.js';

function bootstrap() {
  const viewport = document.getElementById('viewport');
  const sceneManager = new SceneManager(viewport);
  const physicsWorld = new PhysicsWorld();
  const audioEngine = new AudioEngine();
  const runner = new MachineRunner(sceneManager, physicsWorld, audioEngine);
  const editor = new EditorController(sceneManager, runner, audioEngine);
  const verifier = new LevelVerifier(runner, audioEngine);

  new HUD({
    sceneManager,
    runner,
    editor,
    verifier,
    audio: audioEngine,
  });

  let lastTime = performance.now();
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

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
