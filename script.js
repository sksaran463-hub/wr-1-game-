'use strict';

/**
 * Canoe Challenge G0263
 * Single-screen 2D HTML5 Canvas river racing game.
 */

const CONFIG = Object.freeze({
  LOGICAL_WIDTH: 1200,
  LOGICAL_HEIGHT: 720,
  MAX_DT: 0.05,
  PLAYER: {
    WIDTH: 36,
    HEIGHT: 78,
    BASE_FORWARD_SPEED: 220,
    MIN_FORWARD_SPEED: 105,
    MAX_FORWARD_SPEED: 410,
    FORWARD_ACCEL: 310,
    BRAKE_DECEL: 340,
    WATER_DRAG: 2.2,
    STEER_ACCEL: 820,
    LATERAL_DRAG: 4.8,
    DRIFT_RECOVERY_DRAG: 6.4,
    STEER_TORQUE: 6.8,
    ANGULAR_DAMPING: 7.5,
    MAX_YAW: 0.44,
    MAX_VX: 340,
    MAX_VY: 220,
    MAX_ANGULAR_VEL: 2.8,
    BOOST_MULTIPLIER: 1.55,
    BOOST_STAMINA_COST: 34,
    STAMINA_REGEN: 18,
    MAX_STAMINA: 100,
    MAX_HEALTH: 100,
    INVULN_DURATION: 1.15
  },
  SCORING: {
    DISTANCE_RATE: 0.25,
    GATE_BONUS: 150,
    PICKUP_BONUS: 100,
    LEVEL_CLEAR_BONUS: 500
  },
  WATER: {
    RIPPLE_COUNT: 32,
    BANK_TREE_SPACING: 115
  }
});

const LEVEL_CONFIGS = Object.freeze({
  1: {
    id: 1,
    name: 'Pinewood Rapids',
    subtitle: 'Wide riverbanks, gentle currents, and forgiving slalom gates.',
    targetDistance: 2600,
    timeLimit: 52,
    riverWidthRatio: 0.66,
    currentSpeed: 150,
    obstacleInterval: 1.1,
    maxObstacles: 14,
    gateInterval: 2.7,
    pickupInterval: 4.6,
    weights: { rock: 0.55, log: 0.35, whirlpool: 0.1 },
    palette: {
      waterTop: '#16699e',
      waterBottom: '#0f4c75',
      currentLine: 'rgba(186, 230, 253, 0.28)',
      shore: '#c8b083',
      bank: '#2f6b3c',
      treeDark: '#1b4332',
      treeLight: '#2d6a4f'
    }
  },
  2: {
    id: 2,
    name: 'Thunder Gorge',
    subtitle: 'Narrow canyon walls, surging currents, and fierce whirlpools.',
    targetDistance: 3600,
    timeLimit: 58,
    riverWidthRatio: 0.52,
    currentSpeed: 205,
    obstacleInterval: 0.78,
    maxObstacles: 22,
    gateInterval: 2.35,
    pickupInterval: 4.1,
    weights: { rock: 0.44, log: 0.3, whirlpool: 0.26 },
    palette: {
      waterTop: '#124e78',
      waterBottom: '#0b324f',
      currentLine: 'rgba(147, 197, 253, 0.32)',
      shore: '#7f786d',
      bank: '#28453b',
      treeDark: '#142b24',
      treeLight: '#22473b'
    }
  }
});

const GAME_STATES = Object.freeze({
  MENU: 'MENU',
  PLAYING: 'PLAYING',
  PAUSED: 'PAUSED',
  LEVEL_COMPLETE: 'LEVEL_COMPLETE',
  GAME_OVER: 'GAME_OVER',
  VICTORY: 'VICTORY'
});

function createInitialGameState(levelId = 1) {
  const level = LEVEL_CONFIGS[levelId] || LEVEL_CONFIGS[1];
  return {
    screen: GAME_STATES.MENU,
    currentLevel: level.id,
    score: 0,
    distance: 0,
    timeRemaining: level.timeLimit,
    elapsedTime: 0,
    combo: 0,
    gatesCleared: 0,
    cameraShake: 0,
    assetsLoaded: false,
    loadProgress: 0
  };
}

class AssetLoader {
  constructor() {
    this.images = new Map();
  }

  _svgToDataUrl(svg) {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
  }

  _loadImage(key, svgMarkup) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        this.images.set(key, img);
        resolve(img);
      };
      img.onerror = (err) => reject(new Error(`Failed to load asset "${key}": ${err}`));
      img.src = this._svgToDataUrl(svgMarkup);
    });
  }

  async loadAll(onProgress) {
    const definitions = {
      canoe: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 136">
          <!-- Hull shadow & outer shell -->
          <path d="M32 3 C49 26 54 55 54 68 C54 81 49 110 32 133 C15 110 10 81 10 68 C10 55 15 26 32 3 Z" fill="#ea580c" stroke="#7c2d12" stroke-width="3.5"/>
          <!-- Racing bow & stern deck caps -->
          <path d="M32 5 C40 16 44 26 45 34 L19 34 C20 26 24 16 32 5 Z" fill="#facc15"/>
          <path d="M32 131 C40 120 44 110 45 102 L19 102 C20 110 24 120 32 131 Z" fill="#facc15"/>
          <!-- Inner cockpit -->
          <path d="M32 18 C42 35 45 55 45 68 C45 81 42 101 32 118 C22 101 19 81 19 68 C19 55 22 35 32 18 Z" fill="#7c2d12"/>
          <!-- Wooden gunwale trim & thwarts -->
          <rect x="19" y="45" width="26" height="6" rx="2.5" fill="#d97706"/>
          <rect x="19" y="84" width="26" height="6" rx="2.5" fill="#d97706"/>
          <!-- Paddler shoulders / lifejacket -->
          <rect x="20" y="57" width="24" height="16" rx="7" fill="#0284c7" stroke="#0f172a" stroke-width="2"/>
          <!-- Paddler helmet -->
          <circle cx="32" cy="65" r="8.5" fill="#f8fafc" stroke="#0f172a" stroke-width="2.2"/>
          <path d="M26 62 Q32 57 38 62" fill="none" stroke="#38bdf8" stroke-width="2.5" stroke-linecap="round"/>
        </svg>`,
      rock: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80">
          <polygon points="16,58 8,36 24,14 54,10 72,34 64,62 36,70" fill="#64748b" stroke="#334155" stroke-width="4"/>
          <polygon points="24,14 54,10 46,34 22,36" fill="#94a3b8"/>
        </svg>`,
      log: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 40">
          <rect x="6" y="8" width="108" height="24" rx="10" fill="#7c4a2d" stroke="#451a03" stroke-width="3"/>
          <line x1="22" y1="15" x2="54" y2="15" stroke="#a16207" stroke-width="2.5" stroke-linecap="round"/>
          <line x1="68" y1="24" x2="98" y2="24" stroke="#a16207" stroke-width="2.5" stroke-linecap="round"/>
          <ellipse cx="14" cy="20" rx="5" ry="9" fill="#d6a56e" stroke="#451a03" stroke-width="2"/>
        </svg>`,
      pickup: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
          <circle cx="24" cy="24" r="19" fill="#10b981" stroke="#ecfdf5" stroke-width="3"/>
          <path d="M26 11 L15 26 H23 L21 37 L33 22 H25 Z" fill="#fef08a"/>
        </svg>`
    };

    const entries = Object.entries(definitions);
    let loaded = 0;

    await Promise.all(
      entries.map(async ([key, svg]) => {
        await this._loadImage(key, svg);
        loaded += 1;
        if (onProgress) {
          onProgress(loaded / entries.length);
        }
      })
    );
  }

  get(key) {
    return this.images.get(key) || null;
  }
}

class InputHandler {
  constructor(canvas, onFocusLost = null) {
    this.canvas = canvas;
    this.onFocusLost = onFocusLost;
    this.keys = new Set();
    this.justPressed = new Set();
    this.pointer = {
      active: false,
      justPressed: false,
      rightBoost: false,
      clientX: 0,
      clientY: 0,
      logicalX: null,
      logicalY: null
    };

    this._onKeyDown = (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      // Prevent duplicate action triggers from OS key auto-repeat
      if (e.repeat) {
        return;
      }
      if (!this.keys.has(e.code)) {
        this.justPressed.add(e.code);
      }
      this.keys.add(e.code);
    };

    this._onKeyUp = (e) => {
      this.keys.delete(e.code);
    };

    this._onPointerDown = (e) => {
      if (this.canvas && typeof this.canvas.focus === 'function') {
        this.canvas.focus({ preventScroll: true });
      }
      if (e.button === 2) {
        this.pointer.rightBoost = true;
      } else {
        if (!this.pointer.active) {
          this.pointer.justPressed = true;
        }
        this.pointer.active = true;
      }
      this.updatePointerFromEvent(e);
    };

    this._onPointerMove = (e) => {
      if (this.pointer.active || this.pointer.rightBoost) {
        this.updatePointerFromEvent(e);
      }
    };

    this._onPointerUp = (e) => {
      if (e.button === 2) {
        this.pointer.rightBoost = false;
      } else {
        this.pointer.active = false;
        this.pointer.logicalX = null;
        this.pointer.logicalY = null;
      }
    };

    this._onContextMenu = (e) => {
      e.preventDefault();
    };

    this._onWindowBlur = () => {
      this.resetAllInputs();
      if (this.onFocusLost) {
        this.onFocusLost(false);
      }
    };

    this._onVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        this.resetAllInputs();
        if (this.onFocusLost) {
          this.onFocusLost(true);
        }
      }
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onWindowBlur);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this._onVisibilityChange);
    }
    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    this.canvas.addEventListener('contextmenu', this._onContextMenu);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onWindowBlur);
  }

  destroy() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onWindowBlur);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this._onVisibilityChange);
    }
    this.canvas.removeEventListener('pointerdown', this._onPointerDown);
    this.canvas.removeEventListener('contextmenu', this._onContextMenu);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onWindowBlur);
  }

  resetAllInputs() {
    this.keys.clear();
    this.justPressed.clear();
    this.pointer.active = false;
    this.pointer.justPressed = false;
    this.pointer.rightBoost = false;
    this.pointer.logicalX = null;
    this.pointer.logicalY = null;
  }

  clientToLogical(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return { x: null, y: null };
    }
    const rawX = ((clientX - rect.left) / rect.width) * CONFIG.LOGICAL_WIDTH;
    const rawY = ((clientY - rect.top) / rect.height) * CONFIG.LOGICAL_HEIGHT;
    return {
      x: Math.max(0, Math.min(CONFIG.LOGICAL_WIDTH, rawX)),
      y: Math.max(0, Math.min(CONFIG.LOGICAL_HEIGHT, rawY))
    };
  }

  updatePointerFromEvent(e) {
    this.pointer.clientX = e.clientX;
    this.pointer.clientY = e.clientY;
    const logical = this.clientToLogical(e.clientX, e.clientY);
    this.pointer.logicalX = logical.x;
    this.pointer.logicalY = logical.y;
  }

  isDown(code) {
    return this.keys.has(code);
  }

  consumeJustPressed(code) {
    if (this.justPressed.has(code)) {
      this.justPressed.delete(code);
      return true;
    }
    return false;
  }

  consumePointerJustPressed() {
    if (this.pointer.justPressed) {
      this.pointer.justPressed = false;
      return true;
    }
    return false;
  }

  clearFrameJustPressed() {
    this.justPressed.clear();
    this.pointer.justPressed = false;
  }

  getSteeringAxis(playerX) {
    let axis = 0;
    if (this.isDown('ArrowLeft') || this.isDown('KeyA')) axis -= 1;
    if (this.isDown('ArrowRight') || this.isDown('KeyD')) axis += 1;

    if (axis === 0 && this.pointer.active && this.pointer.logicalX !== null) {
      const diff = this.pointer.logicalX - playerX;
      if (Math.abs(diff) > 10) {
        axis = Math.max(-1, Math.min(1, diff / 80));
      }
    }
    return axis;
  }

  getThrottleAxis(playerY = CONFIG.LOGICAL_HEIGHT * 0.74) {
    let axis = 0;
    if (this.isDown('ArrowUp') || this.isDown('KeyW')) axis += 1;
    if (this.isDown('ArrowDown') || this.isDown('KeyS')) axis -= 1;

    if (axis === 0 && this.pointer.active && this.pointer.logicalY !== null) {
      const diffY = playerY - this.pointer.logicalY;
      if (diffY > 35) {
        axis = 1;
      } else if (diffY < -55) {
        axis = -1;
      } else {
        axis = 0.5;
      }
    }
    return axis;
  }

  isBoosting() {
    return (
      this.isDown('Space') ||
      this.isDown('ShiftLeft') ||
      this.isDown('ShiftRight') ||
      this.pointer.rightBoost
    );
  }

  getInputSnapshot(playerX, playerY) {
    return {
      steerAxis: this.getSteeringAxis(playerX),
      throttleAxis: this.getThrottleAxis(playerY),
      boostActive: this.isBoosting(),
      pointerActive: this.pointer.active,
      pointerLogicalX: this.pointer.logicalX,
      pointerLogicalY: this.pointer.logicalY,
      activeKeys: Array.from(this.keys)
    };
  }
}

class ParticleSystem {
  constructor() {
    this.particles = [];
  }

  emit(x, y, vx, vy, radius, color, life) {
    this.particles.push({ x, y, vx, vy, radius, color, life, maxLife: life });
  }

  emitSplash(x, y, count = 8, color = 'rgba(224, 242, 254, 0.85)') {
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 40 + Math.random() * 140;
      this.emit(
        x,
        y,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        2 + Math.random() * 4,
        color,
        0.35 + Math.random() * 0.3
      );
    }
  }

  update(dt, scrollSpeed) {
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += (p.vy + scrollSpeed * 0.45) * dt;
    }
  }

  render(ctx) {
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  clear() {
    this.particles.length = 0;
  }
}

class RiverScene {
  constructor() {
    this.scrollOffset = 0;
    this.time = 0;
    this.ripples = [];
    this.flowChevrons = [];
    this.currentZones = [];
    this.trees = [];
    this.bankTufts = [];
    this._initDecor();
  }

  _initDecor() {
    this.ripples = [];
    for (let i = 0; i < CONFIG.WATER.RIPPLE_COUNT; i += 1) {
      this.ripples.push({
        xNorm: 0.05 + Math.random() * 0.9,
        y: Math.random() * CONFIG.LOGICAL_HEIGHT,
        length: 28 + Math.random() * 44,
        speedScale: 0.85 + Math.random() * 0.45,
        alpha: 0.16 + Math.random() * 0.18
      });
    }

    // Animated directional flow chevrons (3 clean lanes)
    this.flowChevrons = [];
    const lanes = [0.22, 0.5, 0.78];
    for (const lane of lanes) {
      for (let i = 0; i < 4; i += 1) {
        this.flowChevrons.push({
          xNorm: lane,
          y: (i / 4) * CONFIG.LOGICAL_HEIGHT + Math.random() * 40,
          speedScale: lane === 0.5 ? 1.25 : 0.95
        });
      }
    }

    // Distinct directional current zones: favorable, opposing, and cross currents
    this.currentZones = [
      { kind: 'favorable', xNorm: 0.5, y: 110, width: 132, height: 240, dirX: 0, dirY: 1, strength: 135, speedBias: 85, flowPhase: 0 },
      { kind: 'cross_right', xNorm: 0.28, y: 410, width: 145, height: 185, dirX: 0.94, dirY: 0.2, strength: 250, speedBias: 15, flowPhase: 0.3 },
      { kind: 'opposing', xNorm: 0.72, y: 650, width: 125, height: 210, dirX: 0, dirY: -1, strength: 145, speedBias: -75, flowPhase: 0.6 },
      { kind: 'cross_left', xNorm: 0.55, y: 920, width: 145, height: 185, dirX: -0.94, dirY: 0.2, strength: 250, speedBias: 15, flowPhase: 0.15 }
    ];

    this.trees = [];
    const count = Math.ceil(CONFIG.LOGICAL_HEIGHT / CONFIG.WATER.BANK_TREE_SPACING) + 2;
    for (let i = 0; i < count; i += 1) {
      this.trees.push({
        y: i * CONFIG.WATER.BANK_TREE_SPACING,
        leftOffset: 34 + Math.random() * 72,
        rightOffset: 34 + Math.random() * 72,
        radius: 20 + Math.random() * 14,
        hasRock: Math.random() < 0.45
      });
    }

    this.bankTufts = [];
    for (let i = 0; i < 18; i += 1) {
      this.bankTufts.push({
        side: i % 2 === 0 ? -1 : 1,
        offset: 28 + Math.random() * 90,
        y: Math.random() * CONFIG.LOGICAL_HEIGHT,
        size: 6 + Math.random() * 6
      });
    }
  }

  getRiverBounds(levelConfig) {
    const riverWidth = CONFIG.LOGICAL_WIDTH * levelConfig.riverWidthRatio;
    const left = (CONFIG.LOGICAL_WIDTH - riverWidth) * 0.5;
    const right = left + riverWidth;
    return { left, right, width: riverWidth };
  }

  _getBankContour(y, side) {
    const phase = (y - this.scrollOffset) * 0.0085;
    return Math.sin(phase + (side > 0 ? 1.4 : 0)) * 10;
  }

  getChannelBoundsAt(y, levelConfig) {
    const base = this.getRiverBounds(levelConfig);
    const left = base.left + this._getBankContour(y, -1);
    const right = base.right + this._getBankContour(y, 1);
    return { left, right, width: right - left };
  }

  getCurrentForceAt(x, y, levelConfig) {
    const { left, width } = this.getRiverBounds(levelConfig);
    for (const cz of this.currentZones) {
      const cx = left + cz.xNorm * width;
      if (
        Math.abs(x - cx) <= cz.width * 0.5 &&
        y >= cz.y &&
        y <= cz.y + cz.height
      ) {
        return {
          fx: cz.dirX * cz.strength,
          fy: cz.dirY * cz.strength,
          speedBias: cz.speedBias,
          kind: cz.kind
        };
      }
    }
    return { fx: 0, fy: 0, speedBias: 0, kind: null };
  }

  update(dt, flowSpeed) {
    this.time += dt;
    this.scrollOffset = (this.scrollOffset + flowSpeed * dt) % (Math.PI * 2 / 0.0085);

    for (const r of this.ripples) {
      r.y += flowSpeed * r.speedScale * dt;
      if (r.y > CONFIG.LOGICAL_HEIGHT + 50) {
        r.y = -50;
        r.xNorm = 0.05 + Math.random() * 0.9;
      }
    }

    for (const c of this.flowChevrons) {
      c.y += flowSpeed * c.speedScale * dt;
      if (c.y > CONFIG.LOGICAL_HEIGHT + 30) {
        c.y = -30;
      }
    }

    for (const cz of this.currentZones) {
      cz.y += flowSpeed * 0.85 * dt;
      cz.flowPhase = (cz.flowPhase + dt * 1.4) % 1;
      if (cz.y > CONFIG.LOGICAL_HEIGHT + 60) {
        cz.y = -cz.height - 120;
        cz.xNorm = 0.22 + Math.random() * 0.56;
      }
    }

    const wrapHeight = (Math.ceil(CONFIG.LOGICAL_HEIGHT / CONFIG.WATER.BANK_TREE_SPACING) + 2) * CONFIG.WATER.BANK_TREE_SPACING;
    for (const t of this.trees) {
      t.y += flowSpeed * dt;
      if (t.y > CONFIG.LOGICAL_HEIGHT + 60) {
        t.y -= wrapHeight;
      }
    }

    for (const tuft of this.bankTufts) {
      tuft.y += flowSpeed * dt;
      if (tuft.y > CONFIG.LOGICAL_HEIGHT + 20) {
        tuft.y = -20;
      }
    }
  }

  render(ctx, levelConfig, distanceRemaining) {
    const { left, right, width } = this.getRiverBounds(levelConfig);
    const { palette } = levelConfig;

    // 1. Outer layered riverbank terrain
    ctx.fillStyle = palette.bank;
    ctx.fillRect(0, 0, CONFIG.LOGICAL_WIDTH, CONFIG.LOGICAL_HEIGHT);

    // Subtle grass tufts on banks
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    for (const tuft of this.bankTufts) {
      const tx = tuft.side < 0
        ? Math.max(12, left - 28 - tuft.offset)
        : Math.min(CONFIG.LOGICAL_WIDTH - 12, right + 28 + tuft.offset);
      ctx.beginPath();
      ctx.ellipse(tx, tuft.y, tuft.size * 1.4, tuft.size * 0.7, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Contoured sandy/rocky shoreline + water channel
    const step = 24;
    const shoreWidth = 22;

    // Shoreline polygon
    ctx.fillStyle = palette.shore;
    ctx.beginPath();
    ctx.moveTo(left - shoreWidth + this._getBankContour(0, -1), 0);
    for (let y = step; y <= CONFIG.LOGICAL_HEIGHT; y += step) {
      ctx.lineTo(left - shoreWidth + this._getBankContour(y, -1), y);
    }
    for (let y = CONFIG.LOGICAL_HEIGHT; y >= 0; y -= step) {
      ctx.lineTo(right + shoreWidth + this._getBankContour(y, 1), y);
    }
    ctx.closePath();
    ctx.fill();

    // Water channel polygon with depth gradient
    const waterGrad = ctx.createLinearGradient(left, 0, right, 0);
    waterGrad.addColorStop(0, palette.waterTop);
    waterGrad.addColorStop(0.5, palette.waterBottom);
    waterGrad.addColorStop(1, palette.waterTop);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(left + this._getBankContour(0, -1), 0);
    for (let y = step; y <= CONFIG.LOGICAL_HEIGHT; y += step) {
      ctx.lineTo(left + this._getBankContour(y, -1), y);
    }
    for (let y = CONFIG.LOGICAL_HEIGHT; y >= 0; y -= step) {
      ctx.lineTo(right + this._getBankContour(y, 1), y);
    }
    ctx.closePath();
    ctx.fillStyle = waterGrad;
    ctx.fill();
    ctx.clip();

    // 3. Directional Current Zones (favorable, opposing, and cross currents)
    for (const cz of this.currentZones) {
      const cx = left + cz.xNorm * width;
      const zoneLeft = cx - cz.width * 0.5;
      const isFavorable = cz.kind === 'favorable';
      const isOpposing = cz.kind === 'opposing';

      const rgb = isFavorable
        ? '56, 189, 248'
        : isOpposing
          ? '251, 146, 60'
          : '250, 204, 21';

      const czGrad = ctx.createLinearGradient(0, cz.y, 0, cz.y + cz.height);
      czGrad.addColorStop(0, `rgba(${rgb}, 0)`);
      czGrad.addColorStop(0.18, `rgba(${rgb}, 0.18)`);
      czGrad.addColorStop(0.82, `rgba(${rgb}, 0.18)`);
      czGrad.addColorStop(1, `rgba(${rgb}, 0)`);

      ctx.fillStyle = czGrad;
      ctx.fillRect(zoneLeft, cz.y, cz.width, cz.height);

      // Subtle dashed zone borders
      ctx.strokeStyle = `rgba(${rgb}, 0.42)`;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([7, 9]);
      ctx.beginPath();
      ctx.moveTo(zoneLeft, cz.y + 16);
      ctx.lineTo(zoneLeft, cz.y + cz.height - 16);
      ctx.moveTo(zoneLeft + cz.width, cz.y + 16);
      ctx.lineTo(zoneLeft + cz.width, cz.y + cz.height - 16);
      ctx.stroke();
      ctx.setLineDash([]);

      // Animated directional flow chevrons inside the zone
      const angle = Math.atan2(cz.dirY, cz.dirX);
      const cols = 2;
      const rows = 4;
      ctx.strokeStyle = `rgba(${rgb}, 0.78)`;
      ctx.lineWidth = 2.4;
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const tRow = ((r + cz.flowPhase * (cz.dirY < 0 ? -1 : 1) + rows) % rows) / rows;
          const tCol = Math.abs(cz.dirX) > 0.3
            ? ((c + cz.flowPhase * Math.sign(cz.dirX) + cols) % cols) / cols
            : (c + 0.5) / cols;
          const ax = zoneLeft + 20 + tCol * (cz.width - 40);
          const ay = cz.y + 24 + tRow * (cz.height - 48);

          ctx.save();
          ctx.translate(ax, ay);
          ctx.rotate(angle);
          ctx.beginPath();
          ctx.moveTo(-6, -7);
          ctx.lineTo(5, 0);
          ctx.lineTo(-6, 7);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // 4. Flowing water streamlines
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (const r of this.ripples) {
      const rx = left + r.xNorm * width;
      ctx.strokeStyle = `rgba(186, 230, 253, ${r.alpha})`;
      ctx.beginPath();
      ctx.moveTo(rx, r.y);
      ctx.lineTo(rx, r.y + r.length);
      ctx.stroke();
    }

    // 5. Ambient downstream directional flow chevrons
    ctx.lineWidth = 2.2;
    for (const c of this.flowChevrons) {
      const cx = left + c.xNorm * width;
      const force = this.getCurrentForceAt(cx, c.y, levelConfig);
      if (force.kind !== null) continue; // Zone renders its own directional chevrons
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.26)';
      ctx.beginPath();
      ctx.moveTo(cx - 10, c.y - 6);
      ctx.lineTo(cx, c.y + 4);
      ctx.lineTo(cx + 10, c.y - 6);
      ctx.stroke();
    }

    // 6. Visible Finish Area when approaching end of level
    if (distanceRemaining <= 520) {
      const finishY = CONFIG.LOGICAL_HEIGHT * 0.72 - distanceRemaining * 1.1;
      if (finishY > -90 && finishY < CONFIG.LOGICAL_HEIGHT + 90) {
        this._renderFinishArea(ctx, left, right, width, finishY);
      }
    }

    // Gentle shoreline foam
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.28)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(left + this._getBankContour(0, -1) + 2, 0);
    for (let y = step; y <= CONFIG.LOGICAL_HEIGHT; y += step) {
      ctx.lineTo(left + this._getBankContour(y, -1) + 2, y);
    }
    ctx.moveTo(right + this._getBankContour(0, 1) - 2, 0);
    for (let y = step; y <= CONFIG.LOGICAL_HEIGHT; y += step) {
      ctx.lineTo(right + this._getBankContour(y, 1) - 2, y);
    }
    ctx.stroke();

    ctx.restore();

    // 7. Layered bankside trees and shoreline boulders
    for (const t of this.trees) {
      const lx = Math.max(26, left - shoreWidth - t.leftOffset);
      const rx = Math.min(CONFIG.LOGICAL_WIDTH - 26, right + shoreWidth + t.rightOffset);
      this._renderTree(ctx, lx, t.y, t.radius, palette);
      this._renderTree(ctx, rx, t.y, t.radius, palette);

      if (t.hasRock) {
        ctx.fillStyle = '#64748b';
        ctx.beginPath();
        ctx.arc(left - 10, t.y + 18, 7, 0, Math.PI * 2);
        ctx.arc(right + 10, t.y - 14, 6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  _renderTree(ctx, x, y, radius, palette) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.beginPath();
    ctx.arc(x + 5, y + 6, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = palette.treeDark;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = palette.treeLight;
    ctx.beginPath();
    ctx.arc(x - radius * 0.18, y - radius * 0.18, radius * 0.65, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.arc(x - radius * 0.26, y - radius * 0.28, radius * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }

  _renderFinishArea(ctx, left, right, width, y) {
    // Celebratory finish zone tint beyond the line
    const zoneGrad = ctx.createLinearGradient(0, y - 90, 0, y);
    zoneGrad.addColorStop(0, 'rgba(52, 211, 153, 0.28)');
    zoneGrad.addColorStop(1, 'rgba(52, 211, 153, 0.05)');
    ctx.fillStyle = zoneGrad;
    ctx.fillRect(left, y - 90, width, 90);

    // Checkered finish banner
    const squares = 18;
    const sqW = width / squares;
    for (let i = 0; i < squares; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#0f172a';
      ctx.fillRect(left + i * sqW, y - 10, sqW, 10);
      ctx.fillStyle = i % 2 === 0 ? '#0f172a' : '#ffffff';
      ctx.fillRect(left + i * sqW, y, sqW, 10);
    }

    // Center "FINISH" pill
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    const labelW = 104;
    const labelH = 24;
    const cx = left + width * 0.5;
    ctx.beginPath();
    ctx.roundRect(cx - labelW * 0.5, y - labelH * 0.5, labelW, labelH, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fef08a';
    ctx.font = 'bold 12px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('FINISH', cx, y + 1);
    ctx.restore();

    // Anchor buoys on left and right banks
    for (const bx of [left + 14, right - 14]) {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(bx, y, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  }
}

class Canoe {
  constructor() {
    this.reset();
  }

  reset() {
    this.x = CONFIG.LOGICAL_WIDTH * 0.5;
    this.y = CONFIG.LOGICAL_HEIGHT * 0.74;
    this.vx = 0;
    this.vy = 0;
    this.forwardSpeed = CONFIG.PLAYER.BASE_FORWARD_SPEED;
    this.angle = 0;
    this.angularVelocity = 0;
    this.health = CONFIG.PLAYER.MAX_HEALTH;
    this.stamina = CONFIG.PLAYER.MAX_STAMINA;
    this.invulnTimer = 0;
    this.paddlePhase = 0;
    this.bobPhase = 0;
    this.isBoosting = false;

    // Paddling rhythm timing mechanic
    this.beatPhase = 0;
    this.beatDuration = 1.0;
    this.sweetSpotStart = 0.68;
    this.sweetSpotEnd = 0.92;
    this.strokeCooldown = 0;
    this.strokeAuthorityTimer = 0;
    this.lastStrokeResult = null;
    this.feedbackTimer = 0;
  }

  evaluatePaddleStroke(particles, state = null) {
    if (this.strokeCooldown > 0) return null;
    this.strokeCooldown = 0.22;

    const cosA = Math.cos(this.angle);
    const sinA = Math.sin(this.angle);

    if (this.beatPhase >= this.sweetSpotStart && this.beatPhase <= this.sweetSpotEnd) {
      const thrust = 95;
      this.forwardSpeed = Math.min(
        CONFIG.PLAYER.MAX_FORWARD_SPEED * CONFIG.PLAYER.BOOST_MULTIPLIER,
        this.forwardSpeed + thrust * cosA
      );
      this.vx = Math.max(-CONFIG.PLAYER.MAX_VX, Math.min(CONFIG.PLAYER.MAX_VX, this.vx + thrust * sinA * 0.4));
      this.angularVelocity *= 0.85;
      this.strokeAuthorityTimer = 0.45;
      this.stamina = Math.min(CONFIG.PLAYER.MAX_STAMINA, this.stamina + 6);
      if (state) state.score += 25;
      this.lastStrokeResult = 'PERFECT';
      this.feedbackTimer = 0.85;
      if (particles) {
        particles.emitSplash(this.x, this.y + 18, 10, 'rgba(52, 211, 153, 0.9)');
      }
      return 'PERFECT';
    }

    const result = this.beatPhase < this.sweetSpotStart ? 'EARLY' : 'LATE';
    const weakThrust = 20;
    this.forwardSpeed = Math.min(CONFIG.PLAYER.MAX_FORWARD_SPEED, this.forwardSpeed + weakThrust * cosA);
    this.vx = Math.max(-CONFIG.PLAYER.MAX_VX, Math.min(CONFIG.PLAYER.MAX_VX, this.vx + weakThrust * sinA * 0.3));
    this.angularVelocity += (result === 'EARLY' ? -0.16 : 0.16);
    this.lastStrokeResult = result;
    this.feedbackTimer = 0.75;
    if (particles) {
      particles.emitSplash(this.x, this.y + 18, 4, 'rgba(251, 191, 36, 0.65)');
    }
    return result;
  }

  updateIdle(dt) {
    this.bobPhase += dt * 2.4;
    this.paddlePhase += dt * 3.0;
    this.angle = Math.sin(this.bobPhase) * 0.04;
  }

  update(dt, input, riverBounds, levelConfig, particles, currentForce = { fx: 0, fy: 0, speedBias: 0, kind: null }, state = null) {
    this.bobPhase += dt * 4;
    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    }

    // Advance rhythm beat & feedback timers
    this.beatPhase = (this.beatPhase + dt / this.beatDuration) % 1;
    if (this.strokeCooldown > 0) {
      this.strokeCooldown = Math.max(0, this.strokeCooldown - dt);
    }
    if (this.strokeAuthorityTimer > 0) {
      this.strokeAuthorityTimer = Math.max(0, this.strokeAuthorityTimer - dt);
    }
    if (this.feedbackTimer > 0) {
      this.feedbackTimer = Math.max(0, this.feedbackTimer - dt);
    }

    // Evaluate timed paddle stroke on key tap or left-click
    const tappedPaddle =
      (typeof input.consumeJustPressed === 'function' && (input.consumeJustPressed('KeyW') || input.consumeJustPressed('ArrowUp'))) ||
      (typeof input.consumePointerJustPressed === 'function' && input.consumePointerJustPressed());
    if (tappedPaddle) {
      this.evaluatePaddleStroke(particles, state);
    }

    const steer = input.getSteeringAxis(this.x);
    const throttle = input.getThrottleAxis(this.y);

    // Boost handling
    const wantsBoost = input.isBoosting();
    if (wantsBoost && this.stamina > 5) {
      this.isBoosting = true;
      this.stamina = Math.max(0, this.stamina - CONFIG.PLAYER.BOOST_STAMINA_COST * dt);
    } else {
      this.isBoosting = false;
      this.stamina = Math.min(CONFIG.PLAYER.MAX_STAMINA, this.stamina + CONFIG.PLAYER.STAMINA_REGEN * dt);
    }

    // 1. Forward velocity with acceleration, deceleration, water-drag inertia & delta-time current force
    const ambientCurrent = levelConfig.currentSpeed + currentForce.speedBias;
    const currentCapBonus = Math.max(0, currentForce.speedBias);
    const maxAllowed = (this.isBoosting
      ? CONFIG.PLAYER.MAX_FORWARD_SPEED * CONFIG.PLAYER.BOOST_MULTIPLIER
      : CONFIG.PLAYER.MAX_FORWARD_SPEED) + currentCapBonus;

    if (this.isBoosting) {
      this.forwardSpeed += CONFIG.PLAYER.FORWARD_ACCEL * 1.65 * dt;
    } else if (throttle > 0) {
      this.forwardSpeed += throttle * CONFIG.PLAYER.FORWARD_ACCEL * dt;
    } else if (throttle < 0) {
      this.forwardSpeed += throttle * CONFIG.PLAYER.BRAKE_DECEL * dt;
    } else {
      // Glide toward ambient river current speed using hydrodynamic drag
      this.forwardSpeed += (ambientCurrent - this.forwardSpeed) * Math.min(1, CONFIG.PLAYER.WATER_DRAG * dt);
    }
    // Apply delta-time longitudinal current force (favorable > 0, opposing < 0)
    this.forwardSpeed += currentForce.fy * dt;
    this.forwardSpeed = Math.max(CONFIG.PLAYER.MIN_FORWARD_SPEED, Math.min(maxAllowed, this.forwardSpeed));

    // 2. Boat steering torque + cross-current yaw torque + angular damping (yaw inertia)
    const speedFactor = 0.65 + 0.35 * (this.forwardSpeed / CONFIG.PLAYER.MAX_FORWARD_SPEED);
    const authorityMult = this.strokeAuthorityTimer > 0 ? 1.18 : 1.0;
    const currentYawTorque = currentForce.fx * 0.0022;
    this.angularVelocity += (steer * CONFIG.PLAYER.STEER_TORQUE * speedFactor * authorityMult + currentYawTorque) * dt;
    this.angularVelocity -= this.angularVelocity * Math.min(1, CONFIG.PLAYER.ANGULAR_DAMPING * dt);
    this.angularVelocity = Math.max(-CONFIG.PLAYER.MAX_ANGULAR_VEL, Math.min(CONFIG.PLAYER.MAX_ANGULAR_VEL, this.angularVelocity));
    this.angle += this.angularVelocity * dt;

    // Gentle self-righting keel torque when not steering
    if (Math.abs(steer) < 0.05) {
      this.angle -= this.angle * Math.min(1, 3.2 * dt);
    }
    this.angle = Math.max(-CONFIG.PLAYER.MAX_YAW, Math.min(CONFIG.PLAYER.MAX_YAW, this.angle));

    // 3. Lateral velocity: hull heading projection + paddle thrust + cross-current drift + smooth drift recovery
    const headingLateral = Math.sin(this.angle) * this.forwardSpeed * 0.72;
    const paddleLateral = steer * CONFIG.PLAYER.STEER_ACCEL * authorityMult * (this.isBoosting ? 1.2 : 1.0);
    const inCrossCurrent = Math.abs(currentForce.fx) > 1;
    const lateralDrag = (!inCrossCurrent && Math.abs(steer) < 0.05)
      ? CONFIG.PLAYER.DRIFT_RECOVERY_DRAG
      : CONFIG.PLAYER.LATERAL_DRAG;

    this.vx += (paddleLateral + headingLateral * 1.4 + currentForce.fx) * dt;
    this.vx -= this.vx * Math.min(1, lateralDrag * dt);
    this.vx = Math.max(-CONFIG.PLAYER.MAX_VX, Math.min(CONFIG.PLAYER.MAX_VX, this.vx));
    if (!Number.isFinite(this.vx)) this.vx = 0;
    this.x += this.vx * dt;

    // Subtle vertical surge/setback inertia within playable screen bounds
    const targetY = CONFIG.LOGICAL_HEIGHT * (this.isBoosting ? 0.69 : 0.74 - throttle * 0.045);
    const desiredVy = (targetY - this.y) * 4.5;
    this.vy += (desiredVy - this.vy) * Math.min(1, 6.0 * dt);
    this.vy = Math.max(-CONFIG.PLAYER.MAX_VY, Math.min(CONFIG.PLAYER.MAX_VY, this.vy));
    if (!Number.isFinite(this.vy)) this.vy = 0;
    this.y = Math.max(120, Math.min(CONFIG.LOGICAL_HEIGHT - 70, this.y + this.vy * dt));

    // 4. Strict river channel boundary enforcement (prevents leaving playable channel)
    const halfW = CONFIG.PLAYER.WIDTH * 0.5 + 10;
    if (this.x < riverBounds.left + halfW) {
      this.x = riverBounds.left + halfW;
      if (this.vx < 0) {
        this.vx = Math.abs(this.vx) * 0.28;
        this.angularVelocity = Math.max(0, this.angularVelocity);
        particles.emitSplash(this.x - 10, this.y, 4, 'rgba(224, 242, 254, 0.7)');
      }
    } else if (this.x > riverBounds.right - halfW) {
      this.x = riverBounds.right - halfW;
      if (this.vx > 0) {
        this.vx = -Math.abs(this.vx) * 0.28;
        this.angularVelocity = Math.min(0, this.angularVelocity);
        particles.emitSplash(this.x + 10, this.y, 4, 'rgba(224, 242, 254, 0.7)');
      }
    }

    this.paddlePhase += dt * (this.isBoosting ? 14 : 6.5 + (this.forwardSpeed / 120));

    // Wake particles
    if (Math.random() < (this.isBoosting ? 0.85 : 0.45)) {
      particles.emit(
        this.x + (Math.random() - 0.5) * 14,
        this.y + CONFIG.PLAYER.HEIGHT * 0.45,
        (Math.random() - 0.5) * 24 - this.vx * 0.15,
        35 + Math.random() * 40,
        this.isBoosting ? 3.8 : 2.4,
        this.isBoosting ? 'rgba(125, 211, 252, 0.8)' : 'rgba(224, 242, 254, 0.55)',
        0.38
      );
    }
  }

  takeDamage(amount) {
    if (this.invulnTimer > 0) return false;
    this.health = Math.max(0, this.health - amount);
    this.invulnTimer = CONFIG.PLAYER.INVULN_DURATION;
    return true;
  }

  render(ctx, assets) {
    if (this.invulnTimer > 0 && Math.floor(this.invulnTimer * 14) % 2 === 0) {
      return;
    }

    const img = assets.get('canoe');
    const w = CONFIG.PLAYER.WIDTH;
    const h = CONFIG.PLAYER.HEIGHT;
    const bobOffset = Math.sin(this.bobPhase) * 2;

    ctx.save();
    ctx.translate(this.x, this.y + bobOffset);
    ctx.rotate(this.angle);

    // Bow V-wake in the water
    ctx.strokeStyle = this.isBoosting ? 'rgba(125, 211, 252, 0.7)' : 'rgba(224, 242, 254, 0.42)';
    ctx.lineWidth = this.isBoosting ? 2.6 : 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -h * 0.48);
    ctx.lineTo(-w * 0.75, h * 0.38);
    ctx.moveTo(0, -h * 0.48);
    ctx.lineTo(w * 0.75, h * 0.38);
    ctx.stroke();

    // Paddle animation
    const paddleSwing = Math.sin(this.paddlePhase) * 0.45;
    ctx.save();
    ctx.rotate(paddleSwing);
    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-26, -6);
    ctx.lineTo(26, 6);
    ctx.stroke();
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(-30, -10, 8, 8);
    ctx.fillRect(22, 2, 8, 8);
    ctx.restore();

    if (img) {
      ctx.drawImage(img, -w * 0.5, -h * 0.5, w, h);
    } else {
      ctx.fillStyle = '#d97706';
      ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
    }

    ctx.restore();

    // Floating stroke feedback near canoe
    if (this.feedbackTimer > 0 && this.lastStrokeResult) {
      const alpha = Math.min(1, this.feedbackTimer * 1.6);
      const lift = (0.85 - this.feedbackTimer) * 22;
      const color = this.lastStrokeResult === 'PERFECT'
        ? `rgba(52, 211, 153, ${alpha})`
        : this.lastStrokeResult === 'EARLY'
          ? `rgba(251, 191, 36, ${alpha})`
          : `rgba(251, 146, 60, ${alpha})`;
      const label = this.lastStrokeResult === 'PERFECT' ? 'PERFECT STROKE!' : this.lastStrokeResult;
      ctx.save();
      ctx.font = 'bold 13px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = color;
      ctx.fillText(label, this.x, this.y - h * 0.68 - lift);
      ctx.restore();
    }
  }

  renderRhythmCue(ctx) {
    const barW = 240;
    const barH = 14;
    const x = (CONFIG.LOGICAL_WIDTH - barW) * 0.5;
    const y = CONFIG.LOGICAL_HEIGHT - 68;

    ctx.save();
    // Backdrop pill
    ctx.fillStyle = 'rgba(7, 25, 33, 0.84)';
    ctx.strokeStyle = 'rgba(155, 224, 255, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x - 10, y - 22, barW + 20, barH + 30, 10);
    ctx.fill();
    ctx.stroke();

    // Label
    ctx.font = 'bold 10px "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#9ec5d8';
    ctx.fillText('STROKE RHYTHM (TAP W/↑ OR CLICK)', x, y - 9);

    // Track
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.beginPath();
    ctx.roundRect(x, y, barW, barH, 7);
    ctx.fill();

    // Sweet-spot timing window
    const sweetX = x + this.sweetSpotStart * barW;
    const sweetW = (this.sweetSpotEnd - this.sweetSpotStart) * barW;
    ctx.fillStyle = 'rgba(52, 211, 153, 0.62)';
    ctx.beginPath();
    ctx.roundRect(sweetX, y, sweetW, barH, 5);
    ctx.fill();

    // Sweeping beat marker
    const markerX = x + this.beatPhase * barW;
    const inSweet = this.beatPhase >= this.sweetSpotStart && this.beatPhase <= this.sweetSpotEnd;
    ctx.fillStyle = inSweet ? '#fef08a' : '#f8fafc';
    ctx.beginPath();
    ctx.roundRect(markerX - 3, y - 3, 6, barH + 6, 3);
    ctx.fill();

    ctx.restore();
  }
}

class ObstacleManager {
  constructor() {
    this.obstacles = [];
    this.gates = [];
    this.pickups = [];
    this.obstacleTimer = 0;
    this.gateTimer = 0;
    this.pickupTimer = 0;
  }

  reset() {
    this.obstacles = [];
    this.gates = [];
    this.pickups = [];
    this.obstacleTimer = 0.6;
    this.gateTimer = 1.6;
    this.pickupTimer = 3.0;
  }

  seedPreview(riverBounds) {
    this.reset();
    const { left, width } = riverBounds;
    this.obstacles.push(
      { type: 'rock', x: left + width * 0.24, y: 170, radius: 24, damage: 22, spin: 0 },
      { type: 'log', x: left + width * 0.74, y: 310, width: 96, height: 26, radius: 34, damage: 18, vx: 0 }
    );
    this.gates.push({ x: left + width * 0.5, y: 230, width: 120, cleared: false });
  }

  _pickObstacleType(weights) {
    const r = Math.random();
    if (r < weights.rock) return 'rock';
    if (r < weights.rock + weights.log) return 'log';
    return 'whirlpool';
  }

  update(dt, levelConfig, riverBounds, scrollSpeed) {
    this.obstacleTimer -= dt;
    this.gateTimer -= dt;
    this.pickupTimer -= dt;

    if (this.obstacleTimer <= 0 && this.obstacles.length < levelConfig.maxObstacles) {
      this.obstacleTimer = levelConfig.obstacleInterval * (0.75 + Math.random() * 0.5);
      const type = this._pickObstacleType(levelConfig.weights);
      const margin = 48;
      const x = riverBounds.left + margin + Math.random() * (riverBounds.width - margin * 2);

      if (type === 'rock') {
        this.obstacles.push({ type, x, y: -60, radius: 24, damage: 22, spin: 0 });
      } else if (type === 'log') {
        this.obstacles.push({
          type,
          x,
          y: -60,
          width: 96,
          height: 26,
          radius: 34,
          damage: 18,
          vx: (Math.random() - 0.5) * 38
        });
      } else {
        this.obstacles.push({ type, x, y: -70, radius: 38, damage: 12, spin: 0 });
      }
    }

    if (this.gateTimer <= 0) {
      this.gateTimer = levelConfig.gateInterval;
      const gateWidth = 112;
      const margin = gateWidth * 0.5 + 24;
      const x = riverBounds.left + margin + Math.random() * Math.max(20, riverBounds.width - margin * 2);
      this.gates.push({ x, y: -50, width: gateWidth, cleared: false });
    }

    if (this.pickupTimer <= 0) {
      this.pickupTimer = levelConfig.pickupInterval;
      const margin = 46;
      const x = riverBounds.left + margin + Math.random() * (riverBounds.width - margin * 2);
      this.pickups.push({ x, y: -40, radius: 18 });
    }

    // Move obstacles
    for (let i = this.obstacles.length - 1; i >= 0; i -= 1) {
      const o = this.obstacles[i];
      o.y += scrollSpeed * dt;
      if (o.vx) {
        o.x += o.vx * dt;
        if (o.x < riverBounds.left + 55 || o.x > riverBounds.right - 55) {
          o.vx *= -1;
        }
      }
      if (o.type === 'whirlpool') {
        o.spin += dt * 4.5;
      }
      if (o.y > CONFIG.LOGICAL_HEIGHT + 90) {
        this.obstacles.splice(i, 1);
      }
    }

    // Move gates
    for (let i = this.gates.length - 1; i >= 0; i -= 1) {
      const g = this.gates[i];
      g.y += scrollSpeed * dt;
      if (g.y > CONFIG.LOGICAL_HEIGHT + 60) {
        this.gates.splice(i, 1);
      }
    }

    // Move pickups
    for (let i = this.pickups.length - 1; i >= 0; i -= 1) {
      const p = this.pickups[i];
      p.y += scrollSpeed * dt;
      if (p.y > CONFIG.LOGICAL_HEIGHT + 60) {
        this.pickups.splice(i, 1);
      }
    }
  }

  checkCollisions(canoe, particles, state) {
    const px = canoe.x;
    const py = canoe.y;
    const pRadius = 18;

    // Obstacles
    for (let i = this.obstacles.length - 1; i >= 0; i -= 1) {
      const o = this.obstacles[i];
      const dx = px - o.x;
      const dy = py - o.y;
      const dist = Math.hypot(dx, dy);

      if (o.type === 'whirlpool' && dist < o.radius * 2.2) {
        // Gentle pull toward center
        canoe.x -= dx * 0.8 * 0.016;
      }

      if (dist < pRadius + o.radius * 0.72) {
        if (canoe.takeDamage(o.damage)) {
          state.combo = 0;
          state.cameraShake = 0.25;
          particles.emitSplash(px, py, 14, 'rgba(248, 113, 113, 0.9)');
        }
        if (o.type !== 'whirlpool') {
          this.obstacles.splice(i, 1);
        }
      }
    }

    // Slalom gates
    for (const g of this.gates) {
      if (!g.cleared && Math.abs(py - g.y) < 18 && Math.abs(px - g.x) < g.width * 0.5) {
        g.cleared = true;
        state.combo += 1;
        state.gatesCleared += 1;
        state.score += CONFIG.SCORING.GATE_BONUS * Math.min(4, state.combo);
        particles.emitSplash(px, py, 10, 'rgba(251, 191, 36, 0.9)');
      }
    }

    // Pickups
    for (let i = this.pickups.length - 1; i >= 0; i -= 1) {
      const p = this.pickups[i];
      if (Math.hypot(px - p.x, py - p.y) < pRadius + p.radius) {
        canoe.stamina = Math.min(CONFIG.PLAYER.MAX_STAMINA, canoe.stamina + 35);
        canoe.health = Math.min(CONFIG.PLAYER.MAX_HEALTH, canoe.health + 12);
        state.score += CONFIG.SCORING.PICKUP_BONUS;
        particles.emitSplash(p.x, p.y, 10, 'rgba(52, 211, 153, 0.9)');
        this.pickups.splice(i, 1);
      }
    }
  }

  render(ctx, assets) {
    // Slalom Gates & Buoys
    for (const g of this.gates) {
      const half = g.width * 0.5;
      ctx.save();
      ctx.strokeStyle = g.cleared ? 'rgba(52, 211, 153, 0.8)' : 'rgba(251, 191, 36, 0.75)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.moveTo(g.x - half, g.y);
      ctx.lineTo(g.x + half, g.y);
      ctx.stroke();
      ctx.setLineDash([]);

      for (const side of [-1, 1]) {
        const bx = g.x + side * half;
        // Water ripple ring around buoy
        ctx.strokeStyle = 'rgba(224, 242, 254, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(bx, g.y + 2, 13, 0, Math.PI * 2);
        ctx.stroke();

        // Buoy float base
        ctx.fillStyle = g.cleared ? '#10b981' : '#f59e0b';
        ctx.beginPath();
        ctx.arc(bx, g.y, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Buoy pole & pennant flag
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(bx, g.y);
        ctx.lineTo(bx, g.y - 16);
        ctx.stroke();

        ctx.fillStyle = g.cleared ? '#34d399' : '#ef4444';
        ctx.beginPath();
        ctx.moveTo(bx, g.y - 16);
        ctx.lineTo(bx + 10, g.y - 12);
        ctx.lineTo(bx, g.y - 8);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Pickups
    const pickupImg = assets.get('pickup');
    for (const p of this.pickups) {
      if (pickupImg) {
        ctx.drawImage(pickupImg, p.x - 18, p.y - 18, 36, 36);
      } else {
        ctx.fillStyle = '#10b981';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 16, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Obstacles
    const rockImg = assets.get('rock');
    const logImg = assets.get('log');

    for (const o of this.obstacles) {
      if (o.type === 'rock') {
        // Upstream whitewater foam wake
        ctx.strokeStyle = 'rgba(224, 242, 254, 0.52)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(o.x, o.y - 4, o.radius + 3, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();

        if (rockImg) {
          ctx.drawImage(rockImg, o.x - 26, o.y - 26, 52, 52);
        } else {
          ctx.fillStyle = '#64748b';
          ctx.beginPath();
          ctx.arc(o.x, o.y, o.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (o.type === 'log') {
        // Soft water shadow/ripple under log
        ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
        ctx.beginPath();
        ctx.ellipse(o.x, o.y + 7, o.width * 0.48, 8, 0, 0, Math.PI * 2);
        ctx.fill();

        if (logImg) {
          ctx.drawImage(logImg, o.x - o.width * 0.5, o.y - o.height * 0.5, o.width, o.height);
        } else {
          ctx.fillStyle = '#7c4a2d';
          ctx.fillRect(o.x - o.width * 0.5, o.y - o.height * 0.5, o.width, o.height);
        }
      } else if (o.type === 'whirlpool') {
        ctx.save();
        ctx.translate(o.x, o.y);
        ctx.rotate(o.spin);
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.72)';
        ctx.lineWidth = 3;
        for (let ring = 1; ring <= 3; ring += 1) {
          ctx.beginPath();
          ctx.arc(0, 0, ring * 11, 0, Math.PI * 1.45);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }
}

class Game {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.wrapper = document.getElementById('canvas-wrapper');

    this.hudEl = document.getElementById('hud');
    this.controlsBarEl = document.getElementById('controls-bar');
    this.hudLevelEl = document.getElementById('hud-level');
    this.hudScoreEl = document.getElementById('hud-score');
    this.hudTimeEl = document.getElementById('hud-time');
    this.hudHealthBar = document.getElementById('hud-health-bar');
    this.hudStaminaBar = document.getElementById('hud-stamina-bar');
    this.hudProgressBar = document.getElementById('hud-progress-bar');

    this.overlayEl = document.getElementById('overlay');
    this.overlayTitleEl = document.getElementById('overlay-title');
    this.overlaySubtitleEl = document.getElementById('overlay-subtitle');
    this.overlayStatsEl = document.getElementById('overlay-stats');
    this.overlayActionsEl = document.getElementById('overlay-actions');

    this.assets = new AssetLoader();
    this.input = new InputHandler(this.canvas, (isHidden) => {
      if (isHidden && this.state.screen === GAME_STATES.PLAYING) {
        this.togglePause();
      }
    });
    this.river = new RiverScene();
    this.canoe = new Canoe();
    this.obstacles = new ObstacleManager();
    this.particles = new ParticleSystem();

    this.state = createInitialGameState(1);
    this.lastTimestamp = 0;
    this.rafId = null;

    this._handleResize = this._handleResize.bind(this);
    this._loop = this._loop.bind(this);
  }

  async init() {
    this._handleResize();
    window.addEventListener('resize', this._handleResize);

    await this.assets.loadAll((progress) => {
      this.state.loadProgress = progress;
    });
    this.state.assetsLoaded = true;

    this._bindMenuButtons();
    this.obstacles.seedPreview(this.river.getRiverBounds(LEVEL_CONFIGS[1]));
    this._renderOverlay();
    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this._loop);
  }

  _handleResize() {
    const rect = this.wrapper.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetAspect = CONFIG.LOGICAL_WIDTH / CONFIG.LOGICAL_HEIGHT;

    let drawWidth = rect.width;
    let drawHeight = drawWidth / targetAspect;
    if (drawHeight > rect.height) {
      drawHeight = rect.height;
      drawWidth = drawHeight * targetAspect;
    }

    this.canvas.style.width = `${Math.floor(drawWidth)}px`;
    this.canvas.style.height = `${Math.floor(drawHeight)}px`;
    this.canvas.width = Math.floor(CONFIG.LOGICAL_WIDTH * dpr);
    this.canvas.height = Math.floor(CONFIG.LOGICAL_HEIGHT * dpr);

    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  _bindMenuButtons() {
    const btnL1 = document.getElementById('btn-start-l1');
    const btnL2 = document.getElementById('btn-start-l2');
    if (btnL1) btnL1.addEventListener('click', () => this.startLevel(1));
    if (btnL2) btnL2.addEventListener('click', () => this.startLevel(2));
  }

  startLevel(levelId, preserveScore = false) {
    const previousScore = preserveScore ? this.state.score : 0;
    this.state = createInitialGameState(levelId);
    this.state.assetsLoaded = true;
    this.state.loadProgress = 1;
    this.state.score = previousScore;
    this.state.screen = GAME_STATES.PLAYING;

    this.canoe.reset();
    this.obstacles.reset();
    this.particles.clear();

    this.hudEl.classList.remove('hidden');
    if (this.controlsBarEl) this.controlsBarEl.classList.remove('hidden');
    this.overlayEl.classList.add('hidden');
    if (typeof this.canvas.focus === 'function') {
      this.canvas.focus({ preventScroll: true });
    }
    this._updateHud();
  }

  togglePause() {
    if (this.state.screen === GAME_STATES.PLAYING) {
      this.state.screen = GAME_STATES.PAUSED;
      if (this.controlsBarEl) this.controlsBarEl.classList.add('hidden');
      this._renderOverlay();
    } else if (this.state.screen === GAME_STATES.PAUSED) {
      this.state.screen = GAME_STATES.PLAYING;
      this.overlayEl.classList.add('hidden');
      if (this.controlsBarEl) this.controlsBarEl.classList.remove('hidden');
      if (typeof this.canvas.focus === 'function') {
        this.canvas.focus({ preventScroll: true });
      }
    }
  }

  _finishLevel() {
    const levelCfg = LEVEL_CONFIGS[this.state.currentLevel];
    const timeBonus = Math.floor(this.state.timeRemaining * 10);
    this.state.score += CONFIG.SCORING.LEVEL_CLEAR_BONUS + timeBonus;
    if (this.controlsBarEl) this.controlsBarEl.classList.add('hidden');

    if (this.state.currentLevel < 2) {
      this.state.screen = GAME_STATES.LEVEL_COMPLETE;
    } else {
      this.state.screen = GAME_STATES.VICTORY;
    }
    this._renderOverlay(levelCfg);
  }

  _triggerGameOver(reason) {
    this.state.screen = GAME_STATES.GAME_OVER;
    if (this.controlsBarEl) this.controlsBarEl.classList.add('hidden');
    this._renderOverlay(null, reason);
  }

  _renderOverlay(levelCfg = null, reason = '') {
    this.overlayEl.classList.remove('hidden');
    this.overlayStatsEl.innerHTML = '';
    this.overlayStatsEl.classList.add('hidden');
    this.overlayActionsEl.innerHTML = '';

    const { screen, currentLevel, score, gatesCleared, distance } = this.state;

    if (screen === GAME_STATES.MENU) {
      this.overlayTitleEl.textContent = 'Canoe Challenge G0263';
      this.overlaySubtitleEl.textContent =
        'Navigate the rapids, thread slalom gates for bonus combos, and dodge rocks, logs, and whirlpools.';
      this._addOverlayButton('Play Level 1: Pinewood Rapids', 'btn-primary', () => this.startLevel(1));
      this._addOverlayButton('Play Level 2: Thunder Gorge', 'btn-secondary', () => this.startLevel(2));
      return;
    }

    if (screen === GAME_STATES.PAUSED) {
      this.overlayTitleEl.textContent = 'Paused';
      this.overlaySubtitleEl.textContent = `Level ${currentLevel}: ${LEVEL_CONFIGS[currentLevel].name}`;
      this._addOverlayButton('Resume', 'btn-primary', () => this.togglePause());
      this._addOverlayButton('Restart Level', 'btn-secondary', () => this.startLevel(currentLevel));
      this._addOverlayButton('Main Menu', 'btn-secondary', () => this._returnToMenu());
      return;
    }

    this._showStats(score, `${Math.floor(distance)}m`, gatesCleared);

    if (screen === GAME_STATES.LEVEL_COMPLETE) {
      this.overlayTitleEl.textContent = `${levelCfg.name} Complete!`;
      this.overlaySubtitleEl.textContent = 'Ready for the narrower, faster currents of Thunder Gorge?';
      this._addOverlayButton('Continue to Level 2: Thunder Gorge', 'btn-primary', () => this.startLevel(2, true));
      this._addOverlayButton('Replay Level 1', 'btn-secondary', () => this.startLevel(1));
    } else if (screen === GAME_STATES.VICTORY) {
      this.overlayTitleEl.textContent = 'River Champion!';
      this.overlaySubtitleEl.textContent = 'You conquered both Pinewood Rapids and Thunder Gorge!';
      this._addOverlayButton('Play Again (Level 1)', 'btn-primary', () => this.startLevel(1));
      this._addOverlayButton('Main Menu', 'btn-secondary', () => this._returnToMenu());
    } else if (screen === GAME_STATES.GAME_OVER) {
      this.overlayTitleEl.textContent = 'Capsized!';
      this.overlaySubtitleEl.textContent = reason || 'The rapids got the best of your canoe.';
      this._addOverlayButton(`Retry Level ${currentLevel}`, 'btn-primary', () => this.startLevel(currentLevel));
      this._addOverlayButton('Main Menu', 'btn-secondary', () => this._returnToMenu());
    }
  }

  _returnToMenu() {
    this.state = createInitialGameState(1);
    this.state.assetsLoaded = true;
    this.canoe.reset();
    this.obstacles.seedPreview(this.river.getRiverBounds(LEVEL_CONFIGS[1]));
    this.particles.clear();
    this.hudEl.classList.add('hidden');
    if (this.controlsBarEl) this.controlsBarEl.classList.add('hidden');
    this._renderOverlay();
  }

  _showStats(score, distText, gates) {
    this.overlayStatsEl.classList.remove('hidden');
    this.overlayStatsEl.innerHTML = `
      <div class="stat-box"><span class="stat-k">SCORE</span><span class="stat-v">${score}</span></div>
      <div class="stat-box"><span class="stat-k">DISTANCE</span><span class="stat-v">${distText}</span></div>
      <div class="stat-box"><span class="stat-k">GATES</span><span class="stat-v">${gates}</span></div>
    `;
  }

  _addOverlayButton(label, variantClass, onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `btn ${variantClass}`;
    btn.textContent = label;
    btn.addEventListener('click', onClick);
    this.overlayActionsEl.appendChild(btn);
  }

  _updateHud() {
    const levelCfg = LEVEL_CONFIGS[this.state.currentLevel];
    this.hudLevelEl.textContent = `${levelCfg.id} - ${levelCfg.name}`;
    this.hudScoreEl.textContent = `${Math.floor(this.state.score)}`;
    this.hudTimeEl.textContent = `${Math.ceil(this.state.timeRemaining)}s`;

    this.hudHealthBar.style.width = `${(this.canoe.health / CONFIG.PLAYER.MAX_HEALTH) * 100}%`;
    this.hudStaminaBar.style.width = `${(this.canoe.stamina / CONFIG.PLAYER.MAX_STAMINA) * 100}%`;
    const progressPct = Math.min(100, (this.state.distance / levelCfg.targetDistance) * 100);
    this.hudProgressBar.style.width = `${progressPct}%`;
  }

  _update(dt) {
    if (this.input.consumeJustPressed('KeyP') || this.input.consumeJustPressed('Escape')) {
      if (this.state.screen === GAME_STATES.PLAYING || this.state.screen === GAME_STATES.PAUSED) {
        this.togglePause();
      }
    }

    if (this.input.consumeJustPressed('KeyR') && this.state.screen === GAME_STATES.PLAYING) {
      this.startLevel(this.state.currentLevel);
    }

    const levelCfg = LEVEL_CONFIGS[this.state.currentLevel];

    if (this.state.screen === GAME_STATES.MENU) {
      this.input.clearFrameJustPressed();
      this.river.update(dt, levelCfg.currentSpeed * 0.7);
      this.canoe.updateIdle(dt);
      return;
    }

    if (this.state.screen !== GAME_STATES.PLAYING) {
      this.input.clearFrameJustPressed();
      return;
    }

    if (this.state.cameraShake > 0) {
      this.state.cameraShake = Math.max(0, this.state.cameraShake - dt);
    }

    const riverBounds = this.river.getRiverBounds(levelCfg);
    const channelBounds = this.river.getChannelBoundsAt(this.canoe.y, levelCfg);
    const currentForce = this.river.getCurrentForceAt(this.canoe.x, this.canoe.y, levelCfg);
    this.canoe.update(dt, this.input, channelBounds, levelCfg, this.particles, currentForce, this.state);
    this.input.clearFrameJustPressed();

    const scrollSpeed = this.canoe.forwardSpeed;
    this.river.update(dt, scrollSpeed);
    this.obstacles.update(dt, levelCfg, riverBounds, scrollSpeed);
    this.obstacles.checkCollisions(this.canoe, this.particles, this.state);
    this.particles.update(dt, scrollSpeed);

    const stepDistance = scrollSpeed * dt * 0.35;
    this.state.distance += stepDistance;
    this.state.score += stepDistance * CONFIG.SCORING.DISTANCE_RATE;
    this.state.elapsedTime += dt;
    this.state.timeRemaining = Math.max(0, this.state.timeRemaining - dt);

    this._updateHud();

    if (this.canoe.health <= 0) {
      this._triggerGameOver('Your canoe took too many hits in the rapids.');
    } else if (this.state.timeRemaining <= 0) {
      this._triggerGameOver('Time ran out before reaching the finish line.');
    } else if (this.state.distance >= levelCfg.targetDistance) {
      this._finishLevel();
    }
  }

  _render() {
    const levelCfg = LEVEL_CONFIGS[this.state.currentLevel];
    const distanceRemaining = Math.max(0, levelCfg.targetDistance - this.state.distance);

    this.ctx.save();
    if (this.state.cameraShake > 0) {
      const mag = this.state.cameraShake * 24;
      this.ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    this.river.render(this.ctx, levelCfg, distanceRemaining);
    this.obstacles.render(this.ctx, this.assets);
    this.particles.render(this.ctx);
    this.canoe.render(this.ctx, this.assets);

    if (this.state.screen === GAME_STATES.PLAYING) {
      this.canoe.renderRhythmCue(this.ctx);
    }

    // Subtle pointer steering reticle when dragging mouse/touch
    if (
      this.state.screen === GAME_STATES.PLAYING &&
      this.input.pointer.active &&
      this.input.pointer.logicalX !== null &&
      this.input.pointer.logicalY !== null
    ) {
      const px = this.input.pointer.logicalX;
      const py = this.input.pointer.logicalY;
      this.ctx.save();
      this.ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
      this.ctx.lineWidth = 2;
      this.ctx.setLineDash([4, 4]);
      this.ctx.beginPath();
      this.ctx.moveTo(this.canoe.x, this.canoe.y);
      this.ctx.lineTo(px, py);
      this.ctx.stroke();
      this.ctx.setLineDash([]);
      this.ctx.beginPath();
      this.ctx.arc(px, py, 10, 0, Math.PI * 2);
      this.ctx.stroke();
      this.ctx.restore();
    }

    this.ctx.restore();
  }

  _loop(timestamp) {
    const rawDt = (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;
    const dt = Math.min(CONFIG.MAX_DT, Math.max(0, rawDt));

    this._update(dt);
    this._render();

    this.rafId = requestAnimationFrame(this._loop);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const game = new Game();
  window.canoeGame = game;
  game.init().catch((err) => {
    console.error('Failed to initialize Canoe Challenge G0263:', err);
  });
});
