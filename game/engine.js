/* 千古阵决胜 - 战斗引擎 */
(function (global) {
  'use strict';
  const D = global.GameData;

  const GRID_W = 24, GRID_H = 14;
  const DRUM_TIME = 3;
  const SNAPSHOT_INTERVAL = 0.5;
  const MAX_SNAPSHOTS = 240;

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function dist(ax, ay, bx, by) { const dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); }
  function rand(a, b) { return a + Math.random() * (b - a); }

  class BattleEngine {
    constructor(config, hooks) {
      this.cfg = config;
      this.hooks = hooks || {};
      this.emit = this.hooks.onEvent || function () {};
      this.time = 0;
      this.phase = 'drum'; // drum | battle | ended | turn
      this.drumTime = 0;
      this.units = [];
      this.flags = [];
      this.effects = [];
      this.snapshots = [];
      this.nextSnapshot = 0;
      this.result = null;
      this.integrity = [100, 100];
      this.initialCounts = [0, 0];
      this.flagEvents = [];
      this.weakFound = [false, false];
      this.breakBonus = [0, 0]; // remaining seconds of 乘胜追击
      this.commands = [];
      this.aiTimer = 0;
      this.healTimer = 0;
      this.supplyTimer = 0;
      this.turnNumber = 1;
      this.turnPhase = 'player'; // player | ai | resolve
      this.turnPoints = 3;
      this.turnLog = [];
      this._spatial = new Map();
      this._unitId = 0;
      this._init();
    }

    _init() {
      const { player, enemy, terrain, card } = this.cfg;
      this.terrain = D.TERRAINS[terrain] || D.TERRAINS.plain;
      this.card = card || 'none';
      this._spawnArmy(player, 0);
      this._spawnArmy(enemy, 1);
      this.initialCounts = [this.units.filter(u => u.team === 0).length, this.units.filter(u => u.team === 1).length];
      // 规模伤害缩放：人数越多，单兵输出占比越低，避免大军瞬秒
      const total = this.initialCounts[0] + this.initialCounts[1];
      this.damageScale = clamp(Math.sqrt(120 / Math.max(20, total)), 0.15, 1);
      // 助教隐形托底：敌方伤害系数（<1 更弱），仅作用于敌方，不改兵力与属性表面值
      this.assist = clamp(this.cfg.assist === undefined ? 1 : this.cfg.assist, 0.5, 1);
      this.enemyBreak = !!this.cfg.enemyBreak;

      // 疑兵卡
      if (this.card === 'decoy') this._spawnPhantoms(0, 2);

      // 阵旗初始化
      this.flags = [];
      this._spawnFlags(player, 0);
      this._spawnFlags(enemy, 1);

      // 诱敌旗幻影
      for (const f of this.flags) {
        if (f.type === 'decoy') this._spawnPhantoms(f.team, 1);
      }

      // 记录布阵坐标用于完整度计算
      this.units.forEach(u => { u.homeX = u.x; u.homeY = u.y; });
      this._snapshot();
    }

    _spawnArmy(army, team) {
      if (!army) return;
      // 关键：开战即按阵法铺开，布阵拖放的小队中心作为锚点平移对应阵型片段。
      // 这样第一眼就能看到完整阵型，而不是所有粒子挤在一个点上。
      const positions = D.resolvePositions(army, team);
      let pi = 0;
      army.squads.forEach((squad, si) => {
        const type = D.UNIT_TYPES[squad.type];
        if (!type) return;
        const count = Math.max(0, Math.floor(squad.count));
        const isReserve = squad.isReserve || false;
        for (let i = 0; i < count; i++) {
          const pos = positions[pi++] || { x: squad.x, y: squad.y };
          let x = pos.x, y = pos.y;
          if (isReserve) x = team === 0 ? clamp(x - 2.5, 0.5, GRID_W - 0.5) : clamp(x + 2.5, 0.5, GRID_W - 0.5);
          const u = {
            id: ++this._unitId, team, type: squad.type, squadId: si,
            x, y, hp: type.hp, maxHp: type.hp, alive: true,
            atkCd: rand(0, 0.5), retarget: 0, target: null,
            chargeUsed: false, chargeFail: 0, confuse: 0, slow: 0,
            buffAtk: 1, buffDef: 1, buffSpeed: 1, buffRange: 1,
            phantom: false, phantomLife: 0, isReserve,
            state: 'march', lastAttacker: null, capture: null,
            formationIndex: pi - 1, formationTarget: { x, y }
          };
          this.units.push(u);
        }
      });
    }

    _spawnFlags(army, team) {
      if (!army || !army.flags) return;
      army.flags.forEach((f, i) => {
        const def = D.FLAGS[f.type];
        if (!def) return;
        this.flags.push({
          id: 'flag' + team + '_' + i, team, type: f.type,
          x: f.x, y: f.y, hp: def.hp, maxHp: def.hp, radius: def.radius,
          alive: true, captureTeam: -1, captureProgress: 0,
          lastHit: -99, alertSent: false, phantom: false
        });
      });
    }

    _spawnPhantoms(team, count) {
      for (let i = 0; i < count; i++) {
        for (let j = 0; j < 6; j++) {
          const u = {
            id: ++this._unitId, team, type: 'infantry', squadId: 900 + i,
            x: team === 0 ? rand(3, 8) : rand(16, 21), y: rand(2, 12),
            hp: 1, maxHp: 1, alive: true, atkCd: 0, retarget: 0, target: null,
            chargeUsed: true, chargeFail: 0, confuse: 0, slow: 0,
            buffAtk: 1, buffDef: 1, buffSpeed: 1, buffRange: 1,
            phantom: true, phantomLife: 12, isReserve: false,
            state: 'march', capture: null, formationIndex: -1,
            formationTarget: null, homeX: 0, homeY: 0
          };
          u.homeX = u.x; u.homeY = u.y;
          this.units.push(u);
        }
      }
    }

    // ==================== 主循环 ====================
    update(dt) {
      if (this.phase === 'ended') return;
      if (this.phase === 'drum') {
        this.drumTime += dt;
        if (this.drumTime >= DRUM_TIME) {
          this.phase = 'battle';
          this.emit({ type:'event', level:'important', text:'鼓声已歇，两军交战！' });
        }
        return;
      }
      if (this.phase === 'turn' && this.turnPhase !== 'resolve') return;

      this.time += dt;
      this._dt = dt;
      this.weakFound = this.weakFound || [false, false];
      this.flags.forEach(f => { f.frameDamage = 0; });

      this._rebuildSpatial();
      this._applyFormationBuffs(dt);
      this._applyFlagBuffs(dt);
      this._updateUnits(dt);
      this._updateFlags(dt);
      this._updateAI(dt);
      this._updateEffects(dt);
      this._calcIntegrity();
      this._checkVictory();

      if (this.time >= this.nextSnapshot) {
        this._snapshot();
        this.nextSnapshot = this.time + SNAPSHOT_INTERVAL;
      }
      if (this.phase === 'turn' && this.turnPhase === 'resolve') {
        // 回合战斗窗口结束
      }
    }

    _rebuildSpatial() {
      this._spatial.clear();
      const cell = 2;
      for (const u of this.units) {
        if (!u.alive) continue;
        const key = Math.floor(u.x / cell) + ',' + Math.floor(u.y / cell);
        let arr = this._spatial.get(key);
        if (!arr) { arr = []; this._spatial.set(key, arr); }
        arr.push(u);
      }
    }

    _nearby(x, y, radius, team) {
      const result = [];
      const cell = 2;
      const minX = Math.floor((x - radius) / cell), maxX = Math.floor((x + radius) / cell);
      const minY = Math.floor((y - radius) / cell), maxY = Math.floor((y + radius) / cell);
      for (let cx = minX; cx <= maxX; cx++) {
        for (let cy = minY; cy <= maxY; cy++) {
          const arr = this._spatial.get(cx + ',' + cy);
          if (!arr) continue;
          for (const u of arr) {
            if (team !== undefined && u.team !== team) continue;
            if (dist(x, y, u.x, u.y) <= radius) result.push(u);
          }
        }
      }
      return result;
    }

    _applyFormationBuffs(dt) {
      for (const u of this.units) {
        if (!u.alive) continue;
        u.buffAtk = 1; u.buffDef = 1; u.buffSpeed = 1; u.buffRange = 1;
        u.confuse = Math.max(0, u.confuse - dt);
        u.slow = Math.max(0, u.slow - dt);
        if (u.breakBonus > 0) u.breakBonus -= dt;
      }

      for (let team = 0; team < 2; team++) {
        const army = team === 0 ? this.cfg.player : this.cfg.enemy;
        const fid = army && army.formation;
        const f = D.FORMATIONS[fid];
        if (!f) continue;
        const units = this.units.filter(u => u.alive && u.team === team && !u.phantom);
        if (units.length === 0) continue;

        // 阵完整度影响：完整度低时阵法效果减弱
        const integrityFactor = 0.5 + 0.5 * (this.integrity[team] / 100);

        if (f.buff.defense) units.forEach(u => { u.buffDef *= 1 + f.buff.defense * integrityFactor; });
        if (f.buff.speed && f.buff.target === 'headTail') {
          const sorted = units.slice().sort((a, b) => a.y - b.y);
          const n = Math.max(1, Math.floor(sorted.length * 0.12));
          for (let i = 0; i < n; i++) { sorted[i].buffSpeed *= 1 + f.buff.speed * integrityFactor; sorted[sorted.length - 1 - i].buffSpeed *= 1 + f.buff.speed * integrityFactor; }
        }
        if (f.buff.speed && f.buff.target === 'wings') {
          units.forEach(u => {
            const ny = u.y / GRID_H;
            if (ny < 0.42 || ny > 0.58) u.buffSpeed *= 1 + f.buff.speed * integrityFactor;
          });
        }
        if (f.buff.speed && f.buff.target === 'center' && f.buff.speed < 0) {
          units.forEach(u => { u.buffSpeed *= 1 + f.buff.speed * integrityFactor; });
        }
        if (f.buff.defenseCenter) {
          units.forEach(u => {
            const d = dist(u.x, u.y, GRID_W / 2, GRID_H / 2);
            if (d < 5) u.buffDef *= 1 + f.buff.defenseCenter * integrityFactor;
          });
        }
        if (f.buff.range) {
          units.forEach(u => { if (u.type === 'archer') u.buffRange *= 1 + f.buff.range * integrityFactor; });
        }
        if (f.buff.enemySlow) {
          // 八卦：进入我方阵区的敌军减速/迷惑
          const cx = team === 0 ? 0.42 * GRID_W : 0.58 * GRID_W;
          const cy = GRID_H / 2;
          const enemyUnits = this.units.filter(u => u.alive && u.team !== team && !u.phantom);
          enemyUnits.forEach(u => {
            if (dist(u.x, u.y, cx, cy) < 5.5) {
              u.slow = Math.max(u.slow, 0.3);
              if (Math.random() < f.buff.confuse * 0.02) u.confuse = Math.max(u.confuse, 1.2);
            }
          });
        }
        if (f.buff.charge) {
          units.forEach(u => { if (u.type === 'cavalry') u.chargeBonus = f.buff.charge; });
        }
        if (f.buff.heal) {
          this.healTimer += dt;
          if (this.healTimer >= f.buff.interval) {
            this.healTimer = 0;
            const hurt = units.filter(u => u.hp < u.maxHp).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
            if (hurt[0]) this._heal(hurt[0], hurt[0].maxHp * f.buff.heal * 3);
          }
        }
      }

      // 乘胜追击
      for (const u of this.units) {
        if (!u.alive) continue;
        if (this.breakBonus[u.team] > 0) { u.buffSpeed *= 1.10; u.buffAtk *= 1.10; }
      }
    }

    _applyFlagBuffs(dt) {
      this.supplyTimer += dt;
      const supplyCycle = this.supplyTimer >= 3;
      if (supplyCycle) this.supplyTimer = 0;

      for (const flag of this.flags) {
        if (!flag.alive) continue;
        const def = D.FLAGS[flag.type];
        const allies = this.units.filter(u => u.alive && u.team === flag.team && !u.phantom && dist(u.x, u.y, flag.x, flag.y) <= flag.radius);
        if (flag.type === 'commander') allies.forEach(u => { u.buffAtk *= 1.08; u.buffDef *= 1.08; });
        if (flag.type === 'azure') allies.forEach(u => { if (u.y / GRID_H < 0.5) u.buffSpeed *= 1.12; });
        if (flag.type === 'white') allies.forEach(u => { if (u.y / GRID_H >= 0.5) u.buffAtk *= 1.12; });
        if (flag.type === 'vermilion') allies.forEach(u => { if (u.type === 'cavalry') u.chargeBonus = (u.chargeBonus || 0) + 0.15; });
        if (flag.type === 'black') allies.forEach(u => { if (u.y / GRID_H >= 0.65) u.buffDef *= 1.12; });
        if (flag.type === 'supply' && supplyCycle) allies.forEach(u => this._heal(u, 8));
      }
    }

    _updateUnits(dt) {
      for (const u of this.units) {
        if (!u.alive) continue;

        if (u.phantom) {
          u.phantomLife -= dt;
          if (u.phantomLife <= 0) { u.alive = false; continue; }
        }

        u.atkCd -= dt;
        if (u.confuse > 0) {
          // 迷惑：随机游走
          u.x = clamp(u.x + rand(-1, 1) * dt * 0.8, 0.5, GRID_W - 0.5);
          u.y = clamp(u.y + rand(-1, 1) * dt * 0.8, 0.5, GRID_H - 0.5);
          u.state = 'confuse';
          continue;
        }

        // 重新寻敌
        if (!u.target || !u.target.alive || this.time >= u.retarget || u.target.team === u.team) {
          u.target = this._findTarget(u);
          u.retarget = this.time + rand(0.25, 0.55);
        }

        let tx, ty, targetRange = 0;
        if (u.target) {
          tx = u.target.x; ty = u.target.y;
          targetRange = D.UNIT_TYPES[u.type].range * u.buffRange * this.terrain.range;
        } else {
          // 无目标时向敌方推进（保留阵法的纵向站位），避免无旗关卡原地不动
          tx = u.team === 0 ? GRID_W - 2 : 2;
          ty = u.formationTarget ? u.formationTarget.y : GRID_H / 2;
        }

        const d = dist(u.x, u.y, tx, ty);
        if (u.target && d <= targetRange) {
          u.state = 'attack';
          if (u.atkCd <= 0) this._attack(u, u.target);
        } else if (d > 0.05) {
          u.state = u.type === 'cavalry' && u.target && d < 5 ? 'charge' : 'march';
          let spd = D.UNIT_TYPES[u.type].speed * u.buffSpeed * this.terrain.speed;
          if (u.slow > 0) spd *= 0.8;
          if (u.isReserve && this.time < 8) spd *= 0.5;
          const step = Math.min(d, spd * 2.6 * dt);
          u.x += (tx - u.x) / d * step;
          u.y += (ty - u.y) / d * step;
          u.x = clamp(u.x, 0.3, GRID_W - 0.3);
          u.y = clamp(u.y, 0.3, GRID_H - 0.3);
        } else {
          u.state = 'idle';
        }

        // 弩兵/策士被近身后降低攻击
        if ((u.type === 'archer' || u.type === 'strategist') && u.target) {
          const near = this._nearby(u.x, u.y, 1.5, 1 - u.team).length;
          if (near > 0) u.buffAtk *= 0.65;
        }
      }
    }

    _findTarget(u) {
      const enemyTeam = 1 - u.team;
      const vision = u.type === 'archer' ? 7 : u.type === 'cavalry' ? 9 : 6;
      const enemies = this._nearby(u.x, u.y, vision, enemyTeam).filter(e => e.alive && !e.phantom);
      const flags = this.flags.filter(f => f.alive && f.team === enemyTeam);

      // 骑兵优先：旗 > 孤立弓兵/策士 > 步兵
      if (u.type === 'cavalry') {
        const flag = flags.slice().sort((a, b) => dist(u.x, u.y, a.x, a.y) - dist(u.x, u.y, b.x, b.y))[0];
        if (flag && dist(u.x, u.y, flag.x, flag.y) < 8 && Math.random() < 0.75) return flag;
        const soft = enemies.filter(e => e.type === 'archer' || e.type === 'strategist')
          .sort((a, b) => this._isolation(a) - this._isolation(b))[0];
        if (soft && Math.random() < 0.6) return soft;
      }
      // 枪兵优先骑兵
      if (u.type === 'spear') {
        const cav = enemies.filter(e => e.type === 'cavalry').sort((a, b) => dist(u.x, u.y, a.x, a.y) - dist(u.x, u.y, b.x, b.y))[0];
        if (cav) return cav;
      }
      // 步兵优先弓兵（接近后）
      if (u.type === 'infantry') {
        const arch = enemies.filter(e => e.type === 'archer' && dist(u.x, u.y, e.x, e.y) < 4).sort((a, b) => dist(u.x, u.y, a.x, a.y) - dist(u.x, u.y, b.x, b.y))[0];
        if (arch) return arch;
      }
      // 策士：找密集敌群
      if (u.type === 'strategist' && enemies.length > 0) {
        return enemies.slice().sort((a, b) => this._nearby(b.x, b.y, 2, enemyTeam).length - this._nearby(a.x, a.y, 2, enemyTeam).length)[0];
      }

      if (enemies.length === 0) {
        // 没有发现敌人，向敌方阵心/旗推进
        if (flags.length > 0) return flags.slice().sort((a, b) => dist(u.x, u.y, a.x, a.y) - dist(u.x, u.y, b.x, b.y))[0];
        return null;
      }
      // AI 集火弱点（关卡规则 enemyBreak 时更主动）
      const personality = u.team === 1 ? D.PERSONALITIES[this.cfg.personality] : null;
      const breakChance = this.enemyBreak && u.team === 1 ? 0.75 : (personality ? personality.aggro * 0.3 : 0);
      if (breakChance > 0 && Math.random() < breakChance) {
        const weak = this._weakPoint(enemyTeam);
        const nearWeak = enemies.filter(e => dist(e.x, e.y, weak.x, weak.y) < 3);
        if (nearWeak.length) return nearWeak[0];
      }
      return enemies.slice().sort((a, b) => dist(u.x, u.y, a.x, a.y) - dist(u.x, u.y, b.x, b.y))[0];
    }

    _isolation(u) {
      return this._nearby(u.x, u.y, 2.5, u.team).length;
    }

    _weakPoint(team) {
      const army = team === 0 ? this.cfg.player : this.cfg.enemy;
      const f = D.FORMATIONS[army && army.formation] || D.FORMATIONS.sancai;
      const positions = D.resolvePositions(army, team);
      const wx = f.weakX * GRID_W, wy = f.weakY * GRID_H;
      let best = Infinity, bx = wx, by = wy;
      positions.forEach(p => {
        const d = dist(p.x, p.y, wx, wy);
        if (d < best) { best = d; bx = p.x; by = p.y; }
      });
      return { x: bx, y: by };
    }

    _attack(attacker, target) {
      const type = D.UNIT_TYPES[attacker.type];
      const rate = attacker.type === 'archer' ? 1.3 : attacker.type === 'cavalry' ? 0.9 : 1.0;
      attacker.atkCd = rate / Math.max(0.5, attacker.buffSpeed);

      let dmg = type.atk * attacker.buffAtk * this.damageScale * (attacker.team === 1 ? this.assist : 1);
      // 克制
      const counter = D.COUNTERS[attacker.type] && D.COUNTERS[attacker.type][target.type];
      let counterLabel = '';
      if (counter) {
        dmg *= counter;
        counterLabel = this._counterLabel(attacker.type, target.type);
      }
      // 阵营兵法卡
      const card = attacker.team === 0 ? this.cfg.card : 'none';
      // 冲锋首击
      if (attacker.type === 'cavalry' && !attacker.chargeUsed) {
        let charge = (attacker.chargeBonus || 0) + 0.7;
        if (card === 'drum') charge += 0.1;
        dmg *= 1 + charge * 0.7;
        attacker.chargeUsed = true;
        attacker.chargeTimer = 2;
        counterLabel = '冲锋';
      }
      // 雁行齐射
      if (attacker.type === 'archer') {
        const army = attacker.team === 0 ? this.cfg.player : this.cfg.enemy;
        if (army && army.formation === 'yanxing') dmg *= 1.10;
      }
      // 锥形未破受额外伤害
      if (target.type === 'cavalry' && target.chargeFail > 0) dmg *= 1.15;

      if (target.hp !== undefined && target.radius !== undefined) {
        // 攻击阵旗：限制每秒总伤害，避免大军瞬间摧毁
        if (attacker.type === 'cavalry') dmg *= 1.25;
        const cap = (target.type === 'commander' ? 180 : 120) * (this._dt || 0.05);
        const used = target.frameDamage || 0;
        dmg = clamp(dmg, 0, Math.max(0, cap - used));
        target.frameDamage = used + dmg;
        target.hp -= dmg;
        target.lastHit = this.time;
        if (!target.alertSent && target.hp < target.maxHp * 0.4) {
          target.alertSent = true;
          this.emit({ type:'event', level:'important', text: (target.team === 0 ? '我方' : '敌方') + D.FLAGS[target.type].name + '告急！' });
        }
        if (target.hp <= 0) this._destroyFlag(target, attacker.team);
      } else {
        // 攻击士兵
        dmg /= Math.max(0.5, target.buffDef || 1);
        if (target.type === 'spear' && attacker.type === 'cavalry') {
          const reflect = dmg * D.SPEAR_REFLECT * (card === 'palisade' ? 1.2 : 1);
          attacker.hp -= reflect;
          counterLabel = '枪克骑·反冲';
          if (attacker.hp <= 0) this._kill(attacker, target);
          if (attacker.type === 'cavalry') attacker.chargeFail = 3;
        }
        target.hp -= dmg;
        target.lastAttacker = attacker.team;
        const dmgs = this.effects.filter(e => e.type === 'damage');
        if (dmgs.length < 8 && Math.random() < 0.22) {
          this.effects.push({ type:'damage', x:target.x, y:target.y, value:Math.round(dmg), life:0.65, maxLife:0.65 });
        }
        if (target.hp <= 0) this._kill(target, attacker.team);
      }

      // 特效
      this.effects.push({ type:'hit', x:target.x, y:target.y, tx:attacker.x, ty:attacker.y, team:attacker.team, life:0.25, maxLife:0.25 });
      if (counterLabel) {
        // 克制飘字限流：同屏最多 5 条，避免大军混战时刷屏遮挡战场
        const counters = this.effects.filter(e => e.type === 'counter');
        if (counters.length < 5 && (counterLabel === '冲锋' || Math.random() < 0.32)) {
          this.effects.push({ type:'counter', x:target.x, y:target.y, text:counterLabel, life:0.9, maxLife:0.9 });
          this.emit({ type:'counter', text:counterLabel, x:target.x, y:target.y });
        }
      }
      // 弱点发现
      const army = target.team === 0 ? this.cfg.player : this.cfg.enemy;
      if (attacker.team !== target.team) {
        const weak = this._weakPoint(target.team === undefined ? 0 : target.team);
        if (dist(target.x, target.y, weak.x, weak.y) < 3 && !this.weakFound[attacker.team]) {
          this.weakFound[attacker.team] = true;
          const advice = (D.FORMATIONS[army && army.formation] || {}).advice || '';
          this.emit({
            type:'event', level:'important',
            text: attacker.team === 0
              ? '你打中了敌军七寸！' + advice
              : '小心！敌军盯上了我方七寸——' + advice
          });
        }
      }
    }

    _counterLabel(a, d) {
      const map = {
        'cavalry>infantry':'骑克步', 'spear>cavalry':'枪克骑',
        'infantry>archer':'步克弓', 'archer>spear':'弓克枪'
      };
      return map[a + '>' + d] || '';
    }

    _kill(unit, killerTeam) {
      if (!unit.alive) return;
      unit.alive = false;
      this.effects.push({ type:'death', x:unit.x, y:unit.y, team:unit.team, unitType:unit.type, life:0.6, maxLife:0.6 });
      if (unit.type === 'cavalry') unit.chargeFail = 0;
    }

    _heal(unit, amount) {
      if (!unit || !unit.alive) return;
      unit.hp = Math.min(unit.maxHp, unit.hp + amount);
      this.effects.push({ type:'heal', x:unit.x, y:unit.y, life:0.5, maxLife:0.5 });
    }

    _destroyFlag(flag, destroyerTeam) {
      if (!flag.alive) return;
      flag.alive = false;
      flag.hp = 0;
      this.flagEvents.push({ time:this.time, team:flag.team, type:flag.type, action:'destroy' });
      this.effects.push({ type:'flagfall', x:flag.x, y:flag.y, team:flag.team, life:1.2, maxLife:1.2 });
      this.breakBonus[destroyerTeam] = 5;
      const name = D.FLAGS[flag.type].name;
      this.emit({ type:'event', level:'critical', text:(flag.team === 0 ? '我方' : '敌方') + name + '倒下！' + (flag.type === 'commander' ? '全军混乱！' : '阵法动摇！') });
      if (flag.type === 'commander') {
        this.units.filter(u => u.alive && u.team === flag.team).forEach(u => { u.confuse = Math.max(u.confuse, 2); u.buffDef *= 0.85; u.buffAtk *= 0.85; });
      }
      if (flag.type === 'change') {
        // 变化旗倒，八卦/换阵失效
        const army = flag.team === 0 ? this.cfg.player : this.cfg.enemy;
        if (army) army.changeFlagDown = true;
      }
    }

    _updateFlags(dt) {
      for (const flag of this.flags) {
        if (!flag.alive) continue;
        const attackers = this.units.filter(u => u.alive && u.team !== flag.team && !u.phantom && dist(u.x, u.y, flag.x, flag.y) < 1.1);
        const defenders = this.units.filter(u => u.alive && u.team === flag.team && !u.phantom && dist(u.x, u.y, flag.x, flag.y) < 1.6);
        if (attackers.length > 0 && defenders.length === 0) {
          const atkTeam = attackers[0].team;
          if (flag.captureTeam !== atkTeam) { flag.captureTeam = atkTeam; flag.captureProgress = 0; }
          flag.captureProgress += dt;
          if (flag.captureProgress >= 3) {
            flag.team = atkTeam;
            flag.captureProgress = 0; flag.captureTeam = -1;
            flag.hp = Math.max(80, flag.hp);
            this.flagEvents.push({ time:this.time, team:atkTeam, type:flag.type, action:'capture' });
            this.breakBonus[atkTeam] = 5;
            this.emit({ type:'event', level:'critical', text:D.FLAGS[flag.type].name + '已被' + (atkTeam === 0 ? '我方' : '敌方') + '夺取！' });
          }
        } else {
          flag.captureProgress = Math.max(0, flag.captureProgress - dt * 1.5);
          if (flag.captureProgress === 0) flag.captureTeam = -1;
        }
      }
    }

    _updateAI(dt) {
      const diff = D.DIFFICULTIES[this.cfg.difficulty] || D.DIFFICULTIES.captain;
      this.aiTimer -= dt;
      if (this.aiTimer > 0) return;
      this.aiTimer = diff.evalInterval;

      // AI 评估：根据局势调整目标优先级
      const enemyUnits = this.units.filter(u => u.alive && u.team === 1 && !u.phantom);
      const playerFlags = this.flags.filter(f => f.alive && f.team === 0);
      const enemyFlags = this.flags.filter(f => f.alive && f.team === 1);
      const mainFlag = enemyFlags.find(f => f.type === 'commander');
      const playerMain = playerFlags.find(f => f.type === 'commander');

      // 主旗危急回援
      if (mainFlag && mainFlag.hp < mainFlag.maxHp * 0.5) {
        enemyUnits.slice(0, Math.ceil(enemyUnits.length * 0.35)).forEach(u => { u.target = mainFlag; u.retarget = this.time + 3; });
        this.emit({ type:'event', level:'important', text:'敌军主旗告急，敌骑回援！' });
      }

      // 斩旗窗口
      if (playerMain && diff.reserveSkill > 0.5) {
        const raiders = enemyUnits.filter(u => u.type === 'cavalry');
        if (raiders.length > 0 && this.initialCounts[0] > 20) {
          raiders.slice(0, Math.max(1, Math.floor(raiders.length * diff.reserveSkill))).forEach(u => { u.target = playerMain; u.retarget = this.time + 4; });
        }
      }

      // 完整度低收缩
      if (this.integrity[1] < 30 && diff.reserveSkill > 0.4) {
        const center = { x: mainFlag ? mainFlag.x : 20, y: mainFlag ? mainFlag.y : 7, alive:true, team:1, hp:100 };
        enemyUnits.filter(u => u.type === 'infantry' || u.type === 'spear').slice(0, Math.ceil(enemyUnits.length * 0.5)).forEach(u => { u.target = center; u.retarget = this.time + 4; });
      }

      // 预备队投放
      if (this.integrity[1] > 50 && this.time > 10) {
        const reserves = enemyUnits.filter(u => u.isReserve);
        if (reserves.length > 0 && Math.random() < diff.reserveSkill * 0.5) {
          reserves.forEach(u => { u.isReserve = false; u.retarget = 0; });
          this.emit({ type:'event', level:'important', text:'敌军预备队投入战场！' });
        }
      }
    }

    _updateEffects(dt) {
      for (const e of this.effects) e.life -= dt;
      this.effects = this.effects.filter(e => e.life > 0);
    }

    _calcIntegrity() {
      for (let team = 0; team < 2; team++) {
        const teamUnits = this.units.filter(u => u.team === team);
        const alive = teamUnits.filter(u => u.alive && !u.phantom);
        const aliveRatio = this.initialCounts[team] > 0 ? alive.length / this.initialCounts[team] : 0;
        const teamFlags = this.flags.filter(f => f.team === team);
        const flagRatio = teamFlags.length > 0 ? teamFlags.filter(f => f.alive).length / teamFlags.length : 1;
        let cohesion = 1;
        if (alive.length > 0) {
          const avgHomeDist = alive.reduce((s, u) => s + dist(u.x, u.y, u.homeX, u.homeY), 0) / alive.length;
          cohesion = clamp(1 - avgHomeDist / 12, 0.2, 1);
        }
        let value = aliveRatio * 60 + flagRatio * 20 + cohesion * 20;
        // 关键节点：阵旗全在 + 兵力 > 50%
        if (flagRatio === 1 && aliveRatio > 0.5) value += 0;
        this.integrity[team] = clamp(value, 0, 100);
      }
    }

    _checkVictory() {
      const alive0 = this.units.some(u => u.alive && u.team === 0 && !u.phantom);
      const alive1 = this.units.some(u => u.alive && u.team === 1 && !u.phantom);
      const main0 = this.flags.find(f => f.team === 0 && f.type === 'commander');
      const main1 = this.flags.find(f => f.team === 1 && f.type === 'commander');

      let winner = null, reason = '';
      if (!alive1 && alive0) { winner = 0; reason = '敌军全军溃散'; }
      else if (!alive0 && alive1) { winner = 1; reason = '我军全军溃散'; }
      else if (!alive0 && !alive1) { winner = this.integrity[0] >= this.integrity[1] ? 0 : 1; reason = '两军皆溃，按残存完整度判定'; }
      else if (main1 && !main1.alive && main0 && !main0.alive) {
        winner = this.integrity[0] >= this.integrity[1] ? 0 : 1;
        reason = '双方主将旗俱倒，按阵完整度判定';
      }
      else if (main1 && !main1.alive && this.integrity[1] < 35) { winner = 0; reason = '斩敌主将旗，敌阵崩溃'; }
      else if (main0 && !main0.alive && this.integrity[0] < 35) { winner = 1; reason = '主将旗倒，我军崩溃'; }
      else if (this.integrity[1] <= 0) { winner = 0; reason = '敌阵完整度归零'; }
      else if (this.integrity[0] <= 0) { winner = 1; reason = '我阵完整度归零'; }
      else if (this.time >= 180) {
        // 3分钟强制结算
        winner = this.integrity[0] === this.integrity[1]
          ? (this.units.filter(u => u.alive && u.team === 0).length >= this.units.filter(u => u.alive && u.team === 1).length ? 0 : 1)
          : (this.integrity[0] > this.integrity[1] ? 0 : 1);
        reason = '战斗超时，按完整度与兵力判定';
      }
      if (winner !== null) {
        this.phase = 'ended';
        this.result = {
          winner, reason, time:this.time,
          alive:[this.units.filter(u => u.alive && u.team === 0 && !u.phantom).length, this.units.filter(u => u.alive && u.team === 1 && !u.phantom).length],
          initial:this.initialCounts.slice(),
          integrity:this.integrity.slice(),
          flagEvents:this.flagEvents.slice(),
          snapshots:this.snapshots.slice(),
          weakFound:this.weakFound.slice(),
          flagLostPlayer:this.flagEvents.some(e => e.team === 0 && e.type === 'commander')
        };
        this.emit({ type:'result', result:this.result });
      }
    }

    _snapshot() {
      const snap = {
        t:this.time,
        units:this.units.filter(u => u.alive).map(u => ({ x:u.x, y:u.y, team:u.team, type:u.type, hp:u.hp / u.maxHp, phantom:u.phantom })),
        flags:this.flags.filter(f => f.alive).map(f => ({ x:f.x, y:f.y, team:f.team, type:f.type, hp:f.hp / f.maxHp })),
        integrity:this.integrity.slice()
      };
      this.snapshots.push(snap);
      if (this.snapshots.length > MAX_SNAPSHOTS) this.snapshots.shift();
    }

    // ==================== 将令 ====================
    useOrder(order, squadId) {
      const squadUnits = squadId !== null
        ? this.units.filter(u => u.alive && u.team === 0 && u.squadId === squadId)
        : this.units.filter(u => u.alive && u.team === 0);
      if (order === 'rush') {
        squadUnits.forEach(u => { u.buffSpeed *= 1.4; u.slow = 0; });
        this.effects.push({ type:'order', x:GRID_W/2, y:GRID_H/2, text:'急袭！', life:1, maxLife:1 });
      } else if (order === 'hold') {
        squadUnits.forEach(u => { u.buffDef *= 1.35; });
        this.effects.push({ type:'order', x:GRID_W/2, y:GRID_H/2, text:'固守！', life:1, maxLife:1 });
      } else if (order === 'switch') {
        const army = this.cfg.player;
        const keys = D.FORMATION_KEYS;
        const idx = keys.indexOf(army.formation);
        const next = keys[(idx + 1) % keys.length];
        if (army.changeFlagDown) return false;
        army.formation = next;
        const units = this.units.filter(u => u.alive && u.team === 0 && !u.isReserve);
        const pts = D.FORMATIONS[next].layout(units.length, 0);
        units.forEach((u, i) => { if (pts[i]) u.formationTarget = { x:pts[i].x * GRID_W, y:pts[i].y * GRID_H }; });
        this.emit({ type:'event', level:'critical', text:'我军换阵——' + D.FORMATIONS[next].name + '！' });
      }
      return true;
    }

    // ==================== 回合模式 ====================
    beginTurnMode() {
      this.phase = 'turn';
      this.turnPhase = 'player';
      this.turnPoints = 3;
      this.turnNumber = 1;
      this.emit({ type:'turn', number:1, points:3 });
    }

    command(cmd) {
      if (this.phase !== 'turn' || this.turnPhase !== 'player') return false;
      const cost = cmd.type === 'move' || cmd.type === 'attack' || cmd.type === 'shoot' || cmd.type === 'reserve' ? 1
        : cmd.type === 'spell' || cmd.type === 'moveFlag' || cmd.type === 'switch' ? 2 : 0;
      if (this.turnPoints < cost) return false;
      this.turnPoints -= cost;

      const squadUnits = this.units.filter(u => u.alive && u.team === 0 && u.squadId === cmd.squadId);
      if (cmd.type === 'move') {
        squadUnits.forEach(u => { u.formationTarget = { x:cmd.x, y:cmd.y }; u.retarget = this.time + 3; });
      } else if (cmd.type === 'attack' || cmd.type === 'shoot') {
        const target = this._nearestEnemyTo(cmd.x, cmd.y, 1);
        squadUnits.forEach(u => { if (target) { u.target = target; u.retarget = this.time + 3; } });
      } else if (cmd.type === 'spell') {
        const target = this._nearestEnemyTo(cmd.x, cmd.y, 1);
        if (target) {
          target.confuse = Math.max(target.confuse, 3);
          this.effects.push({ type:'spell', x:target.x, y:target.y, life:1, maxLife:1 });
        }
      } else if (cmd.type === 'reserve') {
        squadUnits.forEach(u => { u.isReserve = false; u.retarget = 0; });
      } else if (cmd.type === 'switch') {
        this.useOrder('switch', null);
      } else if (cmd.type === 'hold') {
        squadUnits.forEach(u => { u.buffDef *= 1.3; });
      }
      this.emit({ type:'turn', number:this.turnNumber, points:this.turnPoints });
      return true;
    }

    _nearestEnemyTo(x, y, team) {
      return this.units.filter(u => u.alive && u.team === team && !u.phantom)
        .sort((a, b) => dist(a.x, a.y, x, y) - dist(b.x, b.y, x, y))[0];
    }

    endTurn() {
      if (this.phase !== 'turn' || this.turnPhase !== 'player') return;
      this.turnPhase = 'resolve';
      this._resolveWindow = 3; // 模拟3秒战斗
      this.emit({ type:'event', level:'normal', text:'第 ' + this.turnNumber + ' 回合交战！' });
    }

    tickTurn(dt) {
      if (this.phase !== 'turn') return;
      if (this.turnPhase === 'resolve') {
        this.update(dt);
        this._resolveWindow -= dt;
        if (this._resolveWindow <= 0 && this.phase === 'turn') {
          this.turnNumber++;
          if (this.turnNumber > 10) {
            // 10回合强制结算
            this.phase = 'ended';
            const w = this.integrity[0] >= this.integrity[1] ? 0 : 1;
            this.result = {
              winner:w, reason:'十回合已尽，按完整度判定', time:this.time,
              alive:[this.units.filter(u => u.alive && u.team === 0 && !u.phantom).length, this.units.filter(u => u.alive && u.team === 1 && !u.phantom).length],
              initial:this.initialCounts.slice(), integrity:this.integrity.slice(),
              flagEvents:this.flagEvents.slice(), snapshots:this.snapshots.slice(), weakFound:this.weakFound.slice()
            };
            this.emit({ type:'result', result:this.result });
            return;
          }
          this.turnPhase = 'player';
          this.turnPoints = 3;
          this.emit({ type:'turn', number:this.turnNumber, points:3 });
        }
      }
    }
  }

  global.BattleEngine = BattleEngine;
  global.BattleConfig = { GRID_W, GRID_H, DRUM_TIME };
})(window);
