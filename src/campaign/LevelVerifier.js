import { FIXED_DT } from '../engine/PhysicsWorld.js';

/**
 * Evaluates whether a bell's hit count satisfies an expectation rule.
 */
export function matchesExpectation(actual, rule) {
  if (typeof rule === 'number') return actual === rule;
  if (rule.min !== undefined && actual < rule.min) return false;
  if (rule.max !== undefined && actual > rule.max) return false;
  return true;
}

/**
 * Runs every test case of a campaign level visually at accelerated deterministic speed
 * so learners watch their contraption prove each row of the truth table!
 */
export class LevelVerifier {
  constructor(runner, audioEngine) {
    this.runner = runner;
    this.audio = audioEngine;
    this.isRunning = false;
    this.cancelRequested = false;
  }

  cancel() {
    this.cancelRequested = true;
  }

  async verifyLevel(level, { onCaseStart, onCaseResult, onComplete } = {}) {
    if (this.isRunning) return null;
    this.isRunning = true;
    this.cancelRequested = false;

    const results = [];
    const duration = level.duration || 4.8;
    const totalSteps = Math.ceil(duration / FIXED_DT);

    for (let i = 0; i < level.testCases.length; i++) {
      if (this.cancelRequested) break;
      const tc = level.testCases[i];
      onCaseStart?.(i, tc);

      // Reset machine with this test case's input overrides
      this.runner.reset(tc.inputs);
      this.runner.running = true;

      // Step deterministically across animation frames (fast by default, scales with user speed)
      await new Promise((resolve) => {
        let step = 0;
        const tick = () => {
          if (this.cancelRequested) {
            resolve();
            return;
          }
          const stepsPerFrame = Math.min(160, Math.max(24, Math.round(this.runner.speed * 8)));
          const end = Math.min(step + stepsPerFrame, totalSteps);
          const count = end - step;
          for (; step < end; step++) {
            this.runner.stepOnce(FIXED_DT);
          }
          for (const inst of this.runner.instances) {
            inst.syncVisuals?.(FIXED_DT * count);
          }
          this.runner._emitMetrics();

          if (step >= totalSteps) {
            resolve();
          } else {
            requestAnimationFrame(tick);
          }
        };
        requestAnimationFrame(tick);
      });

      if (this.cancelRequested) break;

      const counts = this.runner.getBellCounts();
      let passed = true;
      for (const [label, rule] of Object.entries(tc.expect)) {
        const actual = counts[label] || 0;
        if (!matchesExpectation(actual, rule)) {
          passed = false;
          break;
        }
      }

      const res = { index: i, testCase: tc, passed, counts };
      results.push(res);
      onCaseResult?.(i, res);

      // Short visual pause between truth-table rows
      if (i < level.testCases.length - 1 && !this.cancelRequested) {
        await new Promise((r) => setTimeout(r, 320));
      }
    }

    this.runner.pause();
    this.isRunning = false;

    if (this.cancelRequested) {
      this.runner.reset();
      return null;
    }

    const allPassed = results.length === level.testCases.length && results.every((r) => r.passed);
    if (allPassed) {
      this.audio?.playVictory();
    }
    onComplete?.(allPassed, results);
    return { allPassed, results };
  }
}
