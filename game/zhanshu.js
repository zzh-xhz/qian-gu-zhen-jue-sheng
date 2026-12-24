/* 千古阵决胜 · 战术优势层
   总纲：让玩家用兵法赢，而不是堆数值赢。
   把“正面硬啃吃亏、侧翼/弱点/时机/阵法克制吃大红利”做成可感知的战斗规则。 */
(function (global) {
  'use strict';
  const D = global.GameData;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

  // 阵法相克图谱：我方阵 -> 可克的敌阵
  const FORM_COUNTER = {
    changshe: [],
    erlong:   ['sancai','simen'],
    sancai:   ['zhui'],
    simen:    ['yanxing','zhui'],
    wuxing:   ['bagua','sancai'],
    bagua:    ['changshe','sancai','wuxing','erlong','zhui'],
    yanxing:  ['simen','wuxing'],
    zhui:     ['changshe','yanxing']
  };
  const TERRAIN_RULES = {
    plain:    '平地：无加减，正奇皆可施展。',
    mountain: '山地（高地）：弓兵射程 +25%，骑兵下坡受创。',
    forest:   '林地（挂地）：伏兵隐匿更久，火势加倍。',
    river:    '河谷（支地）：骑兵速度再降 25%，弓兵射程 +10%。',
    pass:     '隘口（隘地）：通道狭窄，正面强攻代价翻倍。',
    danger:   '死地：被围全军狂暴，伤害 +40%，风险极高。'
  };
  const FIRE_WEATHER = [1, 1.35, 0.55]; // 晴 / 风 / 雨

  function counterAdvice(enemyFormation) {
    const picks = Object.keys(FORM_COUNTER).filter(k => (FORM_COUNTER[k] || []).indexOf(enemyFormation) >= 0);
    if (!picks.length) return '无绝对克制：以正兵稳住，等可胜窗口。';
    const names = picks.map(k => D.FORMATIONS[k] ? D.FORMATIONS[k].short : k);
    return '克制推荐：' + names.join(' / ') + '（识破敌阵比堆兵更有效）';
  }

  function patchEngine() {
    const BE = global.BattleEngine;
    if (!BE || BE.__zhanshu) return;
    BE.__zhanshu = true;
    const p = BE.prototype;

    p._zsInit = function () {
      this.zs = { headOn:0, flank:0, weakHits:0, chanceHits:0, formationAdv:0, desperate:0, terrain:0 };
      this.advantageUntil = 0;
      this.__desperateSaid = {};
    };

    const origUpdate = p.update;
    p.update = function (dt) {
      if (!this.zs) this._zsInit();
      origUpdate.call(this, dt);
      if (this.phase !== 'battle' && this.phase !== 'turn') return;
      // 《军形》先为不可胜，以待敌之可胜
      if (!this.advantageUntil && this.time > 5 && this.integrity[0] > 65) {
        this.advantageUntil = this.time + 6;
        this.emit({ type:'event', level:'important', text:'待敌之可胜！六秒内击敌弱点，伤害翻倍。' });
      }
    };

    // 《地形》高地射程 / 河流阻骑 / 林地隐匿
    const origUnits = p._updateUnits;
    p._updateUnits = function (dt) {
      const saves = [];
      for (const u of this.units) {
        if (!u.alive) continue;
        let changed = false;
        if (this.cfg.terrain === 'mountain' && u.type === 'archer') { saves.push([u,'buffRange',u.buffRange]); u.buffRange *= 1.25; changed = true; }
        if (this.cfg.terrain === 'river' && u.type === 'cavalry') { saves.push([u,'buffSpeed',u.buffSpeed]); u.buffSpeed *= 0.75; changed = true; }
        if (this.cfg.terrain === 'forest' && u.qi && u.alive) { saves.push([u,'buffSpeed',u.buffSpeed]); u.buffSpeed *= 1.15; changed = true; }
        if (changed) this.zs.terrain = 1;
      }
      origUnits.call(this, dt);
      saves.forEach(([u,k,v]) => { u[k] = v; });
    };

    const origAttack = p._attack;
    p._attack = function (a, t) {
      if (!this.zs) this._zsInit();
      const save = a.buffAtk;
      let mul = 1, label = '';
      const weak = this._weakPoint(1);
      if (a.team === 0 && t.team === 1) {
        const dw = dist(t.x, t.y, weak.x, weak.y);
        const inWindow = this.time < this.advantageUntil;
        if (dw < 3.5 && inWindow) {
          this.zs.weakHits++; this.zs.chanceHits++;
          mul *= 2; label = '待敌之可胜';
        } else if (dw < 3) {
          this.zs.weakHits++;
          mul *= 1.25; label = '避实击虚';
        } else if (inWindow) {
          this.zs.chanceHits++;
          mul *= 1.4; label = '乘胜追击';
        }
        const es = this.units.filter(u => u.alive && u.team === 1 && !u.phantom);
        const cy = es.length ? es.reduce((s,u) => s + u.y, 0) / es.length : 7;
        const cx = es.length ? es.reduce((s,u) => s + u.x, 0) / es.length : 18;
        if (Math.abs(t.y - cy) > 4.5 || t.x > cx + 1.5) {
          mul *= 1.30; label = label || '侧翼击之'; this.zs.flank++;
        } else if (t.radius !== undefined || dist(t.x, t.y, cx, cy) < 2.5) {
          mul *= 0.75; label = '正面强攻'; this.zs.headOn++;
        }
        const pf = this.cfg.player && this.cfg.player.formation;
        const ef = this.cfg.enemy && this.cfg.enemy.formation;
        if (pf && ef && (FORM_COUNTER[pf] || []).indexOf(ef) >= 0) {
          mul *= 1.15; label = label || '阵法相克'; this.zs.formationAdv++;
        } else if (pf && ef && (FORM_COUNTER[ef] || []).indexOf(pf) >= 0) {
          mul *= 0.9;
        }
      }
      // 《九地》死地则战：被围时拼死一击
      if (this.moraleOn && this.morale && this.morale[a.team] < 35) {
        const near = this._nearby(a.x, a.y, 2, 1 - a.team).filter(u => u.alive && !u.phantom).length;
        if (near >= 2) {
          mul *= 1.4; this.zs.desperate++;
          if (!this.__desperateSaid[a.team]) {
            this.__desperateSaid[a.team] = true;
            this.emit({ type:'event', level:'critical', text:'【兵法】投之亡地然后存——全军拼死！' });
          }
        }
      }
      a.buffAtk = save * mul;
      origAttack.call(this, a, t);
      a.buffAtk = save;
      if (label) {
        const arr = this.effects.filter(e => e.type === 'counter');
        if (arr.length < 5 && Math.random() < 0.26) {
          this.effects.push({ type:'counter', x:t.x, y:t.y, text:label, life:0.9, maxLife:0.9 });
        }
      }
    };

    // 《火攻》发火有时，起火有风
    const origStrategy = p.useStrategy;
    p.useStrategy = function (id) {
      const ok = origStrategy.call(this, id);
      if (!ok) return false;
      if (id === 'fire') {
        const w = FIRE_WEATHER[(this.cfg.levelId || 0) % 3];
        this.units.filter(u => u.burn > 0 && u.team === 1).forEach(u => { u.burnDps *= w; });
        this.emit({ type:'event', level:'important', text:'【兵法】发火有时，起火有风——火势系数 ' + w.toFixed(2) + '。' });
      }
      return true;
    };

    const origVictory = p._checkVictory;
    p._checkVictory = function () {
      origVictory.call(this);
      if (!this.result) return;
      const z = this.zs || {};
      const total = (z.weakHits || 0) + (z.flank || 0) + (z.chanceHits || 0) + (z.headOn || 0) || 1;
      const good = ((z.weakHits || 0) + (z.flank || 0) * 1.2 + (z.chanceHits || 0) * 1.5) / total;
      const bad = (z.headOn || 0) / total;
      const rating = clamp(Math.round(20 + good * 60 - bad * 30 +
        Math.min(10, (z.formationAdv || 0) * 0.3) + Math.min(8, (z.desperate || 0) * 0.3)), 0, 100);
      const verdict = rating >= 80 ? '上兵伐谋' : rating >= 60 ? '以正合，以奇胜' : rating >= 40 ? '兵贵神速' : '正面强攻，未尽兵法';
      this.result.zhanshu = {
        rating, verdict, weakHits:z.weakHits || 0, flank:z.flank || 0, headOn:z.headOn || 0,
        chanceHits:z.chanceHits || 0, formationAdv:z.formationAdv || 0, desperate:z.desperate || 0
      };
    };
  }

  const CSS = `
  .zs-panel{margin:6px 0;padding:8px;background:rgba(12,30,40,.88);border:1px solid rgba(95,240,224,.35);border-radius:8px;font-size:11px;color:#c8d8f0}
  .zs-title{color:#5ff0e0;letter-spacing:2px;margin-bottom:5px}
  .zs-hint{line-height:1.6}
  .zs-window{color:#f5c857;text-shadow:0 0 10px rgba(245,200,87,.5)}
  `;

  function injectUI() {
    if (document.getElementById('zs-style')) return;
    const st = document.createElement('style'); st.id = 'zs-style'; st.textContent = CSS; document.head.appendChild(st);
    const dc = document.querySelector('#screen-deploy .deploy-controls');
    if (dc && !document.getElementById('zs-deploy')) {
      const b = document.createElement('div'); b.id = 'zs-deploy'; b.className = 'zs-panel';
      b.innerHTML = '<div class="zs-title">兵法要点</div><div class="zs-hint" id="zs-advice"></div>';
      dc.insertBefore(b, dc.querySelector('.action-row'));
    }
    const bc = document.querySelector('#screen-battle .battle-controls');
    if (bc && !document.getElementById('zs-battle')) {
      const b = document.createElement('div'); b.id = 'zs-battle'; b.className = 'zs-panel';
      b.innerHTML = '<div class="zs-hint" id="zs-status"></div>';
      bc.insertBefore(b, bc.firstChild);
    }
  }

  let lastAdvice = '', lastStatus = '', lastResult = null;
  function syncUI() {
    const bridge = global.GameAppBridge;
    const s = bridge && bridge.getState && bridge.getState();
    if (!s) return;
    const cleared = (s.progress && s.progress.cleared) || 0;
    const cfg = s.config;
    const dz = document.getElementById('zs-deploy');
    if (dz && cfg) {
      dz.style.display = cleared >= 10 ? 'block' : 'none';
      if (cleared >= 10) {
        const ef = cfg.enemy && cfg.enemy.formation;
        const text = counterAdvice(ef) + '<br>' + (TERRAIN_RULES[cfg.terrain] || TERRAIN_RULES.plain);
        if (text !== lastAdvice) { document.getElementById('zs-advice').innerHTML = text; lastAdvice = text; }
      }
    }
    const bz = document.getElementById('zs-battle');
    if (bz) {
      const e = s.engine;
      const show = !!e && cleared >= 10;
      bz.style.display = show ? 'block' : 'none';
      if (show) {
        const left = Math.max(0, (e.advantageUntil || 0) - e.time);
        const text = left > 0
          ? '<span class="zs-window">可胜窗口 ' + left.toFixed(1) + 's · 打红色弱点伤害翻倍！</span>'
          : '正面硬啃伤害 ×0.75 · 侧翼 ×1.30 · 击虚 ×1.25 · 阵法相克 ×1.15';
        if (text !== lastStatus) { document.getElementById('zs-status').innerHTML = text; lastStatus = text; }
      }
    }
    const r = s.resultData;
    if (document.querySelector('#screen-result').classList.contains('active') && r && r !== lastResult) {
      lastResult = r;
      const z = r.zhanshu;
      if (z) {
        const li = document.createElement('li');
        li.style.color = '#5ff0e0';
        li.textContent = '兵法评分 ' + z.rating + ' · ' + z.verdict +
          '（击虚 ' + z.weakHits + ' / 侧翼 ' + z.flank + ' / 正面强攻 ' + z.headOn + ' / 可胜窗口 ' + z.chanceHits + '）';
        document.getElementById('review-list').appendChild(li);
      }
      if (r.winner === 0 && !r.flagLostPlayer && r.initial && r.initial[0] <= r.initial[1] &&
          r.alive[0] / Math.max(1, r.initial[0]) >= 0.85 && !document.getElementById('zs-quan')) {
        const badge = document.createElement('div');
        badge.id = 'zs-quan';
        badge.style.cssText = 'margin:4px auto 8px;padding:5px 14px;border:1px solid #f5c857;border-radius:6px;color:#f5c857;font-size:13px;box-shadow:0 0 18px rgba(245,200,87,.35)';
        badge.textContent = '★ 全胜 · 上兵伐谋';
        document.getElementById('result-banner').insertAdjacentElement('afterend', badge);
      }
    }
  }

  function loop() { try { syncUI(); } catch (e) {} requestAnimationFrame(loop); }

  function extendMeta() {
    const m = global.GameMeta || {};
    m.Zhanshu = { FORM_COUNTER, TERRAIN_RULES };
    m.FutureAPI = Object.assign(m.FutureAPI || {}, {
      counterChartFull: { status:'v2.5', note:'可视化阵法相克图谱', unlock:'v2.5' },
      yuanyang: { status:'v2.5', note:'鸳鸯阵长短兵器协同', unlock:'v2.5' },
      baguaFull: { status:'v2.5', note:'八阵图四正四奇握奇中军', unlock:'v2.5' }
    });
    global.GameMeta = m;
  }

  patchEngine();
  extendMeta();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { injectUI(); loop(); });
  else { injectUI(); loop(); }
  global.GameZhanshu = { FORM_COUNTER, TERRAIN_RULES, counterAdvice };
})(window);
