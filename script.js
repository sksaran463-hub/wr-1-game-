'use strict';

/**
 * Planet Defender — Single-Screen 2D HTML5 Canvas Space Defense Game
 * Phases 09-21: Impact/Health, Score/Timer HUD, Level 1 Tutorial,
 * Level 2 Shifting Geometry & Countdown, VFX, Web Audio, State & Collision Audit.
 */

const CONFIG = Object.freeze({
  LOGICAL_WIDTH: 1200,
  LOGICAL_HEIGHT: 720,
  MAX_DT: 0.05,
  PLANET: {
    X: 600,
    Y: 375,
    RADIUS: 58,
    TURRET_RADIUS: 74,
    MAX_HEALTH: 100,
    CRITICAL_HEALTH: 30,
    ROTATION_SPEED: 0.14
  },
  DEFENSE: {
    FIRE_COOLDOWN: 0.22,
    PROJECTILE_SPEED: 620,
    PROJECTILE_RADIUS: 6,
    TURRET_ROTATE_SPEED: 3.4,
    PULSE_COOLDOWN: 6.0,
    PULSE_RADIUS: 235
  },
  SCORING: {
    ASTEROID: 100,
    COMET: 150,
    SEEKER: 125,
    PROTECTION_PER_SEC: 5,
    LEVEL_CLEAR_BONUS: 500
  },
  THREATS: {
    asteroid: { radius: 20, damage: 16, score: 100, speedScale: 1.0 },
    comet: { radius: 16, damage: 22, score: 150, speedScale: 1.38 },
    seeker: { radius: 18, damage: 14, score: 125, speedScale: 1.12 }
  }
});

const LEVEL_CONFIGS = Object.freeze({
  1: {
    id: 1,
    name: 'Orbital Watch (Tutorial)',
    objectiveType: 'INTERCEPT',
    targetInterceptions: 12,
    timeLimit: 0, // Elapsed timer, no harsh countdown in tutorial
    spawnInterval: 1.75,
    maxThreats: 5,
    baseThreatSpeed: 74,
    weights: { asteroid: 0.72, comet: 0.12, seeker: 0.16 },
    hasShiftingGeometry: false,
    description: 'Low-hazard starter sector. Aim with Mouse or A/D, fire with Click or Space, and intercept 12 threats.'
  },
  2: {
    id: 2,
    name: 'Shifting Bastion',
    objectiveType: 'SURVIVE_COUNTDOWN',
    targetInterceptions: 0,
    timeLimit: 60,
    spawnInterval: 1.05,
    maxThreats: 10,
    baseThreatSpeed: 112,
    weights: { asteroid: 0.42, comet: 0.30, seeker: 0.28 },
    hasShiftingGeometry: true,
    geometry: {
      orbitRadius: 152,
      arcSpan: 0.68, // ~39 deg each, leaving >75% of orbit open for fair shots
      thickness: 16,
      stableDuration: 4.5,
      warningDuration: 1.6,
      shiftDuration: 1.4,
      shiftDelta: 1.05
    },
    description: 'Shifting orbital barriers block fire and deflect paths. Survive the 60s countdown!'
  }
});

const GAME_STATES = Object.freeze({
  LOADING: 'LOADING',
  MENU: 'MENU',
  INSTRUCTIONS: 'INSTRUCTIONS',
  PLAYING: 'PLAYING',
  PAUSED: 'PAUSED',
  LEVEL_COMPLETE: 'LEVEL_COMPLETE',
  VICTORY: 'VICTORY',
  FAILURE: 'FAILURE'
});

function createInitialState(levelId = 1) {
  const cfg = LEVEL_CONFIGS[levelId] || LEVEL_CONFIGS[1];
  return {
    screen: GAME_STATES.LOADING,
    currentLevel: cfg.id,
    score: 0,
    combo: 0,
    interceptions: 0,
    elapsedTime: 0,
    timeRemaining: cfg.timeLimit,
    protectionTick: 0,
    lowHealthWarnTimer: 0,
    lastCountdownBeep: -1,
    cameraShake: 0,
    assetsLoaded: false,
    loadProgress: 0,
    failureReason: ''
  };
}

class AssetLoader {
  constructor() {
    this.images = new Map();
  }

  _svgToUrl(svg) {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
  }

  _loadImage(key, svg) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        this.images.set(key, img);
        resolve(img);
      };
      img.onerror = (err) => reject(new Error(`Asset "${key}" failed: ${err}`));
      img.src = this._svgToUrl(svg);
    });
  }

  async loadAll(onProgress) {
    const sprites = {
      asteroid: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
          <polygon points="14,48 6,28 20,10 44,8 58,26 52,50 28,56" fill="#64748b" stroke="#cbd5e1" stroke-width="2.5"/>
          <circle cx="24" cy="24" r="6" fill="#475569"/>
          <circle cx="40" cy="36" r="4.5" fill="#475569"/>
          <circle cx="34" cy="18" r="3" fill="#94a3b8"/>
        </svg>`,
      comet: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
          <circle cx="32" cy="32" r="18" fill="#38bdf8" stroke="#e0f2fe" stroke-width="3"/>
          <circle cx="32" cy="32" r="10" fill="#bae6fd"/>
          <circle cx="28" cy="28" r="4" fill="#ffffff"/>
        </svg>`,
      seeker: `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
          <polygon points="32,6 54,32 32,58 10,32" fill="#f97316" stroke="#fed7aa" stroke-width="2.5"/>
          <circle cx="32" cy="32" r="8" fill="#7c2d12" stroke="#fef08a" stroke-width="2"/>
        </svg>`
    };

    const entries = Object.entries(sprites);
    let done = 0;
    await Promise.all(
      entries.map(async ([k, svg]) => {
        await this._loadImage(k, svg);
        done += 1;
        if (onProgress) onProgress(done / entries.length);
      })
    );
  }

  get(key) {
    return this.images.get(key) || null;
  }
}

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.ambienceOsc = null;
    this.muted = false;
    this.volume = 0.5;
  }

  _ensureContext() {
    if (this.muted) return false;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.volume;
        this.masterGain.connect(this.ctx.destination);
      } catch (_) {
        return false;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return true;
  }

  startAmbience() {
    if (!this._ensureContext() || this.ambienceOsc) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 55;
      gain.gain.value = 0.04;
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start();
      this.ambienceOsc = osc;
    } catch (_) {
      // Ignore audio errors
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime);
    }
  }

  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1, Number(vol) || 0));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setValueAtTime(this.volume, this.ctx.currentTime);
    }
  }

  _tone(freq, endFreq, duration, type = 'sine', gainVal = 0.14) {
    if (!this._ensureContext()) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
      }
      gain.gain.setValueAtTime(gainVal, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + duration);
    } catch (_) {
      // Ignore audio errors
    }
  }

  playFire() { this._tone(680, 240, 0.11, 'triangle', 0.12); }
  playPulse() { this._tone(220, 620, 0.32, 'sine', 0.18); }
  playIntercept() { this._tone(440, 880, 0.14, 'sine', 0.14); }
  playImpact() { this._tone(130, 42, 0.28, 'sawtooth', 0.22); }
  playWarning() { this._tone(520, 440, 0.14, 'square', 0.06); }
  playLowHealth() { this._tone(310, 260, 0.18, 'sawtooth', 0.09); }
  playGeometryShift() { this._tone(190, 280, 0.28, 'triangle', 0.12); }
  playCountdown() { this._tone(740, 740, 0.08, 'sine', 0.09); }
  playVictory() {
    this._tone(440, 554, 0.16, 'triangle', 0.15);
    setTimeout(() => this._tone(659, 880, 0.26, 'triangle', 0.16), 140);
  }
  playFailure() {
    this._tone(240, 95, 0.42, 'sawtooth', 0.18);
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
      fireHeld: false,
      fireJustPressed: false,
      pulseJustPressed: false,
      logicalX: CONFIG.PLANET.X,
      logicalY: CONFIG.PLANET.Y - 120
    };

    this._onKeyDown = (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (e.repeat) return;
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
      this.updatePointer(e);
      if (e.button === 2) {
        this.pointer.pulseJustPressed = true;
      } else {
        this.pointer.fireHeld = true;
        this.pointer.fireJustPressed = true;
      }
    };

    this._onPointerMove = (e) => {
      this.pointer.active = true;
      this.updatePointer(e);
    };

    this._onPointerUp = (e) => {
      if (e.button !== 2) {
        this.pointer.fireHeld = false;
      }
    };

    this._onContextMenu = (e) => e.preventDefault();

    this._onBlur = () => {
      this.resetAllInputs();
      if (this.onFocusLost) this.onFocusLost(false);
    };

    this._onVisibility = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        this.resetAllInputs();
        if (this.onFocusLost) this.onFocusLost(true);
      }
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this._onVisibility);
    }
    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    this.canvas.addEventListener('contextmenu', this._onContextMenu);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onBlur);
  }

  destroy() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this._onVisibility);
    }
    this.canvas.removeEventListener('pointerdown', this._onPointerDown);
    this.canvas.removeEventListener('contextmenu', this._onContextMenu);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onBlur);
  }

  resetAllInputs() {
    this.keys.clear();
    this.justPressed.clear();
    this.pointer.fireHeld = false;
    this.pointer.fireJustPressed = false;
    this.pointer.pulseJustPressed = false;
  }

  clientToLogical(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return { x: CONFIG.PLANET.X, y: CONFIG.PLANET.Y - 120 };
    }
    return {
      x: Math.max(0, Math.min(CONFIG.LOGICAL_WIDTH, ((clientX - rect.left) / rect.width) * CONFIG.LOGICAL_WIDTH)),
      y: Math.max(0, Math.min(CONFIG.LOGICAL_HEIGHT, ((clientY - rect.top) / rect.height) * CONFIG.LOGICAL_HEIGHT))
    };
  }

  updatePointer(e) {
    const pos = this.clientToLogical(e.clientX, e.clientY);
    this.pointer.logicalX = pos.x;
    this.pointer.logicalY = pos.y;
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

  consumePointerFire() {
    if (this.pointer.fireJustPressed) {
      this.pointer.fireJustPressed = false;
      return true;
    }
    return false;
  }

  consumePointerPulse() {
    if (this.pointer.pulseJustPressed) {
      this.pointer.pulseJustPressed = false;
      return true;
    }
    return false;
  }

  clearFrameJustPressed() {
    this.justPressed.clear();
    this.pointer.fireJustPressed = false;
    this.pointer.pulseJustPressed = false;
  }

  getTurretRotateAxis() {
    let axis = 0;
    if (this.isDown('ArrowLeft') || this.isDown('KeyA')) axis -= 1;
    if (this.isDown('ArrowRight') || this.isDown('KeyD')) axis += 1;
    return axis;
  }

  wantsFire() {
    return this.isDown('Space') || this.isDown('KeyW') || this.isDown('ArrowUp') || this.pointer.fireHeld;
  }

  wantsPulse() {
    return this.consumeJustPressed('KeyE') || this.consumePointerPulse();
  }
}

class SpaceBackground {
  constructor() {
    this.stars = [];
    for (let i = 0; i < 110; i += 1) {
      this.stars.push({
        x: Math.random() * CONFIG.LOGICAL_WIDTH,
        y: Math.random() * CONFIG.LOGICAL_HEIGHT,
        r: 0.7 + Math.random() * 1.6,
        phase: Math.random() * Math.PI * 2,
        speed: 0.8 + Math.random() * 1.8
      });
    }
  }

  update(dt) {
    for (const s of this.stars) {
      s.phase += dt * s.speed;
    }
  }

  render(ctx) {
    const bgGrad = ctx.createRadialGradient(
      CONFIG.PLANET.X,
      CONFIG.PLANET.Y,
      60,
      CONFIG.PLANET.X,
      CONFIG.PLANET.Y,
      720
    );
    bgGrad.addColorStop(0, '#0f1b3d');
    bgGrad.addColorStop(0.55, '#070d1f');
    bgGrad.addColorStop(1, '#03050d');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, CONFIG.LOGICAL_WIDTH, CONFIG.LOGICAL_HEIGHT);

    for (const s of this.stars) {
      const alpha = 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(s.phase));
      ctx.fillStyle = `rgba(226, 232, 240, ${alpha})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

class ParticleSystem {
  constructor() {
    this.particles = [];
    this.rings = [];
    this.texts = [];
  }

  emitBurst(x, y, color, count = 12, speed = 160) {
    if (this.particles.length > 220) return;
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.4 + Math.random() * 0.7);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        r: 1.8 + Math.random() * 3,
        color,
        life: 0.35 + Math.random() * 0.3,
        maxLife: 0.65
      });
    }
  }

  emitRing(x, y, maxRadius, color) {
    this.rings.push({ x, y, r: 20, maxRadius, color, life: 0.42, maxLife: 0.42 });
  }

  emitText(x, y, text, color) {
    this.texts.push({ x, y, text, color, life: 0.85, maxLife: 0.85 });
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      p.vy *= 0.96;
    }

    for (let i = this.rings.length - 1; i >= 0; i -= 1) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.rings.splice(i, 1);
        continue;
      }
      const progress = 1 - r.life / r.maxLife;
      r.r = 20 + (r.maxRadius - 20) * progress;
    }

    for (let i = this.texts.length - 1; i >= 0; i -= 1) {
      const t = this.texts[i];
      t.life -= dt;
      t.y -= 28 * dt;
      if (t.life <= 0) {
        this.texts.splice(i, 1);
      }
    }
  }

  render(ctx) {
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    for (const r of this.rings) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, r.life / r.maxLife);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const t of this.texts) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, (t.life / t.maxLife) * 1.4);
      ctx.font = 'bold 14px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }
  }

  clear() {
    this.particles.length = 0;
    this.rings.length = 0;
    this.texts.length = 0;
  }
}

class Planet {
  constructor() {
    this.reset();
  }

  reset() {
    this.x = CONFIG.PLANET.X;
    this.y = CONFIG.PLANET.Y;
    this.radius = CONFIG.PLANET.RADIUS;
    this.health = CONFIG.PLANET.MAX_HEALTH;
    this.rotation = 0;
    this.aimAngle = -Math.PI * 0.5;
    this.fireCooldown = 0;
    this.pulseCooldown = 0;
    this.hitFlashTimer = 0;
    this.warningPulse = 0;
  }

  update(dt, input, isPlaying) {
    this.rotation += CONFIG.PLANET.ROTATION_SPEED * dt;
    if (this.hitFlashTimer > 0) this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
    if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (this.pulseCooldown > 0) this.pulseCooldown = Math.max(0, this.pulseCooldown - dt);
    if (this.health <= CONFIG.PLANET.CRITICAL_HEALTH) {
      this.warningPulse += dt * 6;
    }

    if (!isPlaying) return;

    const keyRot = input.getTurretRotateAxis();
    if (keyRot !== 0) {
      this.aimAngle += keyRot * CONFIG.DEFENSE.TURRET_ROTATE_SPEED * dt;
    } else if (input.pointer.active) {
      const dx = input.pointer.logicalX - this.x;
      const dy = input.pointer.logicalY - this.y;
      if (Math.hypot(dx, dy) > 8) {
        this.aimAngle = Math.atan2(dy, dx);
      }
    }
  }

  takeDamage(amount) {
    this.health = Math.max(0, this.health - amount);
    this.hitFlashTimer = 0.38;
    return this.health <= 0;
  }

  isCritical() {
    return this.health <= CONFIG.PLANET.CRITICAL_HEALTH;
  }

  render(ctx, isPlaying) {
    ctx.save();
    ctx.translate(this.x, this.y);

    // Outer atmosphere glow
    const isCrit = this.isCritical();
    const glowAlpha = isCrit ? 0.28 + 0.16 * Math.sin(this.warningPulse) : 0.24;
    const atmoGrad = ctx.createRadialGradient(0, 0, this.radius * 0.9, 0, 0, this.radius + 26);
    atmoGrad.addColorStop(0, isCrit ? `rgba(248, 113, 113, ${glowAlpha})` : `rgba(56, 189, 248, ${glowAlpha})`);
    atmoGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = atmoGrad;
    ctx.beginPath();
    ctx.arc(0, 0, this.radius + 26, 0, Math.PI * 2);
    ctx.fill();

    // Planet body
    const bodyGrad = ctx.createRadialGradient(-18, -18, 10, 0, 0, this.radius);
    bodyGrad.addColorStop(0, '#38bdf8');
    bodyGrad.addColorStop(0.55, '#0284c7');
    bodyGrad.addColorStop(1, '#0c2d57');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.arc(0, 0, this.radius, 0, Math.PI * 2);
    ctx.fill();

    // Rotating surface continents clipped inside planet
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, this.radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.rotate(this.rotation);
    ctx.fillStyle = 'rgba(52, 211, 153, 0.36)';
    ctx.beginPath();
    ctx.ellipse(-18, -12, 24, 14, 0.4, 0, Math.PI * 2);
    ctx.ellipse(22, 16, 20, 12, -0.3, 0, Math.PI * 2);
    ctx.ellipse(10, -28, 14, 9, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Hit flash overlay
    if (this.hitFlashTimer > 0) {
      ctx.fillStyle = `rgba(248, 113, 113, ${this.hitFlashTimer * 1.4})`;
      ctx.beginPath();
      ctx.arc(0, 0, this.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Orbital defense ring
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, CONFIG.PLANET.TURRET_RADIUS, 0, Math.PI * 2);
    ctx.stroke();

    // Orbital defense turret
    const tx = Math.cos(this.aimAngle) * CONFIG.PLANET.TURRET_RADIUS;
    const ty = Math.sin(this.aimAngle) * CONFIG.PLANET.TURRET_RADIUS;

    if (isPlaying) {
      // Subtle aiming line
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.24)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(Math.cos(this.aimAngle) * 280, Math.sin(this.aimAngle) * 280);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(this.aimAngle);
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = '#0ea5e9';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-8, -8);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-8, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }
}

class ShiftingGeometryManager {
  constructor() {
    this.active = false;
    this.state = 'STABLE'; // STABLE | WARNING | SHIFTING
    this.timer = 0;
    this.barriers = [];
    this.cfg = null;
  }

  reset(levelConfig) {
    this.active = Boolean(levelConfig.hasShiftingGeometry);
    this.cfg = levelConfig.geometry || null;
    this.state = 'STABLE';
    this.timer = this.cfg ? this.cfg.stableDuration : 0;
    this.barriers = [];

    if (this.active && this.cfg) {
      // Two opposing orbital armored barriers with wide open corridors
      this.barriers = [
        { angle: 0, startAngle: 0, targetAngle: 0, radius: this.cfg.orbitRadius, span: this.cfg.arcSpan, thickness: this.cfg.thickness },
        { angle: Math.PI, startAngle: Math.PI, targetAngle: Math.PI, radius: this.cfg.orbitRadius, span: this.cfg.arcSpan, thickness: this.cfg.thickness }
      ];
    }
  }

  update(dt, sound) {
    if (!this.active || !this.cfg) return;

    this.timer -= dt;
    if (this.state === 'STABLE' && this.timer <= 0) {
      this.state = 'WARNING';
      this.timer = this.cfg.warningDuration;
      for (const b of this.barriers) {
        b.startAngle = b.angle;
        b.targetAngle = b.angle + this.cfg.shiftDelta;
      }
      if (sound) sound.playWarning();
    } else if (this.state === 'WARNING' && this.timer <= 0) {
      this.state = 'SHIFTING';
      this.timer = this.cfg.shiftDuration;
      if (sound) sound.playGeometryShift();
    } else if (this.state === 'SHIFTING') {
      const progress = Math.min(1, 1 - this.timer / this.cfg.shiftDuration);
      const eased = 0.5 - 0.5 * Math.cos(progress * Math.PI);
      for (const b of this.barriers) {
        b.angle = b.startAngle + (b.targetAngle - b.startAngle) * eased;
      }
      if (this.timer <= 0) {
        this.state = 'STABLE';
        this.timer = this.cfg.stableDuration;
        for (const b of this.barriers) {
          b.angle = b.targetAngle;
        }
      }
    }
  }

  _normalizeAngleDiff(a, b) {
    let d = (a - b) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  hitsBarrier(x, y, radius) {
    if (!this.active) return null;
    const dx = x - CONFIG.PLANET.X;
    const dy = y - CONFIG.PLANET.Y;
    const dist = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);

    for (const b of this.barriers) {
      const halfThick = b.thickness * 0.5 + radius;
      if (Math.abs(dist - b.radius) <= halfThick) {
        const diff = Math.abs(this._normalizeAngleDiff(angle, b.angle));
        if (diff <= b.span * 0.5 + radius / b.radius) {
          return b;
        }
      }
    }
    return null;
  }

  render(ctx) {
    if (!this.active) return;

    const isWarn = this.state === 'WARNING';
    const isShift = this.state === 'SHIFTING';

    ctx.save();
    ctx.translate(CONFIG.PLANET.X, CONFIG.PLANET.Y);

    for (const b of this.barriers) {
      const start = b.angle - b.span * 0.5;
      const end = b.angle + b.span * 0.5;

      // Warning preview ghost arc
      if (isWarn) {
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
        ctx.lineWidth = b.thickness;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, b.radius, b.targetAngle - b.span * 0.5, b.targetAngle + b.span * 0.5);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Main armored barrier
      ctx.strokeStyle = isWarn ? '#fbbf24' : isShift ? '#f97316' : '#64748b';
      ctx.lineWidth = b.thickness;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, b.radius, start, end);
      ctx.stroke();

      ctx.strokeStyle = isWarn ? '#fef08a' : '#cbd5e1';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, b.radius, start, end);
      ctx.stroke();
    }

    if (isWarn) {
      ctx.font = 'bold 12px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fde047';
      ctx.fillText('ORBITAL SHIFT INCOMING', 0, -this.cfg.orbitRadius - 22);
    }

    ctx.restore();
  }
}

class DefenseSystem {
  constructor() {
    this.projectiles = [];
  }

  reset() {
    this.projectiles = [];
  }

  tryFire(planet, sound) {
    if (planet.fireCooldown > 0) return false;
    planet.fireCooldown = CONFIG.DEFENSE.FIRE_COOLDOWN;
    const tx = planet.x + Math.cos(planet.aimAngle) * (CONFIG.PLANET.TURRET_RADIUS + 10);
    const ty = planet.y + Math.sin(planet.aimAngle) * (CONFIG.PLANET.TURRET_RADIUS + 10);
    this.projectiles.push({
      x: tx,
      y: ty,
      vx: Math.cos(planet.aimAngle) * CONFIG.DEFENSE.PROJECTILE_SPEED,
      vy: Math.sin(planet.aimAngle) * CONFIG.DEFENSE.PROJECTILE_SPEED,
      radius: CONFIG.DEFENSE.PROJECTILE_RADIUS,
      dead: false
    });
    if (sound) sound.playFire();
    return true;
  }

  tryPulse(planet, threats, particles, state, sound) {
    if (planet.pulseCooldown > 0) return 0;
    planet.pulseCooldown = CONFIG.DEFENSE.PULSE_COOLDOWN;
    particles.emitRing(planet.x, planet.y, CONFIG.DEFENSE.PULSE_RADIUS, '#38bdf8');
    if (sound) sound.playPulse();

    let intercepted = 0;
    for (const t of threats) {
      if (t.destroyed || t.hasImpacted) continue;
      if (Math.hypot(t.x - planet.x, t.y - planet.y) <= CONFIG.DEFENSE.PULSE_RADIUS + t.radius) {
        t.destroyed = true;
        intercepted += 1;
        state.interceptions += 1;
        state.combo += 1;
        state.score += t.score * Math.min(4, state.combo);
        particles.emitBurst(t.x, t.y, '#38bdf8', 12, 170);
        particles.emitText(t.x, t.y - 10, `+${t.score * Math.min(4, state.combo)}`, '#7dd3fc');
      }
    }
    return intercepted;
  }

  update(dt, geometry, particles) {
    for (let i = this.projectiles.length - 1; i >= 0; i -= 1) {
      const p = this.projectiles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (geometry && geometry.hitsBarrier(p.x, p.y, p.radius)) {
        p.dead = true;
        particles.emitBurst(p.x, p.y, '#fbbf24', 5, 90);
      }

      if (
        p.dead ||
        p.x < -30 ||
        p.x > CONFIG.LOGICAL_WIDTH + 30 ||
        p.y < -30 ||
        p.y > CONFIG.LOGICAL_HEIGHT + 30
      ) {
        this.projectiles.splice(i, 1);
      }
    }
  }

  render(ctx) {
    for (const p of this.projectiles) {
      ctx.save();
      ctx.fillStyle = '#38bdf8';
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

class ThreatManager {
  constructor() {
    this.threats = [];
    this.spawnTimer = 0;
  }

  reset() {
    this.threats = [];
    this.spawnTimer = 0.8;
  }

  _pickType(weights) {
    const r = Math.random();
    if (r < weights.asteroid) return 'asteroid';
    if (r < weights.asteroid + weights.comet) return 'comet';
    return 'seeker';
  }

  spawnThreat(levelConfig) {
    const type = this._pickType(levelConfig.weights);
    const spec = CONFIG.THREATS[type];
    const edge = Math.floor(Math.random() * 4);
    let x = 0;
    let y = 0;
    if (edge === 0) { x = Math.random() * CONFIG.LOGICAL_WIDTH; y = -30; }
    else if (edge === 1) { x = CONFIG.LOGICAL_WIDTH + 30; y = Math.random() * CONFIG.LOGICAL_HEIGHT; }
    else if (edge === 2) { x = Math.random() * CONFIG.LOGICAL_WIDTH; y = CONFIG.LOGICAL_HEIGHT + 30; }
    else { x = -30; y = Math.random() * CONFIG.LOGICAL_HEIGHT; }

    const dx = CONFIG.PLANET.X - x;
    const dy = CONFIG.PLANET.Y - y;
    const len = Math.hypot(dx, dy) || 1;
    const speed = levelConfig.baseThreatSpeed * spec.speedScale * (0.9 + Math.random() * 0.22);

    this.threats.push({
      type,
      x,
      y,
      vx: (dx / len) * speed,
      vy: (dy / len) * speed,
      speed,
      radius: spec.radius,
      damage: spec.damage,
      score: spec.score,
      rotation: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 2.4,
      hasImpacted: false,
      destroyed: false
    });
  }

  update(dt, levelConfig, planet, geometry, particles, state, sound) {
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.threats.length < levelConfig.maxThreats) {
      this.spawnTimer = levelConfig.spawnInterval * (0.8 + Math.random() * 0.4);
      this.spawnThreat(levelConfig);
    }

    for (let i = this.threats.length - 1; i >= 0; i -= 1) {
      const t = this.threats[i];
      if (t.destroyed || t.hasImpacted) {
        this.threats.splice(i, 1);
        continue;
      }

      if (t.type === 'seeker') {
        // Gentle homing curve toward planet
        const dx = planet.x - t.x;
        const dy = planet.y - t.y;
        const len = Math.hypot(dx, dy) || 1;
        t.vx += ((dx / len) * t.speed - t.vx) * Math.min(1, dt * 1.4);
        t.vy += ((dy / len) * t.speed - t.vy) * Math.min(1, dt * 1.4);
      }

      t.x += t.vx * dt;
      t.y += t.vy * dt;
      t.rotation += t.spin * dt;

      // Deflect off shifting geometry barriers cleanly
      if (geometry && geometry.hitsBarrier(t.x, t.y, t.radius)) {
        const bx = t.x - planet.x;
        const by = t.y - planet.y;
        const blen = Math.hypot(bx, by) || 1;
        const nx = bx / blen;
        const ny = by / blen;
        const dot = t.vx * nx + t.vy * ny;
        if (dot < 0) {
          t.vx -= 1.6 * dot * nx;
          t.vy -= 1.6 * dot * ny;
          t.x += nx * 4;
          t.y += ny * 4;
          particles.emitBurst(t.x, t.y, '#cbd5e1', 5, 95);
        }
      }

      // Planet impact check (strictly once per threat via hasImpacted flag)
      const distToPlanet = Math.hypot(t.x - planet.x, t.y - planet.y);
      if (!t.hasImpacted && distToPlanet <= planet.radius + t.radius * 0.82) {
        t.hasImpacted = true;
        planet.takeDamage(t.damage);
        state.combo = 0;
        state.cameraShake = 0.3;
        particles.emitBurst(t.x, t.y, '#f87171', 16, 190);
        particles.emitRing(planet.x, planet.y, planet.radius + 44, '#f87171');
        particles.emitText(t.x, t.y - 14, `-${t.damage} HP`, '#fca5a5');
        if (sound) sound.playImpact();
        this.threats.splice(i, 1);
      }
    }
  }

  checkProjectileInterceptions(projectiles, particles, state, sound) {
    for (const p of projectiles) {
      if (p.dead) continue;
      for (const t of this.threats) {
        if (t.destroyed || t.hasImpacted) continue;
        if (Math.hypot(p.x - t.x, p.y - t.y) <= p.radius + t.radius) {
          p.dead = true;
          t.destroyed = true;
          state.interceptions += 1;
          state.combo += 1;
          const pts = t.score * Math.min(4, state.combo);
          state.score += pts;
          particles.emitBurst(t.x, t.y, '#fde047', 12, 165);
          particles.emitText(t.x, t.y - 12, `+${pts}`, '#fde047');
          if (sound) sound.playIntercept();
          break;
        }
      }
    }
  }

  render(ctx, assets) {
    for (const t of this.threats) {
      const img = assets.get(t.type);
      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.rotate(t.rotation);
      if (img) {
        const size = t.radius * 2.3;
        ctx.drawImage(img, -size * 0.5, -size * 0.5, size, size);
      } else {
        ctx.fillStyle = '#94a3b8';
        ctx.beginPath();
        ctx.arc(0, 0, t.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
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
    this.hudTimerLabelEl = document.getElementById('hud-timer-label');
    this.hudTimeEl = document.getElementById('hud-time');
    this.hudObjectiveEl = document.getElementById('hud-objective');
    this.hudHealthBar = document.getElementById('hud-health-bar');
    this.hudPulseBar = document.getElementById('hud-pulse-bar');
    this.hudThreatsEl = document.getElementById('hud-threats');

    this.btnMute = document.getElementById('btn-mute');
    this.volumeSlider = document.getElementById('volume-slider');
    this.btnPause = document.getElementById('btn-pause');

    this.overlayEl = document.getElementById('overlay');
    this.overlayBadgeEl = document.getElementById('overlay-badge');
    this.overlayTitleEl = document.getElementById('overlay-title');
    this.overlaySubtitleEl = document.getElementById('overlay-subtitle');
    this.overlayStatsEl = document.getElementById('overlay-stats');
    this.instructionsPanelEl = document.getElementById('instructions-panel');
    this.controlsGuideEl = document.getElementById('controls-guide');
    this.overlayActionsEl = document.getElementById('overlay-actions');

    this.assets = new AssetLoader();
    this.sound = new SoundEngine();
    this.input = new InputHandler(this.canvas, (isHidden) => {
      if (isHidden && this.state.screen === GAME_STATES.PLAYING) {
        this.setState(GAME_STATES.PAUSED);
      }
    });
    this.bg = new SpaceBackground();
    this.planet = new Planet();
    this.geometry = new ShiftingGeometryManager();
    this.defense = new DefenseSystem();
    this.threats = new ThreatManager();
    this.particles = new ParticleSystem();

    this.state = createInitialState(1);
    this.lastTimestamp = 0;
    this.rafId = null;

    this._handleResize = this._handleResize.bind(this);
    this._loop = this._loop.bind(this);
  }

  async init() {
    this._handleResize();
    window.addEventListener('resize', this._handleResize);
    this._bindAudioAndHudButtons();
    this.setState(GAME_STATES.LOADING);

    await this.assets.loadAll((p) => {
      this.state.loadProgress = p;
    });
    this.state.assetsLoaded = true;
    this.setState(GAME_STATES.MENU);

    if (this.rafId === null) {
      this.lastTimestamp = performance.now();
      this.rafId = requestAnimationFrame(this._loop);
    }
  }

  _bindAudioAndHudButtons() {
    if (this.btnMute) {
      this.btnMute.addEventListener('click', () => this.toggleMute());
    }
    if (this.volumeSlider) {
      this.volumeSlider.addEventListener('input', (e) => {
        this.sound.setVolume(e.target.value);
      });
    }
    if (this.btnPause) {
      this.btnPause.addEventListener('click', () => {
        if (this.state.screen === GAME_STATES.PLAYING || this.state.screen === GAME_STATES.PAUSED) {
          this.setState(this.state.screen === GAME_STATES.PLAYING ? GAME_STATES.PAUSED : GAME_STATES.PLAYING);
        }
      });
    }
  }

  toggleMute() {
    this.sound.setMuted(!this.sound.muted);
    if (this.btnMute) {
      this.btnMute.textContent = this.sound.muted ? '🔇' : '🔊';
    }
  }

  _handleResize() {
    const rect = this.wrapper.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const aspect = CONFIG.LOGICAL_WIDTH / CONFIG.LOGICAL_HEIGHT;
    let w = rect.width;
    let h = w / aspect;
    if (h > rect.height) {
      h = rect.height;
      w = h * aspect;
    }
    this.canvas.style.width = `${Math.floor(w)}px`;
    this.canvas.style.height = `${Math.floor(h)}px`;
    this.canvas.width = Math.floor(CONFIG.LOGICAL_WIDTH * dpr);
    this.canvas.height = Math.floor(CONFIG.LOGICAL_HEIGHT * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  startLevel(levelId, preserveScore = false) {
    const prevScore = preserveScore ? this.state.score : 0;
    this.state = createInitialState(levelId);
    this.state.assetsLoaded = true;
    this.state.loadProgress = 1;
    this.state.score = prevScore;

    this.planet.reset();
    this.geometry.reset(LEVEL_CONFIGS[levelId]);
    this.defense.reset();
    this.threats.reset();
    this.particles.clear();
    this.input.resetAllInputs();
    this.sound.startAmbience();

    this.setState(GAME_STATES.PLAYING);
    if (typeof this.canvas.focus === 'function') {
      this.canvas.focus({ preventScroll: true });
    }
  }

  setState(nextState) {
    this.state.screen = nextState;
    const isPlaying = nextState === GAME_STATES.PLAYING;

    this.hudEl.classList.toggle('hidden', !isPlaying && nextState !== GAME_STATES.PAUSED);
    this.controlsBarEl.classList.toggle('hidden', !isPlaying);
    this.overlayEl.classList.toggle('hidden', isPlaying);

    if (isPlaying) {
      this._updateHud();
      return;
    }
    this._renderOverlay();
  }

  _renderOverlay() {
    this.overlayStatsEl.classList.add('hidden');
    this.instructionsPanelEl.classList.add('hidden');
    this.controlsGuideEl.classList.remove('hidden');
    this.overlayActionsEl.innerHTML = '';

    const { screen, currentLevel, score, interceptions, elapsedTime, failureReason } = this.state;
    const cfg = LEVEL_CONFIGS[currentLevel];

    if (screen === GAME_STATES.LOADING) {
      this.overlayBadgeEl.textContent = 'SYSTEM BOOT';
      this.overlayTitleEl.textContent = 'Initializing Defense Grid...';
      this.overlaySubtitleEl.textContent = 'Loading orbital sprites and telemetry.';
      return;
    }

    if (screen === GAME_STATES.MENU) {
      this.overlayBadgeEl.textContent = 'ORBITAL DEFENSE COMMAND';
      this.overlayTitleEl.textContent = 'Planet Defender';
      this.overlaySubtitleEl.textContent = 'Protect the planet from incoming cosmic threats across two distinct orbital sectors.';
      this._addButton('Play Level 1: Orbital Watch (Tutorial)', 'btn-primary', () => this.startLevel(1));
      this._addButton('Play Level 2: Shifting Bastion', 'btn-secondary', () => this.startLevel(2));
      this._addButton('Instructions & Briefing', 'btn-secondary', () => this.setState(GAME_STATES.INSTRUCTIONS));
      return;
    }

    if (screen === GAME_STATES.INSTRUCTIONS) {
      this.overlayBadgeEl.textContent = 'TACTICAL BRIEFING';
      this.overlayTitleEl.textContent = 'How to Defend';
      this.overlaySubtitleEl.textContent = 'Master aiming, interception, and shifting orbital geometry.';
      this.instructionsPanelEl.classList.remove('hidden');
      this.controlsGuideEl.classList.add('hidden');
      this._addButton('Start Level 1 (Tutorial)', 'btn-primary', () => this.startLevel(1));
      this._addButton('Back to Main Menu', 'btn-secondary', () => this.setState(GAME_STATES.MENU));
      return;
    }

    if (screen === GAME_STATES.PAUSED) {
      this.overlayBadgeEl.textContent = 'SIMULATION PAUSED';
      this.overlayTitleEl.textContent = 'Paused';
      this.overlaySubtitleEl.textContent = `Level ${currentLevel}: ${cfg.name}`;
      this._addButton('Resume', 'btn-primary', () => this.setState(GAME_STATES.PLAYING));
      this._addButton('Instant Restart', 'btn-secondary', () => this.startLevel(currentLevel));
      this._addButton('Main Menu', 'btn-secondary', () => this.setState(GAME_STATES.MENU));
      return;
    }

    this._showStats(Math.floor(score), interceptions, `${Math.floor(elapsedTime)}s`);

    if (screen === GAME_STATES.LEVEL_COMPLETE) {
      this.overlayBadgeEl.textContent = 'SECTOR SECURED';
      this.overlayTitleEl.textContent = `${cfg.name} Cleared!`;
      this.overlaySubtitleEl.textContent = 'Prepare for Level 2: shifting orbital barriers and a 60s countdown.';
      this._addButton('Continue to Level 2: Shifting Bastion', 'btn-primary', () => this.startLevel(2, true));
      this._addButton('Replay Level 1', 'btn-secondary', () => this.startLevel(1));
    } else if (screen === GAME_STATES.VICTORY) {
      this.overlayBadgeEl.textContent = 'MISSION ACCOMPLISHED';
      this.overlayTitleEl.textContent = 'Planet Saved!';
      this.overlaySubtitleEl.textContent = 'You mastered shifting orbital geometry and protected the planet.';
      this._addButton('Play Again (Level 1)', 'btn-primary', () => this.startLevel(1));
      this._addButton('Main Menu', 'btn-secondary', () => this.setState(GAME_STATES.MENU));
    } else if (screen === GAME_STATES.FAILURE) {
      this.overlayBadgeEl.textContent = 'CRITICAL INTEGRITY LOSS';
      this.overlayTitleEl.textContent = 'Planet Breached';
      this.overlaySubtitleEl.textContent = failureReason || 'Incoming threats overwhelmed orbital defenses.';
      this._addButton(`Instant Restart (Level ${currentLevel})`, 'btn-primary', () => this.startLevel(currentLevel));
      this._addButton('Main Menu', 'btn-secondary', () => this.setState(GAME_STATES.MENU));
    }
  }

  _showStats(score, interceptions, timeText) {
    this.overlayStatsEl.classList.remove('hidden');
    this.overlayStatsEl.innerHTML = `
      <div class="stat-box"><span class="stat-k">SCORE</span><span class="stat-v">${score}</span></div>
      <div class="stat-box"><span class="stat-k">INTERCEPTED</span><span class="stat-v">${interceptions}</span></div>
      <div class="stat-box"><span class="stat-k">TIME</span><span class="stat-v">${timeText}</span></div>
    `;
  }

  _addButton(label, cls, onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `btn ${cls}`;
    btn.textContent = label;
    btn.addEventListener('click', onClick);
    this.overlayActionsEl.appendChild(btn);
  }

  _updateHud() {
    const cfg = LEVEL_CONFIGS[this.state.currentLevel];
    this.hudLevelEl.textContent = `L${cfg.id} - ${cfg.name}`;
    this.hudScoreEl.textContent = `${Math.floor(this.state.score)}`;

    if (cfg.timeLimit > 0) {
      this.hudTimerLabelEl.textContent = 'COUNTDOWN';
      this.hudTimeEl.textContent = `${Math.ceil(this.state.timeRemaining)}s`;
    } else {
      this.hudTimerLabelEl.textContent = 'ELAPSED';
      this.hudTimeEl.textContent = `${Math.floor(this.state.elapsedTime)}s`;
    }

    this.hudObjectiveEl.textContent = cfg.objectiveType === 'INTERCEPT'
      ? `${this.state.interceptions} / ${cfg.targetInterceptions}`
      : `Survive ${Math.ceil(this.state.timeRemaining)}s`;

    this.hudHealthBar.style.width = `${(this.planet.health / CONFIG.PLANET.MAX_HEALTH) * 100}%`;
    const pulseReadyPct = 100 - (this.planet.pulseCooldown / CONFIG.DEFENSE.PULSE_COOLDOWN) * 100;
    this.hudPulseBar.style.width = `${Math.max(0, Math.min(100, pulseReadyPct))}%`;
    this.hudThreatsEl.textContent = `${this.threats.threats.length}`;
  }

  _update(dt) {
    if (this.input.consumeJustPressed('KeyM')) {
      this.toggleMute();
    }
    if (this.input.consumeJustPressed('KeyP') || this.input.consumeJustPressed('Escape')) {
      if (this.state.screen === GAME_STATES.PLAYING) {
        this.setState(GAME_STATES.PAUSED);
      } else if (this.state.screen === GAME_STATES.PAUSED) {
        this.setState(GAME_STATES.PLAYING);
      }
    }
    if (this.input.consumeJustPressed('KeyR') && this.state.screen === GAME_STATES.PLAYING) {
      this.startLevel(this.state.currentLevel);
    }

    this.bg.update(dt);
    this.planet.update(dt, this.input, this.state.screen === GAME_STATES.PLAYING);

    if (this.state.screen !== GAME_STATES.PLAYING) {
      this.input.clearFrameJustPressed();
      return;
    }

    const cfg = LEVEL_CONFIGS[this.state.currentLevel];

    if (this.state.cameraShake > 0) {
      this.state.cameraShake = Math.max(0, this.state.cameraShake - dt);
    }

    // Defense actions
    if (this.input.wantsFire() || this.input.consumePointerFire()) {
      this.defense.tryFire(this.planet, this.sound);
    }
    if (this.input.wantsPulse()) {
      this.defense.tryPulse(this.planet, this.threats.threats, this.particles, this.state, this.sound);
    }
    this.input.clearFrameJustPressed();

    // Update systems
    this.geometry.update(dt, this.sound);
    this.defense.update(dt, this.geometry, this.particles);
    this.threats.update(dt, cfg, this.planet, this.geometry, this.particles, this.state, this.sound);
    this.threats.checkProjectileInterceptions(this.defense.projectiles, this.particles, this.state, this.sound);
    this.particles.update(dt);

    // Timers & protection score
    this.state.elapsedTime += dt;
    this.state.protectionTick += dt;
    if (this.state.protectionTick >= 1.0) {
      this.state.protectionTick -= 1.0;
      this.state.score += CONFIG.SCORING.PROTECTION_PER_SEC;
    }

    if (this.planet.isCritical()) {
      this.state.lowHealthWarnTimer -= dt;
      if (this.state.lowHealthWarnTimer <= 0) {
        this.state.lowHealthWarnTimer = 1.8;
        this.sound.playLowHealth();
      }
    }

    if (cfg.timeLimit > 0) {
      this.state.timeRemaining = Math.max(0, this.state.timeRemaining - dt);
      const ceilSec = Math.ceil(this.state.timeRemaining);
      if (ceilSec <= 5 && ceilSec > 0 && ceilSec !== this.state.lastCountdownBeep) {
        this.state.lastCountdownBeep = ceilSec;
        this.sound.playCountdown();
      }
    }

    this._updateHud();

    // Win / Failure checks
    if (this.planet.health <= 0) {
      this.state.failureReason = 'Planet integrity reached 0%.';
      this.sound.playFailure();
      this.setState(GAME_STATES.FAILURE);
    } else if (cfg.objectiveType === 'INTERCEPT' && this.state.interceptions >= cfg.targetInterceptions) {
      this.state.score += CONFIG.SCORING.LEVEL_CLEAR_BONUS;
      this.sound.playVictory();
      this.setState(GAME_STATES.LEVEL_COMPLETE);
    } else if (cfg.objectiveType === 'SURVIVE_COUNTDOWN' && this.state.timeRemaining <= 0) {
      this.state.score += CONFIG.SCORING.LEVEL_CLEAR_BONUS + Math.floor(this.planet.health * 5);
      this.sound.playVictory();
      this.setState(GAME_STATES.VICTORY);
    }
  }

  _render() {
    this.ctx.save();
    if (this.state.cameraShake > 0) {
      const mag = this.state.cameraShake * 22;
      this.ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    this.bg.render(this.ctx);
    this.geometry.render(this.ctx);
    this.planet.render(this.ctx, this.state.screen === GAME_STATES.PLAYING);
    this.defense.render(this.ctx);
    this.threats.render(this.ctx, this.assets);
    this.particles.render(this.ctx);

    this.ctx.restore();
  }

  _loop(ts) {
    const dt = Math.min(CONFIG.MAX_DT, Math.max(0, (ts - this.lastTimestamp) / 1000));
    this.lastTimestamp = ts;

    this._update(dt);
    this._render();

    this.rafId = requestAnimationFrame(this._loop);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const game = new Game();
  window.planetDefender = game;
  game.init().catch((err) => {
    console.error('Planet Defender initialization error:', err);
  });
});
