/* 千古阵决胜 - Canvas 渲染器 */
(function (global) {
  'use strict';
  const D = global.GameData;
  const { GRID_W, GRID_H } = global.BattleConfig;
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function hexToRgba(hex, a) {
    const h = hex.replace('#', '');
    const r = parseInt(h.substring(0, 2), 16), g = parseInt(h.substring(2, 4), 16), b = parseInt(h.substring(4, 6), 16);
    return `rgba(${r},${g},${b},${a})`;
  }

  function mixHex(a, b, t) {
    const pa = a.replace('#',''), pb = b.replace('#','');
    const ar = parseInt(pa.substring(0,2),16), ag = parseInt(pa.substring(2,4),16), ab = parseInt(pa.substring(4,6),16);
    const br = parseInt(pb.substring(0,2),16), bg = parseInt(pb.substring(2,4),16), bb = parseInt(pb.substring(4,6),16);
    const r = Math.round(ar + (br - ar) * t), g = Math.round(ag + (bg - ag) * t), bl = Math.round(ab + (bb - ab) * t);
    return '#' + [r,g,bl].map(v => v.toString(16).padStart(2,'0')).join('');
  }

  class Renderer {
    constructor(canvas, colors, terrain) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.colors = colors;
      this.terrain = terrain || 'plain';
      this.zoom = 1;
      this.panX = 0;
      this.panY = 0;
      this.scale = 1;
      this.offsetX = 0;
      this.offsetY = 0;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.lowPerf = false;
      this.shake = 0;
      this.fxLevel = 2;
      this.envParticles = [];
      this.resize();
    }

    setColors(colors) { this.colors = colors; }
    setTerrain(t) { this.terrain = t; }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      const w = Math.max(10, rect.width), h = Math.max(10, rect.height);
      this.canvas.width = Math.floor(w * this.dpr);
      this.canvas.height = Math.floor(h * this.dpr);
      this.w = w; this.h = h;
      const base = Math.min(w / GRID_W, h / GRID_H);
      this.scale = base * 0.96 * this.zoom;
      this.offsetX = (w - GRID_W * this.scale) / 2 + this.panX;
      this.offsetY = (h - GRID_H * this.scale) / 2 + this.panY;
    }

    setView(zoom, panX, panY) {
      this.zoom = zoom; this.panX = panX; this.panY = panY;
      this.resize();
    }

    toScreen(x, y) { return { x: this.offsetX + x * this.scale, y: this.offsetY + y * this.scale }; }
    toWorld(sx, sy) { return { x: (sx - this.offsetX) / this.scale, y: (sy - this.offsetY) / this.scale }; }

    clear() {
      const c = this.ctx;
      const sx = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
      const sy = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
      c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      c.clearRect(0, 0, this.w, this.h);
      c.translate(sx, sy);
      this.shake = Math.max(0, this.shake - 0.6);
    }

    drawBackground(time) {
      const c = this.ctx;
      const col = this.colors;
      const g = c.createLinearGradient(0, 0, 0, this.h);
      g.addColorStop(0, col.bg || '#241c14');
      g.addColorStop(1, col.ground || '#3a2c1e');
      c.fillStyle = g;
      c.fillRect(0, 0, this.w, this.h);
      // 星河底光：与深蓝界面融合，主题自定义色仍然可见
      const sky = c.createRadialGradient(this.w / 2, this.h * 0.35, 0, this.w / 2, this.h * 0.35, this.h * 0.9);
      sky.addColorStop(0, 'rgba(40,60,130,0.22)');
      sky.addColorStop(1, 'rgba(6,9,22,0.5)');
      c.fillStyle = sky; c.fillRect(0, 0, this.w, this.h);

      // 战场边界
      const tl = this.toScreen(0, 0);
      const w = GRID_W * this.scale, h = GRID_H * this.scale;
      c.save();
      c.fillStyle = hexToRgba(col.ground || '#3a2c1e', 0.55);
      c.fillRect(tl.x, tl.y, w, h);
      c.fillStyle = 'rgba(18,28,68,0.16)';
      c.fillRect(tl.x, tl.y, w, h);
      c.strokeStyle = hexToRgba(col.line || '#cfd8e0', 0.35);
      c.lineWidth = 1.5;
      c.strokeRect(tl.x, tl.y, w, h);

      // 地形纹理
      c.save();
      c.beginPath(); c.rect(tl.x, tl.y, w, h); c.clip();
      if (this.terrain === 'forest') this._drawDots(tl, w, h, 60, '#2a4a2a', 3);
      if (this.terrain === 'mountain') this._drawMountains(tl, w, h);
      if (this.terrain === 'river') this._drawRiver(tl, w, h, time);
      // 细网格
      c.strokeStyle = '#ffffff0a';
      c.lineWidth = 1;
      for (let x = 0; x <= GRID_W; x++) { c.beginPath(); c.moveTo(tl.x + x * this.scale, tl.y); c.lineTo(tl.x + x * this.scale, tl.y + h); c.stroke(); }
      for (let y = 0; y <= GRID_H; y++) { c.beginPath(); c.moveTo(tl.x, tl.y + y * this.scale); c.lineTo(tl.x + w, tl.y + y * this.scale); c.stroke(); }
      // 中线
      c.strokeStyle = hexToRgba(col.line || '#fff', 0.18);
      c.setLineDash([6, 6]);
      c.beginPath(); c.moveTo(tl.x + w / 2, tl.y); c.lineTo(tl.x + w / 2, tl.y + h); c.stroke();
      c.setLineDash([]);
      c.restore();
      c.restore();
    }

    _drawDots(tl, w, h, n, color, r) {
      const c = this.ctx;
      c.fillStyle = color;
      for (let i = 0; i < n; i++) {
        const x = tl.x + ((i * 137.5) % 100) / 100 * w;
        const y = tl.y + ((i * 71.3) % 100) / 100 * h;
        c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
      }
    }
    _drawMountains(tl, w, h) {
      const c = this.ctx;
      c.fillStyle = '#ffffff0d';
      for (let i = 0; i < 8; i++) {
        const x = tl.x + (i + 0.5) / 8 * w, y = tl.y + h * (0.25 + 0.5 * ((i * 37) % 10) / 10);
        c.beginPath(); c.moveTo(x - this.scale * 1.2, y + this.scale); c.lineTo(x, y - this.scale); c.lineTo(x + this.scale * 1.2, y + this.scale); c.fill();
      }
    }
    _drawRiver(tl, w, h, time) {
      const c = this.ctx;
      c.strokeStyle = '#4a90b055'; c.lineWidth = this.scale * 1.2;
      c.beginPath();
      for (let i = 0; i <= 40; i++) {
        const x = tl.x + i / 40 * w;
        const y = tl.y + h * 0.5 + Math.sin(i * 0.5 + time * 0.5) * h * 0.06;
        i === 0 ? c.moveTo(x, y) : c.lineTo(x, y);
      }
      c.stroke();
    }

    drawFormationLines(engine) {
      if (!engine) return;
      const c = this.ctx;
      const col = this.colors;
      for (let team = 0; team < 2; team++) {
        const army = team === 0 ? engine.cfg.player : engine.cfg.enemy;
        const f = D.FORMATIONS[army && army.formation];
        if (!f) continue;
        const integrity = engine.integrity[team];
        const alpha = integrity > 69 ? 0.5 : integrity > 39 ? 0.3 + 0.2 * Math.sin(engine.time * 8) : 0.12;
        c.strokeStyle = hexToRgba(col.line || '#fff', alpha);
        c.lineWidth = 1;
        // 连接真实存活单位（按阵法序），破阵/死亡时连线自然断裂
        const alive = engine.units.filter(u => u.alive && u.team === team && !u.phantom)
          .sort((a, b) => a.formationIndex - b.formationIndex);
        const limit = Math.min(alive.length, this.fxLevel === 0 ? 40 : 160);
        for (let i = 0; i < limit - 1; i++) {
          const a = this.toScreen(alive[i].x, alive[i].y);
          const b = this.toScreen(alive[i + 1].x, alive[i + 1].y);
          if (Math.hypot(a.x - b.x, a.y - b.y) > this.scale * 3.5) continue;
          c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
        }
      }
    }

    drawWeakPoints(engine, show) {
      if (!engine || !show) return;
      const c = this.ctx;
      for (let team = 0; team < 2; team++) {
        const army = team === 0 ? engine.cfg.player : engine.cfg.enemy;
        const f = D.FORMATIONS[army && army.formation];
        if (!f) continue;
        // 弱点跟随实际阵型位置（含玩家拖放偏移），而不是固定模板中心
        const positions = D.resolvePositions(army, team);
        const wx = f.weakX * GRID_W, wy = f.weakY * GRID_H;
        let wxPos = wx, wyPos = wy, best = Infinity;
        positions.forEach(p => {
          const d = Math.hypot(p.x - wx, p.y - wy);
          if (d < best) { best = d; wxPos = p.x; wyPos = p.y; }
        });
        const w = this.toScreen(wxPos, wyPos);
        const r = this.scale * 1.6;
        const pulse = 0.6 + 0.4 * Math.sin(engine.time * 4);
        c.strokeStyle = hexToRgba(this.colors.break || '#e05040', pulse);
        c.lineWidth = 2;
        c.setLineDash([5, 4]);
        c.beginPath(); c.arc(w.x, w.y, r, 0, TAU); c.stroke();
        c.setLineDash([]);
        c.fillStyle = hexToRgba(this.colors.break || '#e05040', 0.15);
        c.beginPath(); c.arc(w.x, w.y, r, 0, TAU); c.fill();
        c.font = '11px sans-serif'; c.textAlign = 'center';
        c.fillStyle = hexToRgba(this.colors.break || '#e05040', 0.9);
        c.fillText('弱点', w.x, w.y - r - 4);
      }
    }

    drawFlags(engine, deployMode) {
      if (!engine) return;
      const c = this.ctx;
      const col = this.colors;
      for (const f of engine.flags) {
        if (!f.alive && !f.destroyedAnimated) continue;
        const p = this.toScreen(f.x, f.y);
        const teamColor = f.team === 0 ? col.p : col.e;
        const alpha = f.alive ? 1 : 0.25;

        // 光环
        if (f.alive && f.radius > 0) {
          const rr = f.radius * this.scale;
          const g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, rr);
          g.addColorStop(0, hexToRgba(teamColor, 0.16));
          g.addColorStop(1, hexToRgba(teamColor, 0));
          c.fillStyle = g;
          c.beginPath(); c.arc(p.x, p.y, rr, 0, TAU); c.fill();
          c.strokeStyle = hexToRgba(teamColor, 0.35);
          c.lineWidth = 1;
          c.setLineDash([4, 5]);
          c.beginPath(); c.arc(p.x, p.y, rr, 0, TAU); c.stroke();
          c.setLineDash([]);
          // 脉动光圈
          if (this.fxLevel > 0 && f.alive) {
            const pulse = (engine.time * 0.45 + f.x * 0.1) % 1;
            c.strokeStyle = hexToRgba(col.flag || '#d9a441', (1 - pulse) * 0.45);
            c.lineWidth = 2;
            c.beginPath(); c.arc(p.x, p.y, rr * (0.2 + pulse * 0.8), 0, TAU); c.stroke();
            // 符文粒子
            if (this.fxLevel === 2) {
              for (let i = 0; i < 6; i++) {
                const a = engine.time * 0.9 + i / 6 * TAU;
                const orbit = rr * 0.7;
                c.fillStyle = hexToRgba(col.flag || '#d9a441', 0.55 + 0.25 * Math.sin(engine.time * 3 + i));
                c.beginPath(); c.arc(p.x + Math.cos(a) * orbit, p.y + Math.sin(a) * orbit, 2, 0, TAU); c.fill();
              }
            }
          }
        }

        // 光柱
        const pillarH = this.scale * 2.6;
        const pg = c.createLinearGradient(p.x, p.y, p.x, p.y - pillarH);
        pg.addColorStop(0, hexToRgba(teamColor, 0.7 * alpha));
        pg.addColorStop(1, hexToRgba(teamColor, 0));
        c.fillStyle = pg;
        c.fillRect(p.x - this.scale * 0.16, p.y - pillarH, this.scale * 0.32, pillarH);

        // 旗面
        c.save();
        c.translate(p.x, p.y - pillarH * 0.7);
        const spin = engine.time * 0.8 + f.x;
        c.rotate(Math.sin(spin) * 0.12);
        c.fillStyle = hexToRgba(col.flag || '#d9a441', alpha);
        c.fillRect(0, -this.scale * 0.5, this.scale * 0.9, this.scale * 0.75);
        c.fillStyle = '#1a1208';
        c.font = `${Math.floor(this.scale * 0.55)}px serif`;
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(D.FLAGS[f.type].icon, this.scale * 0.45, -this.scale * 0.12);
        c.restore();

        // 血条
        if (!deployMode) {
          const bw = this.scale * 1.6;
          c.fillStyle = '#0009';
          c.fillRect(p.x - bw / 2, p.y + this.scale * 0.35, bw, 4);
          c.fillStyle = f.hp / f.maxHp > 0.4 ? teamColor : '#e04030';
          c.fillRect(p.x - bw / 2, p.y + this.scale * 0.35, bw * (f.hp / f.maxHp), 4);
        }
        // 占领进度
        if (f.captureProgress > 0) {
          c.strokeStyle = f.captureTeam === 0 ? col.p : col.e;
          c.lineWidth = 3;
          c.beginPath(); c.arc(p.x, p.y, this.scale * 0.9, -Math.PI / 2, -Math.PI / 2 + TAU * (f.captureProgress / 3)); c.stroke();
        }
      }
    }

    drawUnits(engine, deployMode) {
      if (!engine) return;
      const c = this.ctx;
      const col = this.colors;
      const r = Math.max(3, this.scale * 0.28);
      const masses = [];

      for (const u of engine.units) {
        if (!u.alive) continue;
        const p = this.toScreen(u.x, u.y);
        const teamColor = u.team === 0 ? col.p : col.e;
        const typeColor = col[u.type] || teamColor;
        const hpRatio = u.hp / u.maxHp;
        // 血色渐变：满血兵种色 → 半血橙 → 濒死灰
        const hurtColor = hpRatio < 0.45
          ? mixHex('#e08a3c', col.rout || '#888888', clamp((0.45 - hpRatio) / 0.45, 0, 1))
          : mixHex(typeColor, '#e08a3c', hpRatio < 1 ? (1 - hpRatio) * 0.7 : 0);
        const color = u.phantom ? hexToRgba(teamColor, 0.3) : hexToRgba(hurtColor, 0.95);

        // 发光核心 + 拖尾（fxLevel=2 时开启，省电/大军降级）
        if (this.fxLevel === 2 && !deployMode) {
          const glowR = r * 2.2;
          c.fillStyle = hexToRgba(hurtColor, 0.13);
          c.beginPath(); c.arc(p.x, p.y, glowR, 0, TAU); c.fill();
          if (u.state === 'charge' || u.state === 'march' || u.type === 'cavalry') {
            const tx = u.x - (u.team === 0 ? 0.42 : -0.42);
            const tp = this.toScreen(tx, u.y);
            c.strokeStyle = hexToRgba(u.type === 'cavalry' ? (col.charge || '#ffb060') : hurtColor, u.type === 'cavalry' ? 0.45 : 0.24);
            c.lineWidth = r * (u.type === 'cavalry' ? 0.9 : 0.6);
            c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(tp.x, tp.y); c.stroke();
          }
          // 锥形阵金刺
          if (u.type === 'cavalry' && u.chargeBonus && u.state === 'charge') {
            c.strokeStyle = hexToRgba(col.flag || '#d9a441', 0.7);
            c.lineWidth = 1.5;
            const dx = u.team === 0 ? 1 : -1;
            c.beginPath(); c.moveTo(p.x + dx * r, p.y); c.lineTo(p.x + dx * r * 3, p.y); c.stroke();
          }
        }

        this._drawShape(p.x, p.y, r, D.UNIT_TYPES[u.type].shape, color, teamColor);
        if (this.fxLevel === 2 && !u.phantom) {
          c.fillStyle = hexToRgba('#ffffff', 0.55);
          c.beginPath(); c.arc(p.x, p.y, Math.max(1, r * 0.32), 0, TAU); c.fill();
        }
        // 溃散灰化
        if (engine.integrity[u.team] < 20) {
          c.fillStyle = hexToRgba(col.rout || '#888', 0.5);
          c.beginPath(); c.arc(p.x, p.y, r, 0, TAU); c.fill();
        }
        // 策士法环
        if (u.type === 'strategist' && !this.lowPerf) {
          c.strokeStyle = hexToRgba(typeColor, 0.4 + 0.2 * Math.sin(engine.time * 3 + u.id));
          c.lineWidth = 1;
          c.beginPath(); c.arc(p.x, p.y, r * 2, 0, TAU); c.stroke();
        }
        // 选中高亮
        if (u.selected) {
          c.strokeStyle = '#fff'; c.lineWidth = 2;
          c.beginPath(); c.arc(p.x, p.y, r + 3, 0, TAU); c.stroke();
        }
        // 500人模式远处合并：按小队绘制轮廓
        if (engine.units.length > 400 && !deployMode) {
          masses.push(p);
        }
      }

      // 大规模时的小队轮廓
      if (masses.length > 0 && engine.units.length > 400) {
        c.strokeStyle = hexToRgba(col.line || '#fff', 0.2);
        c.lineWidth = 1;
        for (const a of masses) {
          for (const b of masses) {
            if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) < this.scale * 0.8) {
              c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
            }
          }
        }
      }
    }

    _drawShape(x, y, r, shape, fill, stroke) {
      const c = this.ctx;
      c.fillStyle = fill;
      c.strokeStyle = hexToRgba(stroke || '#fff', 0.5);
      c.lineWidth = 0.8;
      c.beginPath();
      if (shape === 'circle') c.arc(x, y, r, 0, TAU);
      else if (shape === 'square') c.rect(x - r, y - r, r * 2, r * 2);
      else if (shape === 'triangle') { c.moveTo(x, y - r * 1.2); c.lineTo(x + r, y + r); c.lineTo(x - r, y + r); c.closePath(); }
      else if (shape === 'diamond') { c.moveTo(x, y - r * 1.2); c.lineTo(x + r, y); c.lineTo(x, y + r * 1.2); c.lineTo(x - r, y); c.closePath(); }
      else if (shape === 'hex') { for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; i ? c.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)) : c.moveTo(x + r * Math.cos(a), y + r * Math.sin(a)); } c.closePath(); }
      c.fill(); c.stroke();
    }

    // 阵旗间流动光带：破阵时断裂迸溅
    drawFlowBands(engine) {
      if (!engine || this.fxLevel === 0) return;
      const c = this.ctx, col = this.colors;
      for (let team = 0; team < 2; team++) {
        const flags = engine.flags.filter(f => f.alive && f.team === team);
        if (flags.length < 2) continue;
        const broken = engine.integrity[team] < 40;
        for (let i = 0; i < flags.length; i++) {
          for (let j = i + 1; j < flags.length; j++) {
            const a = this.toScreen(flags[i].x, flags[i].y);
            const b = this.toScreen(flags[j].x, flags[j].y);
            const d = Math.hypot(b.x - a.x, b.y - a.y);
            if (d > this.w * 0.75) continue;
            c.strokeStyle = hexToRgba(col.line || '#fff', broken ? 0.12 : 0.18);
            c.lineWidth = 1;
            c.setLineDash(broken ? [3, 10] : [6, 8]);
            c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
            c.setLineDash([]);
            if (!broken) {
              const t = (engine.time * 0.22 + i * 0.3 + j * 0.17) % 1;
              const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
              c.fillStyle = hexToRgba(col.flag || '#d9a441', 0.85);
              c.beginPath(); c.arc(x, y, 2.2, 0, TAU); c.fill();
              c.fillStyle = hexToRgba(col.flag || '#d9a441', 0.25);
              c.beginPath(); c.arc(x, y, 5, 0, TAU); c.fill();
            }
          }
        }
      }
    }

    drawEnvironment(time, terrain) {
      if (this.fxLevel === 0) return;
      const c = this.ctx;
      if (this.envParticles.length === 0) {
        const count = this.fxLevel === 2 ? 28 : 14;
        for (let i = 0; i < count; i++) {
          this.envParticles.push({
            x: Math.random() * this.w, y: Math.random() * this.h,
            s: 0.6 + Math.random() * 1.4, p: Math.random() * TAU,
            v: 6 + Math.random() * 14
          });
        }
      }
      const kind = terrain === 'forest' ? 'leaf' : terrain === 'river' ? 'snow' : 'ember';
      const tint = kind === 'leaf' ? '#8aa860' : kind === 'snow' ? '#cfe4f0' : '#e08a3c';
      for (const e of this.envParticles) {
        e.y += (kind === 'ember' ? -1 : 1) * e.v * 0.016;
        e.x += Math.sin(time * 0.7 + e.p) * 0.35;
        if (e.y > this.h) { e.y = -4; e.x = Math.random() * this.w; }
        if (e.y < -4) { e.y = this.h + 4; e.x = Math.random() * this.w; }
        c.fillStyle = hexToRgba(tint, 0.28);
        if (kind === 'leaf') {
          c.save(); c.translate(e.x, e.y); c.rotate(time + e.p);
          c.fillRect(-e.s, -e.s * 0.4, e.s * 2, e.s * 0.8); c.restore();
        } else {
          c.beginPath(); c.arc(e.x, e.y, e.s * 0.7, 0, TAU); c.fill();
        }
      }
    }

    drawEffects(engine) {
      if (!engine) return;
      const c = this.ctx;
      const col = this.colors;
      for (const e of engine.effects) {
        const t = 1 - e.life / e.maxLife;
        const p = this.toScreen(e.x, e.y);
        if (e.type === 'hit') {
          const q = this.toScreen(e.tx, e.ty);
          c.strokeStyle = hexToRgba(col.attack || '#ffe8b0', 1 - t);
          c.lineWidth = 1.5;
          c.beginPath(); c.moveTo(q.x, q.y); c.lineTo(p.x, p.y); c.stroke();
          c.fillStyle = hexToRgba(col.attack || '#ffe8b0', 1 - t);
          c.beginPath(); c.arc(p.x, p.y, this.scale * 0.12, 0, TAU); c.fill();
        } else if (e.type === 'death') {
          c.fillStyle = hexToRgba(e.team === 0 ? col.p : col.e, (1 - t) * 0.5);
          c.beginPath(); c.arc(p.x, p.y, this.scale * (0.15 + t * 0.3), 0, TAU); c.fill();
        } else if (e.type === 'counter') {
          c.fillStyle = `rgba(255,240,180,${1 - t})`;
          c.font = 'bold 12px sans-serif'; c.textAlign = 'center';
          c.fillText(e.text, p.x, p.y - 12 - t * 18);
        } else if (e.type === 'heal') {
          c.strokeStyle = hexToRgba(col.heal || '#80d0a0', 1 - t);
          c.lineWidth = 2;
          c.beginPath(); c.arc(p.x, p.y, this.scale * (0.2 + t * 0.6), 0, TAU); c.stroke();
        } else if (e.type === 'spell') {
          // 旋转光阵（八卦）
          c.strokeStyle = hexToRgba(col.break || '#e05040', 1 - t);
          c.lineWidth = 2;
          c.beginPath(); c.arc(p.x, p.y, this.scale * t * 2, 0, TAU); c.stroke();
          c.save(); c.translate(p.x, p.y); c.rotate(t * TAU);
          c.strokeStyle = hexToRgba(col.flag || '#d9a441', (1 - t) * 0.8);
          for (let i = 0; i < 8; i++) {
            const a = i / 8 * TAU;
            c.beginPath(); c.moveTo(Math.cos(a) * this.scale * t * 1.6, Math.sin(a) * this.scale * t * 1.6);
            c.lineTo(Math.cos(a) * this.scale * t * 2.3, Math.sin(a) * this.scale * t * 2.3); c.stroke();
          }
          c.restore();
        } else if (e.type === 'flagfall') {
          c.strokeStyle = hexToRgba(e.team === 0 ? col.p : col.e, 1 - t);
          c.lineWidth = 3 * (1 - t);
          c.beginPath(); c.arc(p.x, p.y, this.scale * t * 5, 0, TAU); c.stroke();
          // 光带断裂迸溅 + 震屏
          if (t < 0.3) this.shake = Math.max(this.shake, 9);
          if (this.fxLevel === 2) {
            for (let i = 0; i < 10; i++) {
              const a = i / 10 * TAU + t * 2;
              const rr = this.scale * (0.5 + t * 3.5);
              c.fillStyle = hexToRgba(col.break || '#e05040', (1 - t) * 0.8);
              c.beginPath(); c.arc(p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr, 2, 0, TAU); c.fill();
            }
          }
        } else if (e.type === 'damage') {
          c.fillStyle = `rgba(255,230,180,${1 - t})`;
          c.font = 'bold 13px sans-serif'; c.textAlign = 'center';
          c.fillText('-' + e.value, p.x, p.y - 14 - t * 22);
        } else if (e.type === 'order') {
          c.fillStyle = '#fff'; c.font = 'bold 24px serif'; c.textAlign = 'center';
          c.globalAlpha = 1 - t; c.fillText(e.text, this.w / 2, this.h / 2 - t * 30); c.globalAlpha = 1;
        }
      }
    }

    drawDrum(engine) {
      const c = this.ctx;
      c.fillStyle = '#0009';
      c.fillRect(0, this.h / 2 - 32, this.w, 64);
      c.fillStyle = '#f0d890'; c.font = 'bold 28px serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('擂 鼓 三 通', this.w / 2, this.h / 2 - 8);
      c.font = '14px sans-serif'; c.fillStyle = '#c8b896';
      c.fillText(Math.max(0, Math.ceil(3 - engine.drumTime)) + '', this.w / 2, this.h / 2 + 18);
    }

    // 布阵沙盘氛围：阵营光域 / 中轴光带 / 四角符文 / 漂浮光尘
    drawDeployAtmosphere(tl, w, h, engine) {
      if (this.lowPerf) return;
      const c = this.ctx;
      const col = this.colors;
      const t = engine ? engine.time : 0;
      const flag = col.flag || '#f5c857';
      c.save();
      let g = c.createLinearGradient(tl.x, tl.y, tl.x, tl.y + h);
      g.addColorStop(0, hexToRgba(col.p, 0.02));
      g.addColorStop(0.5, hexToRgba(col.p, 0.14));
      g.addColorStop(1, hexToRgba(col.p, 0.02));
      c.fillStyle = g; c.fillRect(tl.x, tl.y, w / 2, h);
      g = c.createLinearGradient(tl.x, tl.y, tl.x, tl.y + h);
      g.addColorStop(0, hexToRgba(col.e, 0.02));
      g.addColorStop(0.5, hexToRgba(col.e, 0.14));
      g.addColorStop(1, hexToRgba(col.e, 0.02));
      c.fillStyle = g; c.fillRect(tl.x + w / 2, tl.y, w / 2, h);
      const mid = tl.x + w / 2;
      const pulse = 0.55 + 0.45 * Math.sin(t * 1.6);
      g = c.createLinearGradient(mid - 16, 0, mid + 16, 0);
      g.addColorStop(0, hexToRgba(flag, 0));
      g.addColorStop(0.5, hexToRgba(flag, 0.18 * pulse));
      g.addColorStop(1, hexToRgba(flag, 0));
      c.fillStyle = g; c.fillRect(mid - 16, tl.y, 32, h);
      const corners = [[tl.x, tl.y], [tl.x + w, tl.y], [tl.x, tl.y + h], [tl.x + w, tl.y + h]];
      corners.forEach((p, i) => {
        const r = Math.max(13, this.scale * 1.1);
        c.save(); c.translate(p[0], p[1]); c.rotate(t * 0.35 * (i % 2 ? -1 : 1));
        c.strokeStyle = hexToRgba(flag, 0.38); c.lineWidth = 1;
        c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 1.5); c.stroke();
        c.beginPath(); c.arc(0, 0, r * 0.6, Math.PI, Math.PI * 2.4); c.stroke();
        for (let k = 0; k < 4; k++) {
          const a = k * Math.PI / 2;
          c.fillStyle = hexToRgba(flag, 0.55);
          c.beginPath(); c.arc(Math.cos(a) * r, Math.sin(a) * r, 1.6, 0, TAU); c.fill();
        }
        c.restore();
      });
      for (let i = 0; i < 26; i++) {
        const seed = i * 97.13;
        const x = tl.x + (((seed * 0.73) % 100) / 100) * w;
        const phase = ((seed * 0.31) % 100) / 100;
        const y = tl.y + ((phase + t * (0.012 + (i % 3) * 0.004)) % 1) * h;
        const a = 0.16 + 0.24 * (0.5 + 0.5 * Math.sin(t * 1.3 + i));
        const color = i % 3 === 0 ? flag : (i % 2 ? col.p : col.e);
        c.fillStyle = hexToRgba(color, a);
        c.beginPath(); c.arc(x, y, i % 5 === 0 ? 1.8 : 1.1, 0, TAU); c.fill();
      }
      c.restore();
    }

    // 布阵模式：绘制可拖拽的小队簇与选中框
    drawDeploy(engine, selected, dragTarget) {
      if (!engine) return;
      const c = this.ctx;
      const col = this.colors;
      // 部署区提示
      const tl = this.toScreen(0, 0);
      c.fillStyle = hexToRgba(col.p, 0.04);
      c.fillRect(tl.x, tl.y, GRID_W / 2 * this.scale, GRID_H * this.scale);
      c.fillStyle = hexToRgba(col.e, 0.04);
      c.fillRect(tl.x + GRID_W / 2 * this.scale, tl.y, GRID_W / 2 * this.scale, GRID_H * this.scale);
      this.drawDeployAtmosphere(tl, GRID_W * this.scale, GRID_H * this.scale, engine);

      const army = engine.cfg.player;
      // 按阵法铺开每个士兵（与开战位置一致），让阵型一眼可见
      const myPos = D.resolvePositions(army, 0);
      let pi = 0;
      (army.squads || []).forEach((s, i) => {
        const type = D.UNIT_TYPES[s.type];
        const isSel = selected && selected.kind === 'squad' && selected.index === i;
        const pts = myPos.slice(pi, pi + s.count); pi += s.count;
        // 选中轮廓包围该小队实际占据的范围
        if (pts.length) {
          let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
          pts.forEach(p => { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); });
          const a = this.toScreen(minX - 0.35, minY - 0.35), b = this.toScreen(maxX + 0.35, maxY + 0.35);
          c.strokeStyle = isSel ? '#fff' : hexToRgba(col.p, 0.45);
          c.lineWidth = isSel ? 2 : 1;
          c.setLineDash(isSel ? [] : [3, 3]);
          c.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
          c.setLineDash([]);
          // 阵内连线：相邻士兵用细线连成阵型
          if (!this.lowPerf && pts.length > 1) {
            c.strokeStyle = hexToRgba(col.line || '#fff', isSel ? 0.5 : 0.22);
            c.lineWidth = 1;
            c.beginPath();
            pts.forEach((p, k) => { const sp = this.toScreen(p.x, p.y); k === 0 ? c.moveTo(sp.x, sp.y) : c.lineTo(sp.x, sp.y); });
            c.stroke();
          }
        }
        if (!this.lowPerf) {
          const ag = this.toScreen(s.x, s.y);
          const gr = c.createRadialGradient(ag.x, ag.y, 0, ag.x, ag.y, this.scale * 2.2);
          gr.addColorStop(0, hexToRgba(col[s.type] || col.p, isSel ? 0.24 : 0.11));
          gr.addColorStop(1, hexToRgba(col[s.type] || col.p, 0));
          c.fillStyle = gr; c.beginPath(); c.arc(ag.x, ag.y, this.scale * 2.2, 0, TAU); c.fill();
        }
        pts.forEach(p => {
          const sp = this.toScreen(p.x, p.y);
          this._drawShape(sp.x, sp.y, Math.max(3, this.scale * 0.26), type.shape, hexToRgba(col[s.type] || col.p, 0.92), col.p);
          c.fillStyle = hexToRgba('#ffffff', 0.5);
          c.beginPath(); c.arc(sp.x, sp.y, Math.max(1, this.scale * 0.08), 0, TAU); c.fill();
        });
        const anchor = this.toScreen(s.x, s.y);
        c.fillStyle = '#fff'; c.font = '11px sans-serif'; c.textAlign = 'center';
        c.fillText(type.name + ' ' + s.count, anchor.x, anchor.y - this.scale * 0.8);
      });
      (army.flags || []).forEach((f, i) => {
        const p = this.toScreen(f.x, f.y);
        const isSel = selected && selected.kind === 'flag' && selected.index === i;
        const rr = D.FLAGS[f.type].radius * this.scale;
        const g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, rr);
        g.addColorStop(0, hexToRgba(col.p, 0.14));
        g.addColorStop(1, hexToRgba(col.p, 0));
        c.fillStyle = g; c.beginPath(); c.arc(p.x, p.y, rr, 0, TAU); c.fill();
        c.strokeStyle = isSel ? '#fff' : hexToRgba(col.flag, 0.7);
        c.lineWidth = isSel ? 2 : 1;
        c.setLineDash([4, 4]); c.beginPath(); c.arc(p.x, p.y, rr, 0, TAU); c.stroke(); c.setLineDash([]);
        c.fillStyle = col.flag;
        c.font = `${Math.floor(this.scale * 0.6)}px serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(D.FLAGS[f.type].icon, p.x, p.y - this.scale * 0.8);
        c.fillStyle = '#fff'; c.font = '10px sans-serif'; c.fillText(D.FLAGS[f.type].name, p.x, p.y + this.scale * 0.5);
      });
      // 敌方虚影
      const enemy = engine.cfg.enemy;
      const enemyPos = D.resolvePositions(enemy, 1);
      let ei = 0;
      (enemy.squads || []).forEach(s => {
        const type = D.UNIT_TYPES[s.type];
        const pts = enemyPos.slice(ei, ei + s.count); ei += s.count;
        if (!this.lowPerf && pts.length > 1) {
          c.strokeStyle = hexToRgba(col.e, 0.28); c.lineWidth = 1;
          c.beginPath();
          pts.forEach((p, k) => { const sp = this.toScreen(p.x, p.y); k === 0 ? c.moveTo(sp.x, sp.y) : c.lineTo(sp.x, sp.y); });
          c.stroke();
        }
        pts.forEach(p => {
          const sp = this.toScreen(p.x, p.y);
          this._drawShape(sp.x, sp.y, Math.max(3, this.scale * 0.26), type.shape, hexToRgba(col.e, 0.5), col.e);
        });
        const anchor = this.toScreen(s.x, s.y);
        c.fillStyle = hexToRgba(col.e, 0.9); c.font = '10px sans-serif'; c.textAlign = 'center';
        c.fillText(type.name + ' ' + s.count, anchor.x, anchor.y - this.scale * 0.8);
      });
      (enemy.flags || []).forEach(f => {
        const p = this.toScreen(f.x, f.y);
        c.fillStyle = col.e; c.font = `${Math.floor(this.scale * 0.5)}px serif`; c.textAlign = 'center';
        c.fillText(D.FLAGS[f.type].icon, p.x, p.y);
      });
      // 弱点红圈
      this.drawWeakPoints(engine, true);
      // 拖拽目标
      if (dragTarget) {
        const p = this.toScreen(dragTarget.x, dragTarget.y);
        c.strokeStyle = '#fff8'; c.lineWidth = 2; c.setLineDash([5, 3]);
        c.beginPath(); c.arc(p.x, p.y, this.scale * 1.2, 0, TAU); c.stroke(); c.setLineDash([]);
      }
    }

    render(engine, opts) {
      opts = opts || {};
      const n = engine ? engine.units.length : 0;
      this.fxLevel = this.lowPerf ? 0 : (n > 250 ? 1 : 2);
      this.clear();
      this.drawBackground(engine ? engine.time : 0);
      if (!engine) return;
      this.drawFormationLines(engine);
      if (opts.deploy) {
        this.drawDeploy(engine, opts.selected, opts.dragTarget);
        this.drawEnvironment(engine.time, this.terrain);
      } else {
        this.drawWeakPoints(engine, opts.showWeak);
        this.drawFlowBands(engine);
        this.drawFlags(engine, false);
        this.drawUnits(engine, false);
        this.drawEffects(engine);
        this.drawEnvironment(engine.time, this.terrain);
        if (engine.phase === 'drum') this.drawDrum(engine);
      }
    }

    renderSnapshot(snap, colors) {
      const c = this.ctx;
      this.colors = colors || this.colors;
      this.clear();
      this.drawBackground(snap ? snap.t : 0);
      if (!snap) return;
      const col = this.colors;
      const r = Math.max(2, this.scale * 0.2);
      for (const u of snap.units) {
        const p = this.toScreen(u.x, u.y);
        const typeColor = col[u.type] || (u.team === 0 ? col.p : col.e);
        this._drawShape(p.x, p.y, r, D.UNIT_TYPES[u.type].shape, hexToRgba(typeColor, 0.9), u.team === 0 ? col.p : col.e);
      }
      for (const f of snap.flags) {
        const p = this.toScreen(f.x, f.y);
        c.fillStyle = col.flag; c.font = `${Math.floor(this.scale * 0.6)}px serif`; c.textAlign = 'center';
        c.fillText(D.FLAGS[f.type].icon, p.x, p.y);
      }
    }
  }

  global.Renderer = Renderer;
  global.hexToRgba = hexToRgba;
})(window);
