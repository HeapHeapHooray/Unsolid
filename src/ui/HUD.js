import { PART_DEFINITIONS, getPartDef } from '../parts/PartRegistry.js';
import { CAMPAIGN_LEVELS } from '../campaign/levels.js';
import { SHOWCASE_BLUEPRINTS } from '../campaign/blueprints.js';
import { serializeBlueprint, deserializeBlueprint } from '../editor/Serializer.js';
import { CIRCUIT_PARTS } from '../circuit/CircuitDefs.js';
import { CIRCUIT_PRESETS, generateRandomCircuit } from '../circuit/circuitPresets.js';
import { serializeCircuit, deserializeCircuit } from '../circuit/CircuitSerializer.js';
import { compileCircuitToDominoes } from '../circuit/DominoCompiler.js';

const STORAGE_KEY = 'unsolid_completed_levels_v1';

export class HUD {
  constructor({ sceneManager, runner, editor, verifier, audio, circuitEngine, circuitEditor }) {
    this.sceneManager = sceneManager;
    this.runner = runner;
    this.editor = editor;
    this.verifier = verifier;
    this.audio = audio;
    this.circuitEngine = circuitEngine;
    this.circuitEditor = circuitEditor;

    this.mode = 'campaign'; // 'campaign' | 'sandbox' | 'circuit'
    this.jsonModalKind = 'blueprint'; // 'blueprint' | 'circuit'
    this.currentLevelIndex = 0;
    this.completedLevels = this._loadCompleted();
    this.toastTimer = null;

    this._cacheElements();
    this._bindEvents();
    this._renderBlueprints();
    this._renderCircuitPalette();
    this._renderCircuitPresets();
    if (this.circuitEngine && CIRCUIT_PRESETS[0]) {
      this.circuitEngine.load(CIRCUIT_PRESETS[0]);
    }
    this.loadLevel(0);
  }

  _loadCompleted() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return new Set(raw ? JSON.parse(raw) : []);
    } catch {
      return new Set();
    }
  }

  _saveCompleted() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...this.completedLevels]));
    } catch {
      // ignore storage errors
    }
  }

  _cacheElements() {
    this.el = {
      btnModeCampaign: document.getElementById('btn-mode-campaign'),
      btnModeSandbox: document.getElementById('btn-mode-sandbox'),
      btnModeCircuit: document.getElementById('btn-mode-circuit'),
      circuitViewport: document.getElementById('circuit-viewport'),
      dominoPaletteView: document.getElementById('domino-palette-view'),
      circuitPaletteView: document.getElementById('circuit-palette-view'),
      circuitSideView: document.getElementById('circuit-side-view'),
      circuitPartList: document.getElementById('circuit-part-list'),
      circuitPresetList: document.getElementById('circuit-preset-list'),
      btnCircuitSelect: document.getElementById('btn-circuit-select'),
      btnCircuitPlaceInd: document.getElementById('btn-circuit-place-ind'),
      btnCircuitFitMini: document.getElementById('btn-circuit-fit-mini'),
      btnCircuitDel: document.getElementById('btn-circuit-del'),
      btnConvertDominoes: document.getElementById('btn-convert-dominoes'),
      btnCircuitRandom: document.getElementById('btn-circuit-random'),
      btnCircuitFit: document.getElementById('btn-circuit-fit'),
      btnCircuitClear: document.getElementById('btn-circuit-clear'),
      btnCircuitSaveJson: document.getElementById('btn-circuit-save-json'),
      btnCircuitLoadJson: document.getElementById('btn-circuit-load-json'),
      speedGroup: document.querySelector('.speed-group'),
      metricEngine: document.getElementById('metric-engine'),
      btnPlay: document.getElementById('btn-play'),
      btnReset: document.getElementById('btn-reset'),
      btnVerify: document.getElementById('btn-verify'),
      speedBtns: [...document.querySelectorAll('.speed-btn')],
      btnPreserveEnergy: document.getElementById('btn-preserve-energy'),
      btnTopView: document.getElementById('btn-topview'),
      btnMute: document.getElementById('btn-mute'),

      btnUndo: document.getElementById('btn-undo'),
      btnRedo: document.getElementById('btn-redo'),
      btnRotate: document.getElementById('btn-rotate'),
      btnDeleteMode: document.getElementById('btn-delete-mode'),
      btnToolPlace: document.getElementById('btn-tool-place'),
      btnToolBrush: document.getElementById('btn-tool-brush'),
      btnToolSelect: document.getElementById('btn-tool-select'),
      btnSnapGrid: document.getElementById('btn-snap-grid'),
      btnSnapFree: document.getElementById('btn-snap-free'),
      partList: document.getElementById('part-list'),

      partInspector: document.getElementById('part-inspector'),
      inspTitle: document.getElementById('insp-title'),
      inspBody: document.getElementById('insp-body'),
      btnInspClose: document.getElementById('btn-insp-close'),
      btnInspRotate: document.getElementById('btn-insp-rotate'),
      btnInspDelete: document.getElementById('btn-insp-delete'),

      campaignView: document.getElementById('campaign-view'),
      sandboxView: document.getElementById('sandbox-view'),
      levelChapter: document.getElementById('level-chapter'),
      levelTitle: document.getElementById('level-title'),
      levelDesc: document.getElementById('level-description'),
      levelConcept: document.getElementById('level-concept'),
      testCasesList: document.getElementById('test-cases-list'),
      btnLevelSelect: document.getElementById('btn-level-select'),
      btnHint: document.getElementById('btn-hint'),
      btnLoadSolution: document.getElementById('btn-load-solution'),
      btnClearUser: document.getElementById('btn-clear-user'),
      hintBox: document.getElementById('hint-box'),
      victoryBanner: document.getElementById('victory-banner'),
      victoryText: document.getElementById('victory-text'),
      btnNextLevel: document.getElementById('btn-next-level'),

      blueprintList: document.getElementById('blueprint-list'),
      btnExportJson: document.getElementById('btn-export-json'),
      btnImportJson: document.getElementById('btn-import-json'),
      btnClearAll: document.getElementById('btn-clear-all'),

      statusDot: document.getElementById('status-dot'),
      statusText: document.getElementById('status-text'),
      metricParts: document.getElementById('metric-parts'),
      metricToppled: document.getElementById('metric-toppled'),
      metricBells: document.getElementById('metric-bells'),
      metricTime: document.getElementById('metric-time'),

      levelModal: document.getElementById('level-modal'),
      levelGrid: document.getElementById('level-grid'),
      btnCloseLevelModal: document.getElementById('btn-close-level-modal'),

      jsonModal: document.getElementById('json-modal'),
      jsonModalTitle: document.getElementById('json-modal-title'),
      jsonTextarea: document.getElementById('json-textarea'),
      jsonFileInput: document.getElementById('json-file-input'),
      btnCloseJsonModal: document.getElementById('btn-close-json-modal'),
      btnJsonFile: document.getElementById('btn-json-file'),
      btnJsonCopy: document.getElementById('btn-json-copy'),
      btnJsonDownload: document.getElementById('btn-json-download'),
      btnJsonApply: document.getElementById('btn-json-apply'),

      toast: document.getElementById('toast'),
    };
  }

  _bindEvents() {
    // Mode tabs
    this.el.btnModeCampaign.addEventListener('click', () => this.setMode('campaign'));
    this.el.btnModeSandbox.addEventListener('click', () => this.setMode('sandbox'));
    this.el.btnModeCircuit.addEventListener('click', () => this.setMode('circuit'));

    // 2D Logic Circuit controls
    this.el.btnCircuitSelect.addEventListener('click', () => {
      this.circuitEditor?.setPlaceType(null);
    });
    this.el.btnCircuitPlaceInd.addEventListener('click', () => {
      if (!this.circuitEditor?.placeType) {
        this.circuitEditor?.setPlaceType('AND');
      }
    });
    this.el.btnCircuitFitMini.addEventListener('click', () => this.circuitEditor?.fitView());
    this.el.btnCircuitFit.addEventListener('click', () => this.circuitEditor?.fitView());
    this.el.btnCircuitRandom.addEventListener('click', () => {
      const rand = generateRandomCircuit();
      this.circuitEngine?.load(rand);
      this.circuitEditor?.setPlaceType(null);
      this.circuitEditor?.fitView();
      this._updateCircuitMetrics();
      this.audio?.playPlace();
      this.showToast(`Generated random circuit (${rand.nodes.length} nodes, ${rand.wires.length} wires)!`);
    });
    this.el.btnCircuitDel.addEventListener('click', () => {
      if (!this.circuitEditor?.deleteSelected()) {
        this.showToast('Select a gate or wire first, or right-click it to delete');
      }
    });
    this.el.btnCircuitClear.addEventListener('click', () => {
      this.circuitEngine?.clear();
      this._updateCircuitMetrics();
      this.showToast('Cleared 2D schematic canvas');
    });
    this.el.btnConvertDominoes.addEventListener('click', () => this._convertCircuitToDominoes());
    this.el.btnCircuitSaveJson.addEventListener('click', () => this._openJsonModal('export', 'circuit'));
    this.el.btnCircuitLoadJson.addEventListener('click', () => this._openJsonModal('import', 'circuit'));

    if (this.circuitEngine) {
      this.circuitEngine.onChange = () => {
        if (this.mode === 'circuit') this._updateCircuitMetrics();
      };
      this.circuitEngine.onOutputRising = () => {
        this.audio?.playBellChime(2);
      };
    }
    if (this.circuitEditor) {
      this.circuitEditor.onStateChange = () => this._syncCircuitUI();
      this.circuitEditor.onNotify = (msg) => this.showToast(msg);
    }

    // Simulation controls
    this.el.btnPlay.addEventListener('click', () => this._togglePlay());
    this.el.btnReset.addEventListener('click', () => this._resetMachine());
    this.el.btnVerify.addEventListener('click', () => this._runVerification());

    this.el.speedBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const speed = Number(btn.dataset.speed);
        this.runner.setSpeed(speed);
        this.el.speedBtns.forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    this.el.btnPreserveEnergy.addEventListener('click', () => {
      const enabled = this.runner.togglePreserveEnergy();
      this.el.btnPreserveEnergy.classList.toggle('active', enabled);
      this.showToast(enabled ? 'Preserve Kinetic Energy: ON' : 'Preserve Kinetic Energy: OFF (raw friction)');
    });

    this.el.btnTopView.addEventListener('click', () => {
      const top = this.sceneManager.toggleTopView();
      this.el.btnTopView.classList.toggle('active', top);
    });

    this.el.btnMute.addEventListener('click', () => {
      const muted = this.audio.toggleMute();
      this.el.btnMute.textContent = muted ? '🔇' : '🔊';
      this.showToast(muted ? 'Audio muted' : 'Foley audio enabled');
    });

    // Editor toolbar
    this.el.btnUndo.addEventListener('click', () => this.editor.undo());
    this.el.btnRedo.addEventListener('click', () => this.editor.redo());
    this.el.btnRotate.addEventListener('click', () => this.editor.rotate(Math.PI / 4));
    this.el.btnDeleteMode.addEventListener('click', () => {
      this.editor.setTool(this.editor.tool === 'erase' ? 'place' : 'erase');
    });
    this.el.btnToolPlace.addEventListener('click', () => this.editor.setTool('place'));
    this.el.btnToolBrush.addEventListener('click', () => this.editor.setTool('brush'));
    this.el.btnToolSelect.addEventListener('click', () => this.editor.setTool('select'));
    this.el.btnSnapGrid.addEventListener('click', () => {
      this.editor.setSnapToGrid(true);
      this.showToast('Grid Snap enabled');
    });
    this.el.btnSnapFree.addEventListener('click', () => {
      this.editor.setSnapToGrid(false);
      this.showToast('Free Mode enabled');
    });

    // Inspector buttons
    this.el.btnInspClose.addEventListener('click', () => this.editor.selectPart(null));
    this.el.btnInspRotate.addEventListener('click', () => this.editor.rotateSelectedPart(Math.PI / 4));
    this.el.btnInspDelete.addEventListener('click', () => this.editor.deleteSelectedPart());

    // Campaign buttons
    this.el.btnLevelSelect.addEventListener('click', () => this._openLevelModal());
    this.el.btnCloseLevelModal.addEventListener('click', () => this.el.levelModal.classList.add('hidden'));
    this.el.levelModal.addEventListener('click', (e) => {
      if (e.target === this.el.levelModal) this.el.levelModal.classList.add('hidden');
    });

    this.el.btnHint.addEventListener('click', () => {
      this.el.hintBox.classList.toggle('hidden');
    });

    this.el.btnLoadSolution.addEventListener('click', () => {
      const lvl = CAMPAIGN_LEVELS[this.currentLevelIndex];
      this.verifier.cancel();
      this.editor.clearHistory();
      const combined = [...lvl.fixedParts, ...lvl.solutionParts];
      this.runner.setBlueprint(combined);
      this.sceneManager.frameMachine(combined);
      this.showToast('Loaded reference contraption — click Test Level or Play!');
    });

    this.el.btnClearUser.addEventListener('click', () => {
      const lvl = CAMPAIGN_LEVELS[this.currentLevelIndex];
      this.verifier.cancel();
      this.runner.setBlueprint([...lvl.fixedParts]);
      this.el.victoryBanner.classList.add('hidden');
      this._renderTestCases(lvl);
      this.showToast('Cleared user-placed parts');
    });

    this.el.btnNextLevel.addEventListener('click', () => {
      if (this.currentLevelIndex === CAMPAIGN_LEVELS.length - 1) {
        this.setMode('sandbox');
      } else {
        this.loadLevel(this.currentLevelIndex + 1);
      }
    });

    // Sandbox buttons
    this.el.btnExportJson.addEventListener('click', () => this._openJsonModal('export'));
    this.el.btnImportJson.addEventListener('click', () => this._openJsonModal('import'));
    this.el.btnClearAll.addEventListener('click', () => {
      this.verifier.cancel();
      this.editor.clearHistory();
      this.runner.setBlueprint([]);
      this.showToast('Cleared workbench');
    });

    this.el.btnCloseJsonModal.addEventListener('click', () => this.el.jsonModal.classList.add('hidden'));
    this.el.jsonModal.addEventListener('click', (e) => {
      if (e.target === this.el.jsonModal) this.el.jsonModal.classList.add('hidden');
    });
    this.el.btnJsonCopy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(this.el.jsonTextarea.value);
        this.showToast(this.jsonModalKind === 'circuit' ? 'Circuit JSON copied!' : 'Blueprint JSON copied!');
      } catch {
        this.el.jsonTextarea.select();
        this.showToast('Selected JSON — press Ctrl+C to copy');
      }
    });
    this.el.btnJsonDownload.addEventListener('click', () => {
      const content = this.el.jsonTextarea.value;
      if (!content.trim()) return;
      const filename = this.jsonModalKind === 'circuit' ? 'unsolid-circuit.json' : 'unsolid-blueprint.json';
      const blob = new Blob([content], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      this.showToast(`Saved ${filename}`);
    });
    this.el.btnJsonFile.addEventListener('click', () => {
      this.el.jsonFileInput.value = '';
      this.el.jsonFileInput.click();
    });
    this.el.jsonFileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        this.el.jsonTextarea.value = text;
        this._applyJsonModal();
      } catch (err) {
        this.showToast(`Failed to read file: ${err.message}`);
      }
    });
    this.el.btnJsonApply.addEventListener('click', () => this._applyJsonModal());

    // Callbacks from runner & editor
    this.runner.onMetricsChange = (m) => this._updateMetrics(m);
    this.editor.onStateChange = () => this._syncEditorUI();
    this.editor.onSelectionChange = (part) => this._renderInspector(part);
    this.editor.onNotify = (msg) => this.showToast(msg);

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => this._onKeyDown(e));
  }

  _onKeyDown(e) {
    if (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT') return;

    if (this.mode === 'circuit') {
      switch (e.key.toLowerCase()) {
        case 'delete':
        case 'backspace':
          e.preventDefault();
          this.circuitEditor?.deleteSelected();
          break;
        case 'escape':
          this.el.jsonModal.classList.add('hidden');
          this.circuitEditor?.setPlaceType(null);
          if (this.circuitEditor) {
            this.circuitEditor.selectedNodeId = null;
            this.circuitEditor.selectedWireId = null;
          }
          this._syncCircuitUI();
          break;
        case 'f':
          this.circuitEditor?.fitView();
          break;
        case 'm': {
          const muted = this.audio.toggleMute();
          this.el.btnMute.textContent = muted ? '🔇' : '🔊';
          break;
        }
      }
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) this.editor.redo();
      else this.editor.undo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      this.editor.redo();
      return;
    }

    switch (e.key.toLowerCase()) {
      case ' ':
        e.preventDefault();
        this._togglePlay();
        break;
      case 'backspace':
        e.preventDefault();
        this._resetMachine();
        break;
      case 'delete':
        e.preventDefault();
        if (this.editor.selectedPartId) {
          this.editor.deleteSelectedPart();
        } else {
          this.editor.setTool(this.editor.tool === 'erase' ? 'place' : 'erase');
          this.showToast(this.editor.tool === 'erase' ? 'Erase tool active (click or drag over parts)' : 'Place tool active');
        }
        break;
      case 'escape':
        this.el.levelModal.classList.add('hidden');
        this.el.jsonModal.classList.add('hidden');
        this.editor.selectPart(null);
        if (this.editor.tool === 'erase') this.editor.setTool('place');
        break;
      case 'r':
        this.editor.rotate(e.shiftKey ? -Math.PI / 4 : Math.PI / 4);
        break;
      case 'b':
        this.editor.setTool(this.editor.tool === 'brush' ? 'place' : 'brush');
        break;
      case 'g': {
        const snapped = this.editor.toggleSnapToGrid();
        this.showToast(snapped ? 'Grid Snap enabled' : 'Free Mode enabled');
        break;
      }
      case 'v':
        this.editor.setTool(this.editor.tool === 'select' ? 'place' : 'select');
        break;
      case 'x':
        this.editor.setTool(this.editor.tool === 'erase' ? 'place' : 'erase');
        break;
      case 't': {
        const top = this.sceneManager.toggleTopView();
        this.el.btnTopView.classList.toggle('active', top);
        break;
      }
      case 'm': {
        const muted = this.audio.toggleMute();
        this.el.btnMute.textContent = muted ? '🔇' : '🔊';
        break;
      }
      case 'e': {
        this.el.btnPreserveEnergy.click();
        break;
      }
      case '[':
      case '-': {
        this._stepSpeed(-1);
        break;
      }
      case ']':
      case '=':
      case '+': {
        this._stepSpeed(1);
        break;
      }
    }
  }

  _stepSpeed(delta) {
    const idx = this.el.speedBtns.findIndex((b) => b.classList.contains('active'));
    const nextIdx = Math.max(0, Math.min(this.el.speedBtns.length - 1, (idx === -1 ? 1 : idx) + delta));
    const btn = this.el.speedBtns[nextIdx];
    if (btn) {
      btn.click();
      this.showToast(`Speed: ${btn.dataset.speed}×`);
    }
  }

  setMode(mode, { silent = false, skipBlueprintUnlock = false } = {}) {
    if (this.mode === mode) return;
    this.verifier.cancel();
    if (mode === 'circuit') {
      this.runner.pause();
    }

    this.mode = mode;
    const isCampaign = mode === 'campaign';
    const isSandbox = mode === 'sandbox';
    const isCircuit = mode === 'circuit';

    this.el.btnModeCampaign.classList.toggle('active', isCampaign);
    this.el.btnModeSandbox.classList.toggle('active', isSandbox);
    this.el.btnModeCircuit.classList.toggle('active', isCircuit);
    this.el.btnModeCampaign.setAttribute('aria-selected', String(isCampaign));
    this.el.btnModeSandbox.setAttribute('aria-selected', String(isSandbox));
    this.el.btnModeCircuit.setAttribute('aria-selected', String(isCircuit));

    this.el.circuitViewport.classList.toggle('hidden', !isCircuit);
    this.el.dominoPaletteView.classList.toggle('hidden', isCircuit);
    this.el.circuitPaletteView.classList.toggle('hidden', !isCircuit);
    this.el.campaignView.classList.toggle('hidden', !isCampaign);
    this.el.sandboxView.classList.toggle('hidden', !isSandbox);
    this.el.circuitSideView.classList.toggle('hidden', !isCircuit);
    if (isCircuit) {
      this.el.partInspector.classList.add('hidden');
    }

    this.el.btnPlay.classList.toggle('hidden', isCircuit);
    this.el.speedGroup?.classList.toggle('hidden', isCircuit);
    this.el.btnVerify.classList.toggle('hidden', !isCampaign);
    this.el.btnPreserveEnergy.classList.toggle('hidden', isCircuit);
    this.el.btnTopView.classList.toggle('hidden', isCircuit);

    if (isCampaign) {
      if (this.el.metricEngine) this.el.metricEngine.textContent = 'Rapier3D WASM';
      this.loadLevel(this.currentLevelIndex);
    } else if (isSandbox) {
      if (this.el.metricEngine) this.el.metricEngine.textContent = 'Rapier3D WASM';
      this.editor.setAllowedTypes(null);
      this._renderPalette();
      this._syncEditorUI();
      if (!skipBlueprintUnlock) {
        // Unlock all current parts so user can remix freely in Sandbox
        const unlocked = this.runner.getBlueprint().map((p) => ({ ...p, locked: false }));
        this.runner.setBlueprint(unlocked);
      }
      this._updatePlayButton(this.runner.running);
      if (!silent) this.showToast('Sandbox mode — all mechanisms unlocked!');
    } else if (isCircuit) {
      if (this.el.metricEngine) this.el.metricEngine.textContent = '2D Digital Logic';
      this._syncCircuitUI();
      this._updateCircuitMetrics();
      requestAnimationFrame(() => {
        this.circuitEditor?.resize();
        this.circuitEditor?.fitView();
      });
    }
  }

  loadLevel(index) {
    this.verifier.cancel();
    this.currentLevelIndex = index;
    const lvl = CAMPAIGN_LEVELS[index];

    this.mode = 'campaign';
    this.el.btnModeCampaign.classList.add('active');
    this.el.btnModeSandbox.classList.remove('active');
    this.el.btnModeCircuit.classList.remove('active');
    this.el.circuitViewport.classList.add('hidden');
    this.el.dominoPaletteView.classList.remove('hidden');
    this.el.circuitPaletteView.classList.add('hidden');
    this.el.campaignView.classList.remove('hidden');
    this.el.sandboxView.classList.add('hidden');
    this.el.circuitSideView.classList.add('hidden');
    this.el.btnPlay.classList.remove('hidden');
    this.el.speedGroup?.classList.remove('hidden');
    this.el.btnVerify.classList.remove('hidden');
    this.el.btnPreserveEnergy.classList.remove('hidden');
    this.el.btnTopView.classList.remove('hidden');
    if (this.el.metricEngine) this.el.metricEngine.textContent = 'Rapier3D WASM';

    this.el.levelChapter.textContent = lvl.chapter;
    this.el.levelTitle.textContent = lvl.title;
    this.el.levelDesc.textContent = lvl.description;
    this.el.levelConcept.textContent = lvl.concept;
    this.el.hintBox.textContent = lvl.hint;
    this.el.hintBox.classList.add('hidden');
    this.el.victoryBanner.classList.add('hidden');

    this.editor.setAllowedTypes(lvl.allowedParts);
    this.editor.clearHistory();
    this.editor.setTool(lvl.allowedParts.length === 1 && lvl.allowedParts[0] === 'domino' ? 'brush' : 'place');
    this._renderPalette();
    this._renderTestCases(lvl);

    this.runner.setBlueprint([...lvl.fixedParts]);
    this.sceneManager.frameMachine(lvl.fixedParts);
    this._syncEditorUI();
  }

  _renderPalette() {
    const container = this.el.partList;
    container.innerHTML = '';

    const categories = [];
    for (const def of PART_DEFINITIONS) {
      if (!categories.includes(def.category)) categories.push(def.category);
    }

    for (const cat of categories) {
      const label = document.createElement('div');
      label.className = 'part-category-label';
      label.textContent = cat;
      container.appendChild(label);

      for (const def of PART_DEFINITIONS.filter((d) => d.category === cat)) {
        const locked = this.editor.allowedTypes && !this.editor.allowedTypes.has(def.type);
        const btn = document.createElement('button');
        btn.className = 'part-card';
        btn.dataset.type = def.type;
        if (locked) btn.classList.add('locked');
        if (this.editor.selectedType === def.type) btn.classList.add('selected');

        btn.innerHTML = `
          <div class="part-swatch" style="background:${def.swatch}">${def.icon}</div>
          <div class="part-info">
            <div class="part-name">${def.name}</div>
            <div class="part-role">${locked ? 'Unlocks in later level' : def.role}</div>
          </div>
        `;
        btn.addEventListener('click', () => {
          if (locked) return;
          this.editor.setSelectedType(def.type);
        });
        container.appendChild(btn);
      }
    }
  }

  _renderTestCases(level, states = []) {
    const list = this.el.testCasesList;
    list.innerHTML = '';
    level.testCases.forEach((tc, i) => {
      const st = states[i] || 'idle';
      const row = document.createElement('div');
      row.className = `test-case-row ${st}`;
      row.id = `tc-row-${i}`;
      const badgeText =
        st === 'pass' ? 'PASS' :
        st === 'fail' ? 'FAIL' :
        st === 'running' ? 'RUN…' : 'WAIT';
      row.innerHTML = `
        <div>
          <div class="test-case-name">${tc.name}</div>
          <div class="test-case-expect">${tc.expectLabel}</div>
        </div>
        <span class="test-badge">${badgeText}</span>
      `;
      list.appendChild(row);
    });
  }

  _renderBlueprints() {
    const list = this.el.blueprintList;
    list.innerHTML = '';
    for (const bp of SHOWCASE_BLUEPRINTS) {
      const card = document.createElement('button');
      card.className = 'blueprint-card';
      card.innerHTML = `
        <div class="blueprint-card-title">${bp.name}</div>
        <div class="blueprint-card-desc">${bp.description}</div>
      `;
      card.addEventListener('click', () => {
        this.verifier.cancel();
        this.editor.clearHistory();
        this.runner.setBlueprint(bp.parts.map((p) => ({ ...p, locked: false })));
        this.sceneManager.frameMachine(bp.parts);
        this.showToast(`Loaded "${bp.name}" — press Play!`);
      });
      list.appendChild(card);
    }
  }

  _openLevelModal() {
    const grid = this.el.levelGrid;
    grid.innerHTML = '';
    CAMPAIGN_LEVELS.forEach((lvl, idx) => {
      const done = this.completedLevels.has(lvl.id);
      const tile = document.createElement('button');
      tile.className = 'level-tile';
      if (idx === this.currentLevelIndex) tile.classList.add('current');
      if (done) tile.classList.add('completed');
      tile.innerHTML = `
        <div class="level-tile-head">
          <span class="level-tile-chapter">${lvl.chapter}</span>
          <span class="level-tile-check">${done ? '✓' : ''}</span>
        </div>
        <div class="level-tile-title">${lvl.title}</div>
        <div class="level-tile-sub">${lvl.subtitle}</div>
      `;
      tile.addEventListener('click', () => {
        this.loadLevel(idx);
        this.el.levelModal.classList.add('hidden');
      });
      grid.appendChild(tile);
    });
    this.el.levelModal.classList.remove('hidden');
  }

  _openJsonModal(mode, kind = 'blueprint') {
    this.jsonModalKind = kind;
    const isCircuit = kind === 'circuit';
    const isExport = mode === 'export';

    if (isExport) {
      this.el.jsonModalTitle.textContent = isCircuit
        ? 'Save Logic Circuit JSON'
        : 'Export Machine Blueprint JSON';
      this.el.jsonTextarea.value = isCircuit
        ? serializeCircuit(this.circuitEngine, { name: 'Unsolid Logic Circuit' })
        : serializeBlueprint(this.runner.getBlueprint(), { name: 'Unsolid Contraption' });
      this.el.btnJsonApply.classList.add('hidden');
      this.el.btnJsonFile.classList.add('hidden');
      this.el.btnJsonCopy.classList.remove('hidden');
      this.el.btnJsonDownload.classList.remove('hidden');
    } else {
      this.el.jsonModalTitle.textContent = isCircuit
        ? 'Load Logic Circuit JSON'
        : 'Import Machine Blueprint JSON';
      this.el.jsonTextarea.placeholder = isCircuit
        ? 'Paste Unsolid 2D circuit JSON here, or click "Open .json File"...'
        : 'Paste Unsolid machine blueprint JSON here, or click "Open .json File"...';
      this.el.jsonTextarea.value = '';
      this.el.btnJsonApply.textContent = isCircuit ? 'Load Circuit' : 'Load Blueprint';
      this.el.btnJsonApply.classList.remove('hidden');
      this.el.btnJsonFile.classList.remove('hidden');
      this.el.btnJsonCopy.classList.add('hidden');
      this.el.btnJsonDownload.classList.add('hidden');
    }
    this.el.jsonModal.classList.remove('hidden');
  }

  _applyJsonModal() {
    try {
      if (this.jsonModalKind === 'circuit') {
        const data = deserializeCircuit(this.el.jsonTextarea.value);
        this.setMode('circuit');
        this.circuitEngine?.load(data);
        this.circuitEditor?.setPlaceType(null);
        this.circuitEditor?.fitView();
        this._updateCircuitMetrics();
        this.el.jsonModal.classList.add('hidden');
        this.showToast(`Loaded "${data.name}" (${data.nodes.length} gates, ${data.wires.length} wires)`);
      } else {
        const { name, parts } = deserializeBlueprint(this.el.jsonTextarea.value);
        this.setMode('sandbox', { silent: true, skipBlueprintUnlock: true });
        this.editor.clearHistory();
        this.runner.setBlueprint(parts);
        this.sceneManager.frameMachine(parts);
        this.el.jsonModal.classList.add('hidden');
        this.showToast(`Loaded "${name}" (${parts.length} parts)`);
      }
    } catch (err) {
      this.showToast(err.message);
    }
  }

  _togglePlay() {
    if (this.mode === 'circuit') return;
    if (this.verifier.isRunning) {
      this.verifier.cancel();
      return;
    }
    const running = this.runner.togglePlay();
    this._updatePlayButton(running);
  }

  _resetMachine() {
    if (this.mode === 'circuit') {
      if (!this.circuitEngine) return;
      for (const n of this.circuitEngine.nodes) {
        if (n.type === 'SR_LATCH') n.state.q = 0;
      }
      this.circuitEngine.evaluate(false);
      this._updateCircuitMetrics();
      this.showToast('Reset 2D latches');
      return;
    }
    this.verifier.cancel();
    this.runner.reset();
    this._updatePlayButton(false);
    this.el.statusDot.className = 'status-dot idle';
    this.el.statusText.textContent = 'Reset to upright state';
  }

  _renderCircuitPalette() {
    const container = this.el.circuitPartList;
    if (!container) return;
    container.innerHTML = '';

    const categories = [];
    for (const def of CIRCUIT_PARTS) {
      if (!categories.includes(def.category)) categories.push(def.category);
    }

    for (const cat of categories) {
      const label = document.createElement('div');
      label.className = 'part-category-label';
      label.textContent = cat;
      container.appendChild(label);

      for (const def of CIRCUIT_PARTS.filter((d) => d.category === cat)) {
        const btn = document.createElement('button');
        btn.className = 'part-card';
        btn.dataset.circuitType = def.type;
        btn.innerHTML = `
          <div class="circuit-swatch" style="background:${def.color}">${def.short}</div>
          <div class="part-info">
            <div class="part-name">${def.name}</div>
            <div class="part-role">${def.role}</div>
          </div>
        `;
        btn.addEventListener('click', () => {
          const next = this.circuitEditor?.placeType === def.type ? null : def.type;
          this.circuitEditor?.setPlaceType(next);
        });
        container.appendChild(btn);
      }
    }
  }

  _renderCircuitPresets() {
    const list = this.el.circuitPresetList;
    if (!list) return;
    list.innerHTML = '';
    for (const preset of CIRCUIT_PRESETS) {
      const card = document.createElement('button');
      card.className = 'blueprint-card';
      card.innerHTML = `
        <div class="blueprint-card-title">${preset.name}</div>
        <div class="blueprint-card-desc">${preset.description}</div>
      `;
      card.addEventListener('click', () => {
        this.circuitEngine?.load(preset);
        this.circuitEditor?.setPlaceType(null);
        this.circuitEditor?.fitView();
        this._updateCircuitMetrics();
        this.showToast(`Loaded "${preset.name}" — toggle inputs live or click Convert to Dominoes!`);
      });
      list.appendChild(card);
    }
  }

  _syncCircuitUI() {
    const placing = Boolean(this.circuitEditor?.placeType);
    this.el.btnCircuitSelect?.classList.toggle('active', !placing);
    this.el.btnCircuitPlaceInd?.classList.toggle('active', placing);
    const cards = this.el.circuitPartList?.querySelectorAll('.part-card') || [];
    cards.forEach((c) => {
      c.classList.toggle('selected', c.dataset.circuitType === this.circuitEditor?.placeType);
    });
  }

  _updateCircuitMetrics() {
    if (!this.circuitEngine || this.mode !== 'circuit') return;
    const nodes = this.circuitEngine.nodes.length;
    const wires = this.circuitEngine.wires.length;
    const highOutputs = this.circuitEngine.nodes.filter((n) => n.type === 'OUTPUT' && n.state.value).length;

    this.el.metricParts.textContent = `${nodes} gates`;
    this.el.metricToppled.textContent = `${wires} wires`;
    this.el.metricBells.textContent = `${highOutputs} HIGH`;
    this.el.metricTime.textContent = 'Live';

    this.el.statusDot.className = 'status-dot running';
    this.el.statusText.textContent = '2D Digital Schematic live — click switches to toggle or Convert to Dominoes!';
  }

  _convertCircuitToDominoes() {
    if (!this.circuitEngine || this.circuitEngine.nodes.length === 0) {
      this.showToast('Add some gates or load a preset before converting!');
      return;
    }

    const compiled = compileCircuitToDominoes(this.circuitEngine);
    if (!compiled.parts.length) {
      this.showToast('Nothing to compile — add inputs, gates, or outputs!');
      return;
    }

    // Switch into Sandbox 3D workbench and load the compiled contraption!
    this.setMode('sandbox', { silent: true, skipBlueprintUnlock: true });
    this.editor.clearHistory();
    this.runner.setBlueprint(compiled.parts);
    this.sceneManager.frameMachine(compiled.parts);

    const { gates, bridges, dominoes, droppedCycles } = compiled.stats;
    const bridgeTxt = bridges > 0 ? `, ${bridges} 3D bridge${bridges === 1 ? '' : 's'}` : '';
    const cycleTxt = droppedCycles > 0 ? ` (${droppedCycles} feedback edge omitted)` : '';
    this.showToast(`Compiled to 3D Dominoes: ${gates} gates${bridgeTxt}, ${dominoes} dominoes${cycleTxt} — press Play!`);
  }

  async _runVerification() {
    if (this.mode !== 'campaign') return;
    if (this.verifier.isRunning) {
      this.verifier.cancel();
      return;
    }

    const lvl = CAMPAIGN_LEVELS[this.currentLevelIndex];
    const states = lvl.testCases.map(() => 'idle');
    this._renderTestCases(lvl, states);
    this.el.victoryBanner.classList.add('hidden');
    this.el.statusDot.className = 'status-dot verifying';
    this.el.statusText.textContent = `Testing ${lvl.title}…`;

    await this.verifier.verifyLevel(lvl, {
      onCaseStart: (i, tc) => {
        states[i] = 'running';
        this._renderTestCases(lvl, states);
        this.el.statusText.textContent = `Testing case ${i + 1}/${lvl.testCases.length}: ${tc.name}`;
      },
      onCaseResult: (i, res) => {
        states[i] = res.passed ? 'pass' : 'fail';
        this._renderTestCases(lvl, states);
      },
      onComplete: (allPassed) => {
        this._updatePlayButton(false);
        if (allPassed) {
          this.completedLevels.add(lvl.id);
          this._saveCompleted();
          this.el.statusDot.className = 'status-dot running';
          this.el.statusText.textContent = `${lvl.title} verified!`;
          this.el.victoryText.textContent =
            this.currentLevelIndex === CAMPAIGN_LEVELS.length - 1
              ? 'You built every mechanism from a single spark to Turing control flow! Explore Sandbox Mode to invent your own universal machines.'
              : 'All truth-table cases passed cleanly in 3D physics!';
          this.el.btnNextLevel.textContent =
            this.currentLevelIndex === CAMPAIGN_LEVELS.length - 1 ? 'Open Sandbox →' : 'Next Level →';
          this.el.victoryBanner.classList.remove('hidden');
        } else {
          this.el.statusDot.className = 'status-dot idle';
          this.el.statusText.textContent = 'Some test cases failed — adjust & retry!';
          this.showToast('Not quite yet — check the highlighted truth-table row!');
        }
      },
    });
  }

  _renderInspector(part) {
    if (!part) {
      this.el.partInspector.classList.add('hidden');
      return;
    }

    const def = getPartDef(part.type);
    this.el.inspTitle.textContent = `${def?.name || part.type}${part.locked ? ' (Fixed)' : ''}`;
    const body = this.el.inspBody;
    body.innerHTML = '';

    const props = part.props || {};
    const isPusher = part.type === 'pusher' || part.type === 'clock_pusher';

    if (isPusher) {
      const isActive = props.active !== false;
      const isClock = (props.repeatInterval ?? (part.type === 'clock_pusher' ? 3.5 : 0)) > 0;
      const repeatVal = props.repeatInterval ?? (part.type === 'clock_pusher' ? 3.5 : 0);
      const delayVal = props.delay ?? 0.25;
      const labelVal = props.label ?? (part.type === 'clock_pusher' ? 'CLK' : 'IN');

      // Active ON/OFF toggle (works on ALL pushers, including campaign inputs for manual Play testing!)
      const rowActive = document.createElement('div');
      rowActive.className = 'insp-row';
      rowActive.innerHTML = `<span>State</span>`;
      const btnActive = document.createElement('button');
      btnActive.className = `insp-toggle ${isActive ? 'on' : 'off'}`;
      btnActive.textContent = isActive ? 'ACTIVE · ON (1)' : 'INACTIVE · OFF (0)';
      btnActive.addEventListener('click', () => {
        const next = !isActive;
        this.editor.updatePartProps(part.id, { active: next }, { allowWhenLocked: true });
        this.audio.playLatchClick(next ? 1 : 0);
      });
      rowActive.appendChild(btnActive);
      body.appendChild(rowActive);

      if (!part.locked) {
        // Periodic Clock toggle
        const rowClock = document.createElement('div');
        rowClock.className = 'insp-row';
        rowClock.innerHTML = `<span>Mode</span>`;
        const btnClock = document.createElement('button');
        btnClock.className = `insp-toggle ${isClock ? 'on' : ''}`;
        btnClock.textContent = isClock ? 'Periodic CLK' : 'One-Shot';
        btnClock.addEventListener('click', () => {
          const nextRepeat = isClock ? 0 : 3.5;
          const nextLabel = !isClock && labelVal !== 'CLK' ? 'CLK' : labelVal;
          this.editor.updatePartProps(part.id, { repeatInterval: nextRepeat, label: nextLabel });
        });
        rowClock.appendChild(btnClock);
        body.appendChild(rowClock);

        if (isClock) {
          const rowPeriod = document.createElement('div');
          rowPeriod.className = 'insp-row';
          rowPeriod.innerHTML = `<span>Clock Period (s)</span>`;
          const inpPeriod = document.createElement('input');
          inpPeriod.type = 'number';
          inpPeriod.step = '0.2';
          inpPeriod.min = '0.8';
          inpPeriod.max = '30';
          inpPeriod.value = String(repeatVal);
          inpPeriod.addEventListener('change', () => {
            const v = Math.max(0.8, Number(inpPeriod.value) || 3.5);
            this.editor.updatePartProps(part.id, { repeatInterval: v });
          });
          rowPeriod.appendChild(inpPeriod);
          body.appendChild(rowPeriod);
        }

        const rowDelay = document.createElement('div');
        rowDelay.className = 'insp-row';
        rowDelay.innerHTML = `<span>Start Delay (s)</span>`;
        const inpDelay = document.createElement('input');
        inpDelay.type = 'number';
        inpDelay.step = '0.1';
        inpDelay.min = '0';
        inpDelay.max = '20';
        inpDelay.value = String(delayVal);
        inpDelay.addEventListener('change', () => {
          const v = Math.max(0, Number(inpDelay.value) || 0);
          this.editor.updatePartProps(part.id, { delay: v });
        });
        rowDelay.appendChild(inpDelay);
        body.appendChild(rowDelay);

        const rowLabel = document.createElement('div');
        rowLabel.className = 'insp-row';
        rowLabel.innerHTML = `<span>Label</span>`;
        const inpLabel = document.createElement('input');
        inpLabel.type = 'text';
        inpLabel.maxLength = 8;
        inpLabel.value = labelVal;
        inpLabel.addEventListener('change', () => {
          this.editor.updatePartProps(part.id, { label: inpLabel.value.trim() || 'IN' });
        });
        rowLabel.appendChild(inpLabel);
        body.appendChild(rowLabel);
      }
    } else if (part.type === 'rocker') {
      const curBit = props.initialState ? 1 : 0;
      const rowBit = document.createElement('div');
      rowBit.className = 'insp-row';
      rowBit.innerHTML = `<span>Initial Bit</span>`;
      const btnBit = document.createElement('button');
      btnBit.className = `insp-toggle ${curBit ? 'on' : ''}`;
      btnBit.textContent = curBit ? 'State 1 (Right)' : 'State 0 (Left)';
      btnBit.disabled = Boolean(part.locked);
      btnBit.addEventListener('click', () => {
        const next = curBit ? 0 : 1;
        this.editor.updatePartProps(part.id, { initialState: next });
        this.audio.playLatchClick(next);
      });
      rowBit.appendChild(btnBit);
      body.appendChild(rowBit);
    } else if (part.type === 'splitter' || part.type === 'bridge' || part.type === 'blocker' || part.type === 'and_gate') {
      const isReset = Boolean(props.resettable);
      const rowReset = document.createElement('div');
      rowReset.className = 'insp-row';
      rowReset.innerHTML = `<span>Hinged / Auto-Reset</span>`;
      const btnReset = document.createElement('button');
      btnReset.className = `insp-toggle ${isReset ? 'on' : ''}`;
      btnReset.textContent = isReset ? 'Hinged (Resettable)' : 'One-Shot';
      btnReset.disabled = Boolean(part.locked);
      btnReset.addEventListener('click', () => {
        this.editor.updatePartProps(part.id, { resettable: !isReset });
        this.audio.playLatchClick(!isReset ? 1 : 0);
      });
      rowReset.appendChild(btnReset);
      body.appendChild(rowReset);
    } else if (part.type === 'bell' && !part.locked) {
      const rowLabel = document.createElement('div');
      rowLabel.className = 'insp-row';
      rowLabel.innerHTML = `<span>Label</span>`;
      const inpLabel = document.createElement('input');
      inpLabel.type = 'text';
      inpLabel.maxLength = 8;
      inpLabel.value = props.label || 'OUT';
      inpLabel.addEventListener('change', () => {
        this.editor.updatePartProps(part.id, { label: inpLabel.value.trim() || 'OUT' });
      });
      rowLabel.appendChild(inpLabel);
      body.appendChild(rowLabel);
    }

    this.el.btnInspRotate.disabled = Boolean(part.locked);
    this.el.btnInspDelete.disabled = Boolean(part.locked);
    this.el.partInspector.classList.remove('hidden');
  }

  _syncEditorUI() {
    this.el.btnToolPlace.classList.toggle('active', this.editor.tool === 'place');
    this.el.btnToolBrush.classList.toggle('active', this.editor.tool === 'brush');
    this.el.btnToolSelect.classList.toggle('active', this.editor.tool === 'select');
    this.el.btnDeleteMode.classList.toggle('active', this.editor.tool === 'erase');
    this.el.btnSnapGrid.classList.toggle('active', this.editor.snapToGrid);
    this.el.btnSnapFree.classList.toggle('active', !this.editor.snapToGrid);

    const cards = this.el.partList.querySelectorAll('.part-card');
    cards.forEach((c) => {
      c.classList.toggle('selected', c.dataset.type === this.editor.selectedType);
    });
  }

  _updatePlayButton(running) {
    this.el.btnPlay.classList.toggle('running', running);
    this.el.btnPlay.querySelector('.icon').textContent = running ? '⏸' : '▶';
    this.el.btnPlay.querySelector('.label').textContent = running ? 'Pause' : 'Play';
  }

  _updateMetrics(m) {
    this.el.metricParts.textContent = String(m.parts);
    this.el.metricToppled.textContent = String(m.toppled);
    this.el.metricBells.textContent = String(m.bells);
    this.el.metricTime.textContent = `${m.simTime.toFixed(2)}s`;

    if (!this.verifier.isRunning) {
      this._updatePlayButton(m.running);
      this.el.statusDot.className = `status-dot ${m.running ? 'running' : 'idle'}`;
      if (m.running) {
        this.el.statusText.textContent = 'Simulating 3D physics… (click Pushers to pulse)';
      }
    }
  }

  showToast(message) {
    this.el.toast.textContent = message;
    this.el.toast.classList.remove('hidden');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.el.toast.classList.add('hidden');
    }, 2800);
  }
}
