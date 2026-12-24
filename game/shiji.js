/* 千古阵决胜 · 势 / 机 实时博弈层
   势：全军共享气槽，战况涨落，可小势连放计策或憋满决胜。
   机：战机窗口内限时下「应机」指令，触发暴击；错失则失机。
   五事情报面板追加战机提示。按关卡渐进显形，不压垮新手。 */
(function (global) {
  'use strict';
  const D = global.GameData;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function patchEngine() {
    const BE = global.BattleEngine;
    if (!BE || BE.__shiji) return;
    BE.__shiji = true;
    const p = BE.prototype;

    p._sjInit = function () {
      this.momentum = 35;
      this.yingjiUntil = 0;
      this.sj = { gained:0, spent:0, windows:0, yingji:0, missed:0, windowStart:0, windowUsed:true, pending:0 };
    };
    p.momentumOn = function () {
      const id = this.cfg.levelId;
      return id === undefined || id >= 12;
    };
    p._sjAdd = function (v, immediate) {
      if (!this.momentumOn()) return;
      if (!immediate) { this.sj.pending += v; return; }
      const before = this.momentum;
      this.momentum = clamp(this.momentum + v, 0, 100);
      if (v > 0) this.sj.gained += this.momentum - before;
      else this.sj.spent += before - this.momentum;
    };
    p._sjEmit = function (level, text) {
      this.emit({ type:'event', level:level || 'important', text:text });
    };

    const origUpdate = p.update;
    p.update = function (dt) {
      if (!this.sj) this._sjInit();
      origUpdate.call(this, dt);
      if (this.phase === 'battle' || this.phase === 'turn') {
        const d = clamp(this.sj.pending, -12, 12) * Math.min(dt, 0.05) - 0.4 * Math.min(dt, 0.05);
        if (d !== 0) {
          const before = this.momentum;
          this.momentum = clamp(this.momentum + d, 0, 100);
          if (d > 0) this.sj.gained += this.momentum - before;
          else this.sj.spent += before - this.momentum;
        }
        this.sj.pending = 0;
      }
      if (this.phase !== 'battle' && this.phase !== 'turn') return;
      // 战机窗口：由战术层的“待敌之可胜”触发，压缩为 4.5 秒
      if (this.advantageUntil && this.advantageUntil !== this.sj.windowStart) {
        this.sj.windowStart = this.time + 4.5;
        this.advantageUntil = this.sj.windowStart;
        this.sj.windowUsed = false;
        this.sj.windows++;
        this._sjEmit('critical', '战机已至！4.5 秒内点「应机」，全军暴击三秒。');
      }
      if (this.sj.windowStart && !this.sj.windowUsed && this.time > this.sj.windowStart) {
        this.sj.missed++;
        this.sj.windowStart = 0;
        this._sjEmit('important', '失机——敌阵收拢，战机已逝。');
      }
    };

    p.yingji = function () {
      if (!this.momentumOn() || !this.sj.windowStart || this.sj.windowUsed || this.time > this.sj.windowStart) return false;
      if (this.momentum < 15) { this._sjEmit('important', '势不足，无法应机。'); return false; }
      this._sjAdd(-15, true);
      this.sj.windowUsed = true;
      this.yingjiUntil = this.time + 3;
      this.sj.yingji++;
      this._sjEmit('critical', '应机！三秒内全军暴击——兵贵神速！');
      return true;
    };

    const origAttack = p._attack;
    p._attack = function (a, t) {
      const save = a.buffAtk;
      const z = this.zs || {};
      const before = { head:z.headOn || 0, weak:z.weakHits || 0, flank:z.flank || 0, chance:z.chanceHits || 0 };
      const wasAlive = !!t && !!t.alive;
      if (a.team === 0 && this.time < this.yingjiUntil) a.buffAtk *= 1.8;
      origAttack.call(this, a, t);
      a.buffAtk = save;
      if (!this.momentumOn() || a.team !== 0) return;
      const after = this.zs || {};
      if ((after.chanceHits || 0) > before.chance) this._sjAdd(6);
      else if ((after.weakHits || 0) > before.weak) this._sjAdd(4);
      else if ((after.flank || 0) > before.flank) this._sjAdd(3);
      if ((after.headOn || 0) > before.head) this._sjAdd(-1);
      if (wasAlive && t && !t.alive) this._sjAdd(3);
    };

    const origKill = p._kill;
    p._kill = function (u, killer) {
      if (u && u.team === 0 && u.alive && !u.phantom) this._sjAdd(-2);
      origKill.call(this, u, killer);
    };

    const origFlag = p._destroyFlag;
    p._destroyFlag = function (f, killer) {
      if (f && f.alive) this._sjAdd(f.team === 1 && killer === 0 ? 15 : -15);
      origFlag.call(this, f, killer);
    };

    // 计策消耗势
    const origStrategy = p.useStrategy;
    p.useStrategy = function (id) {
      if (this.momentumOn() && this.momentum < 30) {
        this._sjEmit('important', '势不足 30，暂不能施展计策。');
        return false;
      }
      const ok = origStrategy.call(this, id);
      if (ok && this.momentumOn()) this._sjAdd(-30, true);
      return ok;
    };

    const origVictory = p._checkVictory;
    p._checkVictory = function () {
      origVictory.call(this);
      if (!this.result) return;
      this.result.shiji = {
        momentum:Math.round(this.momentum), gained:Math.round(this.sj.gained), spent:Math.round(this.sj.spent),
        windows:this.sj.windows, yingji:this.sj.yingji, missed:this.sj.missed
      };
    };
  }

  const CSS = `
  .sj-panel{margin:6px 0;padding:7px 8px;background:rgba(24,18,46,.9);border:1px solid rgba(169,123,255,.4);border-radius:8px;font-size:11px;color:#d8ccf0}
  .sj-row{display:flex;align-items:center;gap:6px}
  .sj-bar{flex:1;height:7px;background:rgba(4,8,20,.9);border:1px solid rgba(169,123,255,.3);border-radius:4px;overflow:hidden}
  .sj-bar i{display:block;height:100%;background:linear-gradient(90deg,#a97bff,#f5c857,#5ff0e0);box-shadow:0 0 10px rgba(169,123,255,.6);transition:width .2s}
  .sj-yingji{margin-top:6px;width:100%;padding:5px;border:1px solid rgba(245,200,87,.5);border-radius:5px;background:rgba(245,200,87,.12);color:#f5c857;font-size:11px}
  .sj-yingji.ready{background:linear-gradient(135deg,rgba(255,217,122,.95),rgba(245,200,87,.85));color:#241704;font-weight:bold;box-shadow:0 0 18px rgba(245,200,87,.5)}
  .sj-tip{font-size:10px;color:#9aa8cc;margin-top:4px}
  `;

  function injectUI() {
    if (document.getElementById('sj-style')) return;
    const st = document.createElement('style'); st.id = 'sj-style'; st.textContent = CSS; document.head.appendChild(st);
    const bc = document.querySelector('#screen-battle .battle-controls');
    if (bc && !document.getElementById('sj-panel')) {
      const b = document.createElement('div'); b.id = 'sj-panel'; b.className = 'sj-panel';
      b.innerHTML = '<div class="sj-row"><span>势</span><b id="sj-num">35</b><div class="sj-bar"><i id="sj-fill" style="width:35%"></i></div><span id="sj-win"></span></div>' +
        '<button class="sj-yingji" id="sj-yingji">⚡ 应机 · 战机窗口内可用（15势）</button>' +
        '<div class="sj-tip">击虚/侧翼涨势，正面硬啃掉势；计策耗 30 势。</div>';
      bc.insertBefore(b, bc.firstChild);
    }
  }

  let lastM = -1, lastWin = '', lastResult = null, lastAdvice = '';
  function syncUI() {
    const bridge = global.GameAppBridge;
    const s = bridge && bridge.getState && bridge.getState();
    if (!s) return;
    const cleared = (s.progress && s.progress.cleared) || 0;

    // 五事情报面板：追加战机提示
    const pe = document.getElementById('bf-predict');
    if (pe && s.config && cleared >= 10) {
      const ef = s.config.enemy && s.config.enemy.formation;
      const f = D.FORMATIONS[ef];
      const tip = '战机提示：' + (f ? f.advice : '敌阵无显 weaknesses，先稳后攻。');
      if (pe.textContent.indexOf('战机提示') < 0) {
        pe.innerHTML += '<br>' + tip;
        lastAdvice = tip;
      }
    }

    const pane = document.getElementById('sj-panel');
    const e = s.engine;
    if (pane) {
      const show = !!e && cleared >= 11 && (!e.momentumOn || e.momentumOn());
      pane.style.display = show ? 'block' : 'none';
      if (show) {
        const m = Math.round(e.momentum || 0);
        if (m !== lastM) {
          document.getElementById('sj-num').textContent = m;
          document.getElementById('sj-fill').style.width = m + '%';
          lastM = m;
        }
        const open = e.sj && e.sj.windowStart && !e.sj.windowUsed && e.time <= e.sj.windowStart;
        const wt = open ? '战机 ' + Math.max(0, e.sj.windowStart - e.time).toFixed(1) + 's' : '';
        if (wt !== lastWin) { document.getElementById('sj-win').textContent = wt; lastWin = wt; }
        const btn = document.getElementById('sj-yingji');
        btn.className = 'sj-yingji' + (open && m >= 15 ? ' ready' : '');
        btn.textContent = open ? '⚡ 应机！全军暴击三秒（15势）' : '⚡ 应机 · 战机窗口内可用（15势）';
        btn.onclick = () => { if (e.yingji) e.yingji(); };
      }
    }

    const r = s.resultData;
    if (document.querySelector('#screen-result').classList.contains('active') && r && r !== lastResult) {
      lastResult = r;
      const q = r.shiji;
      if (q && q.windows) {
        const li = document.createElement('li');
        li.style.color = '#a97bff';
        li.textContent = '势与机：战机 ' + q.windows + ' 次 · 应机 ' + q.yingji + ' 次 · 失机 ' + q.missed +
          ' 次 · 势收支 ' + q.gained + '/' + q.spent;
        document.getElementById('review-list').appendChild(li);
      }
    }
  }

  function loop() { try { syncUI(); } catch (err) {} requestAnimationFrame(loop); }

  function extendMeta() {
    const m = global.GameMeta || {};
    m.Shiji = { momentumCost:{ strategy:30, yingji:15 }, windowSeconds:4.5, critSeconds:3 };
    m.FutureAPI = Object.assign(m.FutureAPI || {}, {
      changeAndFragile: { status:'v2.0', note:'变：令点消耗 + 2 秒脆弱过渡', unlock:'v2.0' },
      warFog:           { status:'v2.0', note:'虚实做实：战雾与示形假旗', unlock:'v2.0' },
      fiveVirtues:      { status:'v2.5', note:'智信仁勇严五德养成', unlock:'v2.5' },
      warScrolls:       { status:'v2.5', note:'孙子/吴子/六韬书卷节点', unlock:'v2.5' },
      campaignRogue:    { status:'v2.5', note:'征途：伐谋→伐交→伐兵→攻城', unlock:'v2.5' },
      historicalWhatIf: { status:'v3.0', note:'长平/赤壁/淝水改写结局', unlock:'v3.0' },
      strategyBoards:   { status:'v3.0', note:'全胜榜/用计榜/以少胜多榜', unlock:'v3.0' }
    });
    global.GameMeta = m;
  }

  patchEngine();
  extendMeta();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { injectUI(); loop(); });
  else { injectUI(); loop(); }
  global.GameShiji = { momentumCost:{ strategy:30, yingji:15 }, windowSeconds:4.5 };
})(window);
