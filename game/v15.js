/* 千古阵决胜 · v1.5 策略深度模块
   计策牌（火攻/伏兵/疑兵） + 士气军心 + 兵种进阶
   以原型补丁方式接入，不改动既有战斗主干；反间/断粮等后期机制仅留接口。 */
(function (global) {
  'use strict';
  const D = global.GameData;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

  // ==================== 数据 ====================
  const STRATEGIES = {
    fire:   { id:'fire',   name:'火攻', icon:'🔥', unlockAt:11, desc:'点燃敌阵持续灼烧；林地火势加倍，藤甲畏火' },
    ambush: { id:'ambush', name:'伏兵', icon:'🌾', unlockAt:12, desc:'隐匿主力小队，接近敌军时现身，首击 1.8 倍' },
    bluff:  { id:'bluff',  name:'疑兵', icon:'🎭', unlockAt:13, desc:'伪造两组幻影，诱惑敌军改变攻击目标' }
  };
  const STRATEGY_KEYS = Object.keys(STRATEGIES);
  const FUTURE_STRATEGIES = {
    sabotage: { id:'sabotage', name:'反间', status:'v2.0 接口预留' },
    starve:   { id:'starve',   name:'断粮', status:'v2.0 接口预留' }
  };

  const UPGRADES = {
    infantry: {
      heavy:  { name:'重甲', hp:1.45, atk:1.05, speed:0.82, counters:{ cavalry:1.15 }, desc:'抗骑强，移动迟缓' },
      rattan: { name:'藤甲', hp:1.12, atk:1.0,  speed:1.08, counters:{ archer:0.6 }, resist:{ fire:0.55 }, desc:'避箭轻捷，畏火' }
    },
    cavalry: {
      light:    { name:'轻骑', hp:0.85, atk:1.05, speed:1.28, counters:{ archer:1.45 }, desc:'疾行扰弓' },
      elephant: { name:'象兵', hp:1.65, atk:1.25, speed:0.7,  counters:{ infantry:1.4 }, resist:{ cavalry:0.8 }, desc:'巨象踏步，破步但迟缓' }
    },
    archer: {
      crossbow: { name:'弩兵', hp:0.95, atk:1.18, speed:0.9, range:1.35, counters:{ cavalry:1.3 }, desc:'强弩远射克骑' },
      fire:     { name:'火弓', hp:0.95, atk:1.05, range:1.1, burn:0.1, desc:'火箭点燃，持续灼烧' }
    }
  };
  const UPGRADE_KEYS = Object.keys(UPGRADES);

  function mod(type, tier) { return (tier && UPGRADES[type] && UPGRADES[type][tier]) || null; }
  function counterMul(aType, aTier, dType, dTier) {
    let v = 1;
    const a = mod(aType, aTier);
    const d = mod(dType, dTier);
    if (a && a.counters && a.counters[dType]) v *= a.counters[dType];
    if (d && d.resist && d.resist[aType]) v *= d.resist[aType];
    return v;
  }

  // ==================== 引擎补丁 ====================
  function patchEngine() {
    const BE = global.BattleEngine;
    if (!BE || BE.__v15) return;
    const p = BE.prototype;
    BE.__v15 = true;

    p._initV15 = function () {
      this.morale = [100, 100];
      this.killStreak = [0, 0];
      this.usedStrategies = {};
      this.rout = [false, false];
      this.bluffTeam = -1;
      this.moraleOn = !!this.cfg.morale;
    };
    p.moraleFactor = function (team) {
      if (!this.morale || !this.moraleOn) return 1;
      return clamp(1 + (this.morale[team] - 100) / 400, 0.7, 1.25);
    };
    p.emitV15 = function (level, text) {
      this.emit({ type:'event', level:level || 'important', text:text });
    };

    const origUpdate = p.update;
    p.update = function (dt) {
      if (!this.morale) this._initV15();
      origUpdate.call(this, dt);
      if (this.phase === 'battle' || this.phase === 'turn') this._updateV15(dt);
    };

    const origSpawn = p._spawnArmy;
    p._spawnArmy = function (army, team) {
      const before = this.units.length;
      origSpawn.call(this, army, team);
      const tiers = (army && army.tiers) || {};
      for (let i = before; i < this.units.length; i++) {
        const u = this.units[i];
        const tier = tiers[u.type];
        const m = mod(u.type, tier);
        if (!m) continue;
        u.tier = tier;
        if (m.hp) { u.maxHp *= m.hp; u.hp = u.maxHp; }
        if (m.atk) u.buffAtk *= m.atk;
        if (m.speed) u.buffSpeed *= m.speed;
        if (m.range) u.buffRange *= m.range;
        if (m.burn) u.fireArrow = m.burn;
        if (m.resist && m.resist.fire) u.fireResist = m.resist.fire;
      }
    };

    const origAttack = p._attack;
    p._attack = function (a, t) {
      const save = a.buffAtk;
      const cm = counterMul(a.type, a.tier, t.type, t.tier);
      let ambush = 1;
      if (a.hidden && !a.revealed) {
        ambush = 1.8;
        a.revealed = true;
        a.hidden = false;
        this.emitV15('important', '伏兵杀出！首击加倍。');
        this.effects.push({ type:'counter', x:a.x, y:a.y, text:'伏兵！', life:0.9, maxLife:0.9 });
      }
      a.buffAtk = save * cm * this.moraleFactor(a.team) * ambush;
      origAttack.call(this, a, t);
      a.buffAtk = save;
      if (a.fireArrow && t && t.alive && t.radius === undefined) {
        const resist = t.fireResist || 1;
        if (Math.random() < 0.38) {
          t.burn = Math.max(t.burn || 0, 2.5);
          t.burnDps = Math.max(t.burnDps || 0, 3 * a.fireArrow * this.damageScale * resist);
        }
      }
    };

    const origFind = p._findTarget;
    p._findTarget = function (u) {
      let t = origFind.call(this, u);
      if (t && t.hidden && t.team !== u.team) {
        const alt = this._nearby(u.x, u.y, 8, 1 - u.team).filter(e => e.alive && !e.phantom && !e.hidden);
        if (alt.length) t = alt[0];
      }
      if (u.team === 1 && this.bluffTeam === 0 && Math.random() < 0.28) {
        const ph = this.units.filter(e => e.alive && e.phantom && e.team === 0);
        if (ph.length) t = ph[0];
      }
      return t;
    };

    const origKill = p._kill;
    p._kill = function (unit, killerTeam) {
      if (!unit || !unit.alive) return;
      if (typeof killerTeam === 'object' && killerTeam) killerTeam = killerTeam.team;
      origKill.call(this, unit, killerTeam);
      if (!this.morale || !this.moraleOn || unit.phantom) return;
      this.morale[unit.team] = clamp(this.morale[unit.team] - 1.8, 0, 140);
      if (typeof killerTeam === 'number' && killerTeam !== unit.team) {
        this.morale[killerTeam] = clamp(this.morale[killerTeam] + 1.8, 0, 140);
        this.killStreak[killerTeam] = (this.killStreak[killerTeam] || 0) + 1;
        this.killStreak[1 - killerTeam] = 0;
        if (this.killStreak[killerTeam] === 3) {
          this.morale[killerTeam] = clamp(this.morale[killerTeam] + 8, 0, 140);
          this.emitV15('important', '连斩三敌，士气如虹！');
        }
      }
    };

    const origFlag = p._destroyFlag;
    p._destroyFlag = function (flag, destroyerTeam) {
      if (!flag || !flag.alive) return;
      origFlag.call(this, flag, destroyerTeam);
      if (!this.morale || !this.moraleOn) return;
      this.morale[destroyerTeam] = clamp(this.morale[destroyerTeam] + 15, 0, 140);
      this.morale[flag.team] = clamp(this.morale[flag.team] - 16, 0, 140);
    };

    p._updateV15 = function (dt) {
      for (const u of this.units) {
        if (!u.alive || u.phantom) continue;
        if (u.burn > 0) {
          u.hp -= (u.burnDps || 3) * dt;
          u.burn -= dt;
          if (Math.random() < 0.08) {
            this.effects.push({ type:'fire', x:u.x, y:u.y, life:0.5, maxLife:0.5 });
          }
          if (u.hp <= 0) { this._kill(u, 1 - u.team); continue; }
        }
        if (u.hidden && !u.revealed) {
          const enemies = this._nearby(u.x, u.y, 2.6, 1 - u.team).filter(e => e.alive && !e.phantom);
          if (enemies.length) {
            u.revealed = true; u.hidden = false;
            this.effects.push({ type:'counter', x:u.x, y:u.y, text:'伏兵现！', life:0.9, maxLife:0.9 });
          }
        }
        const foes = this._nearby(u.x, u.y, 2, 1 - u.team).filter(e => e.alive && !e.phantom).length;
        if (this.moraleOn && foes >= 3) this.morale[u.team] = clamp(this.morale[u.team] - 0.15 * dt, 0, 140);
      }
      if (this.moraleOn) {
        for (let team = 0; team < 2; team++) {
          if (this.morale[team] > 100) this.morale[team] = Math.max(100, this.morale[team] - 0.7 * dt);
          if (this.morale[team] <= 0 && !this.rout[team]) {
            this.rout[team] = true;
            this.emitV15('critical', (team === 0 ? '我军' : '敌军') + '军心崩溃，全军溃逃！');
          }
        }
      }
    };

    p.useStrategy = function (id) {
      if (this.phase !== 'battle' && this.phase !== 'turn') return false;
      const list = this.cfg.strategies || [];
      if (list.indexOf(id) < 0 || this.usedStrategies[id]) return false;
      const def = STRATEGIES[id];
      if (!def) return false;
      if (id === 'fire') {
        const center = this._weakPoint(1);
        const boost = this.cfg.terrain === 'forest' ? 1.8 : 1;
        const targets = this.units.filter(u => u.alive && u.team === 1 && !u.phantom && dist(u.x, u.y, center.x, center.y) < 4.6);
        targets.forEach(u => {
          const resist = u.fireResist || 1;
          u.burn = Math.max(u.burn || 0, 6);
          u.burnDps = Math.max(u.burnDps || 0, 4.5 * boost * this.damageScale * resist);
        });
        this.effects.push({ type:'fire', x:center.x, y:center.y, life:1.2, maxLife:1.2 });
        this.emitV15('critical', this.cfg.terrain === 'forest' ? '火攻！林地连营尽燃！' : '火攻！敌阵燃起烈焰！');
      } else if (id === 'ambush') {
        const counts = {};
        this.units.filter(u => u.alive && u.team === 0 && !u.phantom).forEach(u => { counts[u.squadId] = (counts[u.squadId] || 0) + 1; });
        const best = Object.keys(counts).sort((a, b) => counts[b] - counts[a]).slice(0, 2).map(Number);
        this.units.filter(u => u.alive && u.team === 0 && !u.phantom && best.indexOf(u.squadId) >= 0).forEach(u => { u.hidden = true; u.revealed = false; });
        this.emitV15('important', '伏兵已隐于草莽，待敌近身杀出。');
      } else if (id === 'bluff') {
        this._spawnPhantoms(0, 2);
        this.bluffTeam = 0;
        this.emitV15('important', '疑兵四起！敌军目标已被扰乱。');
      }
      this.usedStrategies[id] = true;
      return true;
    };

    const origCheck = p._checkVictory;
    p._checkVictory = function () {
      if (this.moraleOn && this.rout && (this.rout[0] || this.rout[1])) {
        if (this.phase === 'ended') return;
        const w = this.rout[0] ? 1 : 0;
        this._calcIntegrity();
        this.phase = 'ended';
        this.result = {
          winner:w, reason:'军心崩溃，全军溃逃', time:this.time,
          alive:[
            this.units.filter(u => u.alive && u.team === 0 && !u.phantom && !this.rout[0]).length,
            this.units.filter(u => u.alive && u.team === 1 && !u.phantom && !this.rout[1]).length
          ],
          initial:this.initialCounts.slice(), integrity:this.integrity.slice(),
          flagEvents:this.flagEvents.slice(), snapshots:this.snapshots.slice(),
          weakFound:this.weakFound.slice(), flagLostPlayer:this.flagEvents.some(e => e.team === 0 && e.type === 'commander'),
          morale:this.morale.slice(), strategies:Object.keys(this.usedStrategies).slice()
        };
        this.emit({ type:'result', result:this.result });
        return;
      }
      origCheck.call(this);
      if (this.result && this.morale && this.moraleOn) {
        this.result.morale = this.morale.slice();
        this.result.strategies = Object.keys(this.usedStrategies).slice();
      }
    };
  }

  // ==================== 渲染补丁 ====================
  function patchRenderer() {
    const R = global.Renderer;
    if (!R || R.prototype.__v15) return;
    const orig = R.prototype.drawEffects;
    R.prototype.__v15 = true;
    R.prototype.drawEffects = function (engine) {
      orig.call(this, engine);
      if (!engine || this.lowPerf) return;
      const c = this.ctx;
      const rgba = global.hexToRgba || function (hex, a) { return hex; };
      for (const e of engine.effects) {
        if (e.type !== 'fire') continue;
        const p = this.toScreen(e.x, e.y);
        const t = 1 - e.life / e.maxLife;
        for (let i = 0; i < 9; i++) {
          const a = i / 9 * Math.PI * 2 + t * 3;
          const r = this.scale * (0.2 + t * 1.4);
          c.fillStyle = rgba(i % 2 ? '#ff8a30' : '#ffd060', (1 - t) * 0.8);
          c.beginPath();
          c.arc(p.x + Math.cos(a) * r, p.y - r * 0.8 + Math.sin(a) * r * 0.5, 1.6 + (1 - t) * 1.5, 0, Math.PI * 2);
          c.fill();
        }
      }
    };
  }

  // ==================== UI ====================
  const CSS = `
  .v15-panel{margin:6px 0;padding:8px;background:rgba(16,22,46,.85);border:1px solid rgba(245,200,87,.35);border-radius:8px}
  .v15-title{font-size:12px;color:#f5c857;letter-spacing:2px;margin-bottom:6px}
  .v15-title small{color:#9aa8cc;font-size:10px;letter-spacing:0}
  .v15-slots,.v15-cards,.v15-upgrades{display:flex;gap:5px;flex-wrap:wrap;margin-top:5px}
  .v15-chip{min-width:52px;padding:5px 8px;border:1px solid rgba(120,160,230,.35);border-radius:5px;background:rgba(26,36,72,.9);color:#e8eeff;font-size:11px}
  .v15-chip.active{border-color:#f5c857;color:#f5c857;box-shadow:0 0 10px rgba(245,200,87,.3)}
  .v15-chip.used{opacity:.35}
  .v15-slot{min-width:60px;padding:5px 8px;border:1px dashed rgba(245,200,87,.45);border-radius:5px;color:#9aa8cc;font-size:11px;text-align:center}
  .v15-slot.filled{border-style:solid;color:#f5c857;background:rgba(245,200,87,.08)}
  .v15-morale{display:flex;align-items:center;gap:6px;font-size:11px;color:#9aa8cc;padding:4px 6px}
  .v15-morale .bar{flex:1;height:6px;background:rgba(4,8,20,.85);border:1px solid rgba(120,160,230,.25);border-radius:3px;overflow:hidden}
  .v15-morale .bar i{display:block;height:100%;background:linear-gradient(90deg,#ffb25c,#f5c857,#5ff0e0);box-shadow:0 0 10px rgba(245,200,87,.5);transition:width .2s}
  `;

  function injectUI() {
    if (document.getElementById('v15-style')) return;
    const st = document.createElement('style');
    st.id = 'v15-style'; st.textContent = CSS;
    document.head.appendChild(st);

    const deploy = document.getElementById('screen-deploy');
    const dc = deploy && deploy.querySelector('.deploy-controls');
    if (dc && !document.getElementById('v15-strategy-panel')) {
      const box = document.createElement('div');
      box.id = 'v15-strategy-panel'; box.className = 'v15-panel';
      box.innerHTML = '<div class="v15-title">计策牌 <small>每关最多带 3 张</small></div><div id="v15-slots" class="v15-slots"></div><div id="v15-cards" class="v15-cards"></div>';
      dc.insertBefore(box, dc.querySelector('.action-row'));
    }

    const setup = document.getElementById('screen-setup');
    const sa = setup && setup.querySelector('.scroll-area');
    if (sa && !document.getElementById('v15-upgrade-panel')) {
      const box = document.createElement('div');
      box.id = 'v15-upgrade-panel'; box.className = 'v15-panel';
      box.innerHTML = '<div class="v15-title">兵种进阶 <small>进阶改变属性与克制</small></div><div id="v15-upgrades" class="v15-upgrades"></div>';
      sa.appendChild(box);
    }

    const battle = document.getElementById('screen-battle');
    const bc = battle && battle.querySelector('.battle-controls');
    if (bc && !document.getElementById('v15-battle-panel')) {
      const box = document.createElement('div');
      box.id = 'v15-battle-panel'; box.className = 'v15-panel';
      box.innerHTML = '<div class="v15-morale" id="v15-morale-row"><span>士气</span><div class="bar"><i id="v15-morale-fill" style="width:100%"></i></div><b id="v15-morale-num">100</b></div><div id="v15-battle-cards" class="v15-cards"></div>';
      bc.insertBefore(box, bc.firstChild);
    }
  }

  function allowedStrategies(cleared) {
    const a = [];
    STRATEGY_KEYS.forEach(k => { if (cleared + 1 >= STRATEGIES[k].unlockAt) a.push(k); });
    return a;
  }

  let lastSlots = '', lastCards = '', lastUp = '', lastBattle = '', lastMorale = '';
  let activeEngine = null;
  function syncUI() {
    const bridge = global.GameAppBridge;
    const st = bridge && bridge.getState && bridge.getState();
    if (!st) return;
    const cleared = (st.progress && st.progress.cleared) || 0;
    const allowed = allowedStrategies(cleared);
    if (!st.config) st.config = {};
    if (!st.config.strategies) st.config.strategies = [];

    const panel = document.getElementById('v15-strategy-panel');
    if (panel) {
      panel.style.display = allowed.length ? 'block' : 'none';
      const sel = st.config.strategies;
      const slots = sel.slice(0, 3).map((id, i) =>
        `<button class="v15-slot filled" data-slot="${i}">${STRATEGIES[id] ? STRATEGIES[id].icon + STRATEGIES[id].name : id}</button>`).join('') ||
        '<span class="v15-slot">空 · 点击卡牌装入</span>';
      const html = slots + (sel.length < 3 ? '<span class="v15-slot">＋</span>' : '');
      if (html !== lastSlots) {
        document.getElementById('v15-slots').innerHTML = html;
        document.querySelectorAll('#v15-slots [data-slot]').forEach(b => {
          b.onclick = () => { st.config.strategies.splice(Number(b.dataset.slot), 1); lastSlots = ''; };
        });
        lastSlots = html;
      }
      const cardsHtml = allowed.map(id =>
        `<button class="v15-chip ${sel.indexOf(id) >= 0 ? 'active' : ''}" data-strategy="${id}">${STRATEGIES[id].icon} ${STRATEGIES[id].name}</button>`).join('');
      if (cardsHtml !== lastCards) {
        document.getElementById('v15-cards').innerHTML = cardsHtml;
        document.querySelectorAll('#v15-cards [data-strategy]').forEach(b => {
          b.onclick = () => {
            const id = b.dataset.strategy;
            const i = st.config.strategies.indexOf(id);
            if (i >= 0) st.config.strategies.splice(i, 1);
            else if (st.config.strategies.length < 3) st.config.strategies.push(id);
            lastSlots = ''; lastCards = '';
          };
        });
        lastCards = cardsHtml;
      }
    }

    const up = document.getElementById('v15-upgrade-panel');
    if (up) {
      up.style.display = cleared >= 14 ? 'block' : 'none';
      if (cleared >= 14) {
        if (!st.config.player) st.config.player = {};
        if (!st.config.player.tiers) st.config.player.tiers = {};
        const tiers = st.config.player.tiers;
        const html = UPGRADE_KEYS.map(type => {
          const opts = Object.keys(UPGRADES[type]).map(t =>
            `<button class="v15-chip ${tiers[type] === t ? 'active' : ''}" data-up="${type}:${t}" title="${UPGRADES[type][t].desc}">${UPGRADES[type][t].name}</button>`).join('');
          return `<span class="v15-slot">${D.UNIT_TYPES[type].name}</span>${opts}`;
        }).join('');
        if (html !== lastUp) {
          document.getElementById('v15-upgrades').innerHTML = html;
          document.querySelectorAll('#v15-upgrades [data-up]').forEach(b => {
            b.onclick = () => {
              const [type, tier] = b.dataset.up.split(':');
              tiers[type] = tiers[type] === tier ? undefined : tier;
              if (!tiers[type]) delete tiers[type];
              lastUp = '';
            };
          });
          lastUp = html;
        }
      }
    }

    const bp = document.getElementById('v15-battle-panel');
    const eng = st.engine;
    activeEngine = eng;
    if (bp) {
      const show = !!eng && allowed.length > 0;
      bp.style.display = show ? 'block' : 'none';
      if (show) {
        const m = eng.morale ? Math.round(eng.morale[0]) : 100;
        const mh = String(m);
        if (mh !== lastMorale) {
          document.getElementById('v15-morale-fill').style.width = clamp(m, 0, 140) / 140 * 100 + '%';
          document.getElementById('v15-morale-num').textContent = m;
          document.getElementById('v15-morale-row').style.display = cleared >= 13 ? 'flex' : 'none';
          lastMorale = mh;
        }
        const list = (eng.cfg.strategies || []).filter(id => allowed.indexOf(id) >= 0);
        const html = list.map(id => {
          const used = eng.usedStrategies && eng.usedStrategies[id];
          return `<button class="v15-chip ${used ? 'used' : ''}" data-use="${id}">${STRATEGIES[id].icon} ${STRATEGIES[id].name}${used ? ' ✓' : ''}</button>`;
        }).join('');
        if (html !== lastBattle) {
          document.getElementById('v15-battle-cards').innerHTML = html;
          document.querySelectorAll('#v15-battle-cards [data-use]').forEach(b => {
            b.onclick = () => { if (activeEngine) activeEngine.useStrategy(b.dataset.use); lastBattle = ''; };
          });
          lastBattle = html;
        }
      }
    }
  }

  function loop() { try { syncUI(); } catch (e) {} requestAnimationFrame(loop); }

  // ==================== 元系统接口（v2.0+ 只留框架） ====================
  function extendMeta() {
    const meta = global.GameMeta || {};
    meta.V15 = { STRATEGIES, STRATEGY_KEYS, FUTURE_STRATEGIES, UPGRADES, counterMul };
    meta.FutureAPI = Object.assign(meta.FutureAPI || {}, {
      generalSkills:  { status:'v2.0', note:'主将技：韩信背水一战 / 诸葛亮八阵图定身', unlock:'v2.0' },
      skillTree:      { status:'v2.0', note:'兵法绝学树：攻 / 防 / 谋 / 速 四线', unlock:'v2.0' },
      workshop:       { status:'v2.0', note:'阵法工坊与分享码', unlock:'v2.0' },
      campaign:       { status:'v2.5', note:'演义战役：黄巾 / 赤壁 / 三分天下', unlock:'v2.5' },
      rogue:          { status:'v2.5', note:'肉鸽征途：三选一 Buff 串联', unlock:'v2.5' },
      bonds:          { status:'v2.5', note:'名将羁绊组合加成', unlock:'v2.5' },
      siege:          { status:'v3.0', note:'异步攻城掠地', unlock:'v3.0' },
      tournament:     { status:'v3.0', note:'每周阵法挑战赛', unlock:'v3.0' },
      reincarnation:  { status:'v3.0', note:'传承 / 轮回模式', unlock:'v3.0' },
      spectate:       { status:'v3.0', note:'观战 + AI 弹幕解说', unlock:'v3.0' },
      hiddenTrials:   { status:'v2.5', note:'军师评级隐藏挑战', unlock:'v2.5' }
    });
    global.GameMeta = meta;
  }

  patchEngine();
  patchRenderer();
  extendMeta();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { injectUI(); loop(); });
  else { injectUI(); loop(); }

  global.GameV15 = { STRATEGIES, UPGRADES, FUTURE_STRATEGIES, counterMul };
})(window);
