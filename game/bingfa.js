/* 千古阵决胜 · 兵法内核层
   把《孙子兵法》的取胜逻辑做成可玩机制：五事 / 正奇 / 虚实 / 六败 / 兵法台词
   近项实装；全胜、五火、五间、六地、八阵图、鸳鸯阵等只留接口。 */
(function (global) {
  'use strict';
  const D = global.GameData;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

  const WEATHER = [
    { name:'晴', fire:1.0, note:'天时清明，弓弩得力' },
    { name:'风', fire:1.3, note:'风助火势，火攻威力大增' },
    { name:'雨', fire:0.6, note:'雨湿草木，火攻受阻' }
  ];

  const DECEPTIONS = {
    weak:  { id:'weak',  name:'示弱', icon:'🪶', quote:'能而示之不能', desc:'敌军轻敌冒进，阵形露出破绽' },
    feint: { id:'feint', name:'佯攻', icon:'🎯', quote:'近而示之远', desc:'假目标调动敌军，使其疲于奔命' },
    lure:  { id:'lure',  name:'诱敌', icon:'🪤', quote:'利而诱之', desc:'以小股部队引敌离开阵地' },
    chaos: { id:'chaos', name:'乱取', icon:'🌀', quote:'乱而取之', desc:'敌军混乱时，我方伤害提升' }
  };
  const DECEPTION_KEYS = Object.keys(DECEPTIONS);

  const SIX_DEFEATS = {
    zou:  { name:'走', title:'兵败而走', quote:'走而北者，无信也。', advice:'士气崩溃才是真败。先稳住阵脚，别让部队被围。' },
    chi:  { name:'弛', title:'阵形松弛', quote:'弛而北者，无约束也。', advice:'完整度掉得太快。把兵力收拢，护住阵旗再打。' },
    xian: { name:'陷', title:'以弱击强', quote:'陷而北者，无谋也。', advice:'兵力劣势还正面硬啃。先用计策削弱，再找虚处下手。' },
    beng: { name:'崩', title:'主旗崩溃', quote:'崩而北者，无本也。', advice:'主旗就是军心。把它放到阵后核心，留预备队回援。' },
    luan: { name:'乱', title:'军纪大乱', quote:'乱而北者，无节制也。', advice:'被幻影与弱点牵着走。换阵、固守，先恢复队形。' },
    bei:  { name:'北', title:'全军败北', quote:'北者，走之极也。', advice:'正面拼不过就换打法：奇兵侧击、疑兵调敌。' }
  };

  const QUOTES = {
    start:   '兵者，诡道也。',
    defend:  '先为不可胜，以待敌之可胜。',
    qi:      '以正合，以奇胜！',
    weak:    '避实而击虚。',
    rout:    '投之亡地然后存！',
    flag:    '上兵伐谋，其次伐兵。',
    mass:    '我专为一，敌分为十。',
    win:     '知彼知己，百战不殆。'
  };

  function quote(engine, key, level) {
    if (!engine || engine.__quoteDone && engine.__quoteDone[key]) return;
    engine.__quoteDone = engine.__quoteDone || {};
    engine.__quoteDone[key] = true;
    engine.emit({ type:'event', level:level || 'important', text:'【兵法】' + QUOTES[key] });
  }

  // ==================== 五事 ====================
  function factorScores(cfg, level) {
    const p = cfg.player || {}, e = cfg.enemy || {};
    const diff = D.DIFFICULTIES[cfg.difficulty] || D.DIFFICULTIES.captain;
    const pers = D.PERSONALITIES[cfg.personality] || D.PERSONALITIES.steady;
    const weather = WEATHER[((level && level.id) || cfg.levelId || 0) % 3];
    const count = a => Object.values(a.counts || {}).reduce((s, v) => s + v, 0);
    // flags 可能是类型名数组或阵旗实例数组，统一取类型名
    const ftypes = a => (a.flags || []).map(f => (typeof f === 'string' ? f : (f && f.type))).filter(Boolean);
    const dao = a => 52 + ftypes(a).length * 8 + (ftypes(a).indexOf('commander') >= 0 ? 10 : 0);
    const tian = a => clamp(58 + (cfg.terrain === 'forest' ? (a.counts && a.counts.archer || 0) : 0) * 0.3 + (weather.fire > 1 ? 6 : 0) - (weather.fire < 1 ? 5 : 0), 20, 95);
    const di = a => {
      const c = a.counts || {};
      let v = 58;
      if (cfg.terrain === 'river') v -= Math.round((c.cavalry || 0) * 0.6);
      if (cfg.terrain === 'forest') v += Math.round((c.archer || 0) * 0.4);
      if (cfg.terrain === 'mountain') v += Math.round((c.spear || 0) * 0.4);
      return clamp(v, 20, 95);
    };
    const jiang = () => clamp(Math.round(62 + diff.vision * 12 + pers.aggro * 6 - diff.mistake * 40), 20, 95);
    const fa = a => {
      const f = D.FORMATIONS[a.formation] || D.FORMATIONS.sancai;
      const def = (f.buff && (f.buff.defense || f.buff.defenseCenter)) || 0;
      return clamp(Math.round(56 + def * 90 + ftypes(a).length * 6), 20, 95);
    };
    const P = { '道':dao(p), '天':tian(p), '地':di(p), '将':58, '法':fa(p) };
    const E = { '道':dao(e), '天':tian(e), '地':di(e), '将':jiang(), '法':fa(e) };
    let delta = 0;
    Object.keys(P).forEach(k => { delta += P[k] - E[k]; });
    const predict = clamp(Math.round(50 + delta / 5), 25, 85);
    let worst = '法', worstGap = 99;
    Object.keys(P).forEach(k => { const g = P[k] - E[k]; if (g < worstGap) { worstGap = g; worst = k; } });
    const ADVICE = {
      '道':'军心不如敌。护住主旗，先求不可胜。',
      '天':'天时不占优。改用正兵稳守，别贪火攻。',
      '地':'地形不利。换阵避实，绕到侧翼再打。',
      '将':'敌将更谋。用示弱或佯攻扰乱它的判断。',
      '法':'阵形不如敌。先变阵稳住，再等破绽。'
    };
    return { P, E, predict, advice:ADVICE[worst], weather };
  }

  // ==================== 引擎补丁 ====================
  function patchEngine() {
    const BE = global.BattleEngine;
    if (!BE || BE.__bingfa) return;
    BE.__bingfa = true;
    const p = BE.prototype;

    const origSpawn = p._spawnArmy;
    p._spawnArmy = function (army, team) {
      const before = this.units.length;
      origSpawn.call(this, army, team);
      const qiSquads = (army && army.qiSquads) || (army && army.squads || [])
        .map((sq, i) => sq.qi ? i : -1).filter(i => i >= 0);
      for (let i = before; i < this.units.length; i++) {
        const u = this.units[i];
        if (team === 0 && qiSquads.indexOf(u.squadId) >= 0) {
          u.qi = true;
          u.hidden = true;
          u.qiRevealed = false;
          u.y = clamp(u.y + (u.squadId % 2 ? 1.6 : -1.6), 0.5, 13.5);
          u.formationTarget = { x:u.x, y:u.y };
        }
      }
    };

    const origUpdate = p.update;
    p.update = function (dt) {
      origUpdate.call(this, dt);
      if (this.phase === 'battle' || this.phase === 'turn') this._updateBingfa(dt);
    };

    p._initBingfa = function () {
      this.deception = this.cfg.deception || '';
      this.qiHits = 0;
      this.luredCount = 0;
      this.__quoteDone = {};
    };

    p._updateBingfa = function (dt) {
      if (!this.__quoteDone) this._initBingfa();
      quote(this, 'start');
      // 奇兵：敌军靠近或玩家主动释放时现身
      if (!this.qiReleased) {
        const near = this.units.some(u => u.qi && u.alive && !u.qiRevealed &&
          this._nearby(u.x, u.y, 3.6, 1).some(e => e.alive && !e.phantom));
        if (near) this.releaseQi();
      }
      // 致人而不致于人：被诱离阵地的敌军掉士气、完整度下降
      if (this.deception === 'lure' || this.deception === 'feint') {
        for (const e of this.units) {
          if (!e.alive || e.team !== 1 || e.phantom || e.lured) continue;
          if (dist(e.x, e.y, e.homeX, e.homeY) > 4.5) {
            e.lured = true;
            this.luredCount++;
            if (this.moraleOn && this.morale) this.morale[1] = clamp(this.morale[1] - 2, 0, 140);
            if (this.luredCount === 3) {
              this.emit({ type:'event', level:'important', text:'【兵法】致人而不致于人——敌军阵形已被调动！' });
            }
          }
        }
      }
      // 先为不可胜：稳守一段时间后给出可胜窗口
      if (this.time > 5 && this.integrity[0] > 65 && !this.__quoteDone.defend) {
        quote(this, 'defend');
        this.emit({ type:'event', level:'important', text:'可胜之机：敌军侧翼露出破绽，奇兵可出！' });
      }
    };

    p.releaseQi = function () {
      if (this.qiReleased) return false;
      const qi = this.units.filter(u => u.qi && u.alive && !u.qiRevealed);
      if (!qi.length) return false;
      qi.forEach(u => { u.qiRevealed = true; u.hidden = false; u.retarget = 0; });
      this.qiReleased = true;
      quote(this, 'qi');
      return true;
    };

    const origAttack = p._attack;
    p._attack = function (a, t) {
      const save = a.buffAtk;
      let bonus = 1;
      let label = '';
      // 以众击寡：局部兵力集中
      const allies = this._nearby(a.x, a.y, 3, a.team).filter(u => u.alive && !u.phantom).length;
      const foes = this._nearby(a.x, a.y, 3, 1 - a.team).filter(u => u.alive && !u.phantom).length;
      if (foes > 0 && allies >= foes * 2) {
        bonus *= 1.35; label = '以众击寡';
        if (!this.__quoteDone.mass) quote(this, 'mass');
      }
      if (a.qi && !a.qiRevealed) {
        bonus *= 2; label = '奇袭';
        a.qiRevealed = true; a.hidden = false;
        this.qiHits = (this.qiHits || 0) + 1;
        quote(this, 'qi');
      }
      if (this.deception === 'chaos' && t.confuse > 0) { bonus *= 1.25; label = label || '乱而取之'; }
      if (this.deception === 'weak' && a.team === 0 && this.time > 8) { bonus *= 1.12; }
      a.buffAtk = save * bonus;
      origAttack.call(this, a, t);
      a.buffAtk = save;
      if (label) {
        const arr = this.effects.filter(e => e.type === 'counter');
        if (arr.length < 5 && Math.random() < 0.3) {
          this.effects.push({ type:'counter', x:t.x, y:t.y, text:label, life:0.9, maxLife:0.9 });
        }
      }
    };

    const origFind = p._findTarget;
    p._findTarget = function (u) {
      let t = origFind.call(this, u);
      if (u.team === 1 && u.alive) {
        // 攻其所不守：优先打孤立单位与阵旗，而非正面主力
        const enemies = this._nearby(u.x, u.y, 8, 0).filter(e => e.alive && !e.phantom && !e.hidden);
        const soft = enemies.slice().sort((a, b) => this._isolation(a) - this._isolation(b))[0];
        if (soft && this._isolation(soft) <= 1 && Math.random() < 0.55) t = soft;
        if (this.deception === 'lure' && t && !t.qi && Math.random() < 0.25) {
          const bait = enemies.filter(e => e.qi || e.squadId === 0)[0];
          if (bait) t = bait;
        }
      }
      return t;
    };

    const origFlag = p._destroyFlag;
    p._destroyFlag = function (flag, killer) {
      if (!flag || !flag.alive) return;
      origFlag.call(this, flag, killer);
      if (killer === 0) quote(this, 'flag');
    };

    const origCheck = p._checkVictory;
    p._checkVictory = function () {
      origCheck.call(this);
      if (!this.result) return;
      if (this.result.winner === 0) {
        const ratio = this.result.initial[0] ? this.result.alive[0] / this.result.initial[0] : 0;
        if (ratio < 0.7) quote(this, 'weak');
        else quote(this, 'win');
      }
      this.result.bingfa = {
        deception:this.deception || '', qiHits:this.qiHits || 0, lured:this.luredCount || 0,
        weather:WEATHER[((this.cfg.levelId || 0)) % 3].name
      };
    };
  }

  // ==================== UI ====================
  const CSS = `
  .bf-panel{margin:6px 0;padding:8px;background:rgba(16,22,46,.88);border:1px solid rgba(95,240,224,.35);border-radius:8px}
  .bf-title{font-size:12px;color:#5ff0e0;letter-spacing:2px;margin-bottom:6px}
  .bf-title small{color:#9aa8cc;font-size:10px;letter-spacing:0}
  .bf-factors{display:grid;grid-template-columns:repeat(5,1fr);gap:4px}
  .bf-factor{font-size:10px;color:#9aa8cc;text-align:center}
  .bf-factor .track{height:5px;margin:3px 0;background:rgba(4,8,20,.9);border-radius:3px;overflow:hidden;display:flex;flex-direction:column;gap:1px}
  .bf-factor .track i{display:block;height:2px;background:#54b8ff;box-shadow:0 0 6px rgba(84,184,255,.6)}
  .bf-factor .track i.e{background:#ff6b7a;box-shadow:0 0 6px rgba(255,107,122,.6)}
  .bf-predict{font-size:11px;color:#f5c857;margin-top:6px;line-height:1.5}
  .bf-chips,.bf-squads{display:flex;gap:5px;flex-wrap:wrap;margin-top:6px}
  .bf-chip{padding:5px 8px;border:1px solid rgba(120,160,230,.35);border-radius:5px;background:rgba(26,36,72,.9);color:#e8eeff;font-size:11px}
  .bf-chip.active{border-color:#5ff0e0;color:#5ff0e0;box-shadow:0 0 10px rgba(95,240,224,.3)}
  .bf-badge{display:inline-block;margin:6px auto;padding:6px 14px;border:1px solid #f5c857;border-radius:6px;color:#f5c857;font-size:12px;box-shadow:0 0 18px rgba(245,200,87,.35)}
  `;

  function injectUI() {
    if (document.getElementById('bf-style')) return;
    const st = document.createElement('style'); st.id = 'bf-style'; st.textContent = CSS; document.head.appendChild(st);
    const dc = document.querySelector('#screen-deploy .deploy-controls');
    if (dc && !document.getElementById('bf-panel')) {
      const b = document.createElement('div'); b.id = 'bf-panel'; b.className = 'bf-panel';
      b.innerHTML = '<div class="bf-title">五事七计 <small>知彼知己，胜乃不殆</small></div>' +
        '<div class="bf-factors" id="bf-factors"></div><div class="bf-predict" id="bf-predict"></div>' +
        '<div class="bf-title" style="margin-top:8px">诡道 <small>选一条谋略带入本局</small></div><div class="bf-chips" id="bf-chips"></div>' +
        '<div class="bf-title" style="margin-top:8px">奇兵 <small>点选小队从侧翼杀入</small></div><div class="bf-squads" id="bf-squads"></div>';
      dc.insertBefore(b, dc.querySelector('.action-row'));
    }
    const bc = document.querySelector('#screen-battle .battle-controls');
    if (bc && !document.getElementById('bf-battle')) {
      const b = document.createElement('div'); b.className = 'bf-panel'; b.id = 'bf-battle';
      b.innerHTML = '<button class="bf-chip" id="bf-qi" style="width:100%">⚔ 奇兵突出 · 以正合，以奇胜</button>';
      bc.insertBefore(b, bc.firstChild);
    }
  }

  let lastFactors = '', lastChips = '', lastSquads = '', lastResult = null;
  let activeEngine = null;

  function syncUI() {
    const bridge = global.GameAppBridge;
    const s = bridge && bridge.getState && bridge.getState();
    if (!s) return;
    const cleared = (s.progress && s.progress.cleared) || 0;
    const cfg = s.config;
    const panel = document.getElementById('bf-panel');
    if (panel && cfg) {
      panel.style.display = cleared >= 10 ? 'block' : 'none';
      if (cleared >= 10) {
        const f = factorScores(cfg, s.currentLevel);
        const html = Object.keys(f.P).map(k =>
          `<div class="bf-factor">${k}<div class="track"><i style="width:${f.P[k]}%"></i><i class="e" style="width:${f.E[k]}%"></i></div>${f.P[k]} / ${f.E[k]}</div>`).join('');
        if (html !== lastFactors) { document.getElementById('bf-factors').innerHTML = html; lastFactors = html; }
        const pre = `军师预判：胜率约 ${f.predict}% · ${f.advice}<br>天时：${f.weather.name} —— ${f.weather.note}`;
        const pe = document.getElementById('bf-predict');
        if (pre !== pe.innerHTML) pe.innerHTML = pre;
        if (!cfg.deception) cfg.deception = '';
        const chips = DECEPTION_KEYS.filter(k => cleared + 1 >= 12).map(k =>
          `<button class="bf-chip ${cfg.deception === k ? 'active' : ''}" data-dec="${k}" title="${DECEPTIONS[k].desc}">${DECEPTIONS[k].icon} ${DECEPTIONS[k].name}</button>`).join('');
        if (chips !== lastChips) {
          document.getElementById('bf-chips').innerHTML = chips;
          document.querySelectorAll('#bf-chips [data-dec]').forEach(b => {
            b.onclick = () => { cfg.deception = cfg.deception === b.dataset.dec ? '' : b.dataset.dec; lastChips = ''; };
          });
          lastChips = chips;
        }
        const squads = (s.deploy && s.deploy.player && s.deploy.player.squads) || [];
        const sh = cleared + 1 >= 13 ? squads.map((q, i) =>
          `<button class="bf-chip ${q.qi ? 'active' : ''}" data-qi="${i}">${D.UNIT_TYPES[q.type] ? D.UNIT_TYPES[q.type].name : q.type} ${q.count}${q.qi ? ' · 奇' : ''}</button>`).join('') : '';
        if (sh !== lastSquads) {
          document.getElementById('bf-squads').innerHTML = sh;
          document.querySelectorAll('#bf-squads [data-qi]').forEach(b => {
            b.onclick = () => { const q = squads[Number(b.dataset.qi)]; q.qi = !q.qi; lastSquads = ''; };
          });
          lastSquads = sh;
        }
      }
    }

    activeEngine = s.engine;
    const bb = document.getElementById('bf-battle');
    if (bb) {
      const show = !!s.engine && cleared + 1 >= 13;
      bb.style.display = show ? 'block' : 'none';
      if (show) {
        const btn = document.getElementById('bf-qi');
        btn.textContent = s.engine.qiReleased ? '奇兵已出 · 以正合，以奇胜！' : '⚔ 奇兵突出 · 以正合，以奇胜';
        btn.onclick = () => { if (activeEngine) activeEngine.releaseQi(); };
      }
    }

    // 六败复盘 / 全胜勋章
    const result = s.resultData;
    if (document.querySelector('#screen-result').classList.contains('active') && result && result !== lastResult) {
      lastResult = result;
      const list = document.getElementById('review-list');
      if (list && result.winner !== 0) {
        const d = classifyDefeat(result);
        const li = document.createElement('li');
        li.style.color = '#ffb25c';
        li.textContent = `将之六败 · ${d.name}（${d.title}）：${d.quote} ${d.advice}`;
        list.appendChild(li);
      }
      if (list && result.winner === 0 && isQuansheng(result)) {
        const li = document.createElement('li');
        li.style.color = '#f5c857';
        li.textContent = '全胜·上兵伐谋：不损一旗、以少胜多，逼敌溃散！';
        list.appendChild(li);
      }
    }
  }

  function classifyDefeat(r) {
    if (r.morale && (r.morale[0] <= 0 || /军心崩溃/.test(r.reason || ''))) return SIX_DEFEATS.zou;
    if (r.flagLostPlayer) return SIX_DEFEATS.beng;
    if (r.initial && r.initial[0] < r.initial[1] * 0.8) return SIX_DEFEATS.xian;
    if (r.integrity && r.integrity[0] < 35) return SIX_DEFEATS.chi;
    if (r.bingfa && r.bingfa.lured > 0) return SIX_DEFEATS.luan;
    return SIX_DEFEATS.bei;
  }
  function isQuansheng(r) {
    const ratio = r.initial[0] ? r.alive[0] / r.initial[0] : 0;
    return !r.flagLostPlayer && ratio >= 0.85 && r.initial[0] <= r.initial[1];
  }

  function loop() { try { syncUI(); } catch (e) {} requestAnimationFrame(loop); }

  // 中远期只留接口
  function extendMeta() {
    const m = global.GameMeta || {};
    m.Bingfa = { DECEPTIONS, SIX_DEFEATS, QUOTES, factorScores, WEATHER };
    m.FutureAPI = Object.assign(m.FutureAPI || {}, {
      quansheng:       { status:'v2.0', note:'全胜评分与上兵伐谋勋章', unlock:'v2.0' },
      fireFive:        { status:'v2.0', note:'火人/火积/火辎/火库/火队五变', unlock:'v2.0' },
      espionageFive:   { status:'v2.0', note:'乡间/内间/反间/死间/生间', unlock:'v2.0' },
      sixTerrains:     { status:'v2.0', note:'通/挂/支/隘/险/远六地规则', unlock:'v2.0' },
      adaptiveForm:    { status:'v2.0', note:'因敌变阵与克制推荐', unlock:'v2.0' },
      bagua:           { status:'v2.5', note:'八阵图：四正四奇、握奇中军', unlock:'v2.5' },
      yuanyang:        { status:'v2.5', note:'鸳鸯阵与两仪/三才/五行变阵', unlock:'v2.5' },
      counterChart:    { status:'v2.5', note:'阵法相克图谱可视化', unlock:'v2.5' },
      defenseCounter:  { status:'v2.5', note:'先胜后战防守反击窗口', unlock:'v2.5' }
    });
    global.GameMeta = m;
  }

  patchEngine();
  extendMeta();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { injectUI(); loop(); });
  else { injectUI(); loop(); }
  global.GameBingfa = { DECEPTIONS, SIX_DEFEATS, QUOTES, factorScores };
})(window);
