/* 千古阵决胜 - 主程序 */
(function () {
  'use strict';
  const D = window.GameData;
  const L = window.GameLevels;
  const C = window.GameCoach;
  const A = window.GameAudio;
  const { GRID_W, GRID_H } = window.BattleConfig;
  const $ = id => document.getElementById(id);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const LS = {
    get(k, def) { try { const v = localStorage.getItem('qz_' + k); return v ? JSON.parse(v) : def; } catch (e) { return def; } },
    set(k, v) { try { localStorage.setItem('qz_' + k, JSON.stringify(v)); } catch (e) {} }
  };

  const state = {
    screen: 'home',
    mode: 'auto',
    config: null,
    deploy: null,
    engine: null,
    renderer: null,
    replayRenderer: null,
    raf: 0,
    lastT: 0,
    paused: false,
    speed: 1,
    selected: null,
    drag: null,
    view: { zoom: 1, panX: 0, panY: 0 },
    colors: null,
    theme: 'three',
    colorblind: false,
    lowPerf: LS.get('lowperf', false),
    audioOn: window.GameAudio ? window.GameAudio.isEnabled() : true,
    hitStop: 0,
    slowmo: null,
    flagFallTimes: [],
    fpsSamples: [],
    commentary: [],
    orders: { rush: 3, hold: 3, switch: 3 },
    tutorial: LS.get('tutorial', 0),
    tutorialQueue: [],
    replay: { playing: false, index: 0, timer: 0 },
    selectedSquad: null,
    turnAction: 'move',
    // 闯关进度
    progress: LS.get('progress', { stars:{}, cleared:0, failStreak:0, current:1, seenFeatures:[] }),
    coachOn: LS.get('coach', true),
    streak: LS.get('streak', 0),
    currentLevel: null,
    levelAttempt: 0,
    isDaily: false,
    featureFlags: {}
  };

  function defaultColors() { return JSON.parse(JSON.stringify(D.THEMES[state.theme].colors)); }

  function applyColorblind() {
    if (!state.colorblind) return;
    // 色盲友好：强化双方形状差异与亮度
    state.colors.p = '#3b82f6';
    state.colors.e = '#f59e0b';
    state.colors.infantry = '#93c5fd';
    state.colors.spear = '#60a5fa';
    state.colors.cavalry = '#bfdbfe';
    state.colors.archer = '#dbeafe';
    state.colors.strategist = '#fbbf24';
  }

  // ==================== 屏幕导航 ====================
  function showScreen(id) {
    state.screen = id;
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    $('screen-' + id).classList.add('active');
    if (id === 'records') renderRecords();
    if (id === 'codex') renderCodex('formation');
    if (id === 'appearance') renderAppearance();
    if (id === 'levels') renderLevels();
    if (id === 'home') renderHome();
  }

  function saveProgress() { LS.set('progress', state.progress); }
  function clearedCount() {
    const p = state.progress;
    return Object.keys(p.stars || {}).filter(k => p.stars[k] > 0).length;
  }
  function currentLevelId() {
    return clamp(state.progress.current || 1, 1, L.LEVELS.length);
  }

  function renderHome() {
    const lv = L.levelById(currentLevelId());
    const stars = state.progress.stars[lv.id] || 0;
    state.featureFlags = L.unlockedFeatures(clearedCount());
    $('home-progress').textContent = `第 ${lv.id} 关 · ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)} · ${lv.name}`;
    $('home-streak').textContent = '🔥 ' + (state.streak || 0);
    $('home-troops-val').textContent = lv.player.counts.infantry + ' 人起';
    $('home-form-val').textContent = D.FORMATIONS[lv.player.formation].short;
    // 逐步解锁：按钮随通关亮起
    $('btn-home-troops').classList.toggle('locked', !state.featureFlags.troops);
    $('btn-home-form').classList.toggle('locked', !state.featureFlags.formation2);
    $('home-more').style.display = 'none';
    if (clearedCount() >= 2) {
      $('btn-more-entry').style.display = 'block';
      $('btn-more-entry').textContent = '高级 ⚙';
    } else {
      $('btn-more-entry').style.display = 'none';
    }
    // 新功能高亮引导
    const nextUnlock = L.UNLOCK_ORDER.find(u => u.at === clearedCount() + 1);
    if (nextUnlock && nextUnlock.at > 1 && !state.progress.seenFeatures.includes(nextUnlock.key)) {
      const target = nextUnlock.key === 'formation2' ? $('btn-home-form')
        : ['troops','ratio'].includes(nextUnlock.key) ? $('btn-home-troops') : null;
      if (target) { target.classList.add('feature-new'); showGuide('新功能解锁：' + nextUnlock.name); }
    }
  }

  function showBigBanner(text) {
    const el = $('big-banner');
    if (!el) return;
    el.textContent = text;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }

  function showGuide(text) {
    $('guide-text').textContent = text;
    $('guide-layer').style.display = 'block';
    setTimeout(() => { $('guide-layer').style.display = 'none'; }, 3200);
  }

  function hideFeatureHighlights() {
    document.querySelectorAll('.feature-new').forEach(el => el.classList.remove('feature-new'));
  }

  function modal(title, body, actions) {
    $('modal-title').textContent = title;
    $('modal-body').innerHTML = body;
    const box = $('modal-actions');
    box.innerHTML = '';
    (actions || [{ label:'知道了' }]).forEach(a => {
      const b = document.createElement('button');
      b.className = 'btn' + (a.primary ? ' btn-primary' : '');
      b.textContent = a.label;
      b.onclick = () => { $('modal').classList.remove('show'); if (a.onClick) a.onClick(); };
      box.appendChild(b);
    });
    $('modal').classList.add('show');
  }

  function tutorial(text, next) {
    $('tutorial-text').textContent = text;
    $('tutorial-next').textContent = next || '知道了';
    $('tutorial-bubble').style.display = 'block';
  }
  let tutorialTimer = null;
  function hideTutorial(force) {
    $('tutorial-bubble').style.display = 'none';
    if (force) {
      if (tutorialTimer) { clearTimeout(tutorialTimer); tutorialTimer = null; }
      state.tutorialQueue = [];
    }
  }
  $('tutorial-next').onclick = () => {
    hideTutorial();
    if (state.tutorialQueue.length) {
      const t = state.tutorialQueue.shift();
      tutorialTimer = setTimeout(() => tutorial(t.text, t.next), 200);
    }
  };

  // ==================== 初始化 ====================
  function init() {
    state.theme = LS.get('theme', 'three');
    const savedStars = Object.values((LS.get('progress', {}) || {}).stars || {}).reduce((a, b) => a + b, 0);
    if (((D.THEME_UNLOCK || {})[state.theme] || 0) > savedStars) {
      state.theme = 'three'; LS.set('theme', 'three');
    }
    state.colorblind = LS.get('colorblind', false);
    state.colors = LS.get('colors', null) || defaultColors();
    applyColorblind();

    bindHome();
    bindCampaign();
    bindSetup();
    bindDeploy();
    bindBattle();
    bindResult();
    bindReport();
    bindCodex();
    bindAppearance();
    buildTroopInputs();
    buildFormationSeg();
    buildFlagSeg();
    buildThemeSeg();
    renderHome();
  }

  // ==================== 首页 ====================
  function bindHome() {
    document.querySelectorAll('#screen-home [data-action]').forEach(btn => {
      btn.addEventListener('click', () => {
        const a = btn.dataset.action;
        if (a === 'codex' || a === 'appearance' || a === 'records') { showScreen(a); return; }
        if (a === 'custom') { state.mode = 'auto'; syncModeSeg(); showScreen('setup'); }
        if (a === 'turn') { state.mode = 'turn'; syncModeSeg(); showScreen('setup'); }
        if (a === 'sandbox') { state.mode = 'sandbox'; syncModeSeg(); showScreen('setup'); }
      });
    });
    document.querySelectorAll('[data-back]').forEach(b => {
      b.addEventListener('click', () => showScreen(b.dataset.back));
    });
    $('btn-more-entry').onclick = () => {
      const m = $('home-more');
      const open = m.style.display === 'flex';
      m.style.display = open ? 'none' : 'flex';
      $('btn-more-entry').textContent = open ? '高级 ⚙' : '收起 ▾';
    };
    $('btn-more-toggle').onclick = () => { $('home-more').style.display = 'none'; $('btn-more-entry').textContent = '高级 ⚙'; };
  }

  // ==================== 闯关 ====================
  function bindCampaign() {
    $('btn-campaign').onclick = () => showScreen('levels');
    $('btn-home-battle').onclick = () => startLevel(currentLevelId());
    $('btn-home-troops').onclick = () => {
      if (!state.featureFlags.troops) return;
      showScreen('setup');
    };
    $('btn-home-form').onclick = () => {
      if (!state.featureFlags.formation2) return;
      showScreen('setup');
    };
    $('btn-daily').onclick = () => startDaily();
    $('chk-coach').checked = state.coachOn;
    $('chk-coach').onchange = e => {
      state.coachOn = e.target.checked;
      LS.set('coach', state.coachOn);
    };
    $('btn-hint').onclick = () => {
      if (!state.coachOn) { modal('助教已关闭', '在关卡地图右上角可重新打开助教。'); return; }
      const lv = state.currentLevel || L.levelById(currentLevelId());
      const text = C.advice(lv, state.engine);
      handleBattleEvent({ type:'event', level:'important', text:'助教：' + text });
      showGuide(text);
    };
  }

  function renderLevels() {
    const p = state.progress;
    const cur = currentLevelId();
    $('chk-coach').checked = state.coachOn;
    const cleared = clearedCount();
    const nextUnlock = L.UNLOCK_ORDER.find(u => u.at === cleared + 1);
    $('level-intro').innerHTML = `<b>闯关进度</b> ${cleared}/${L.LEVELS.length} · 新功能：${nextUnlock ? nextUnlock.name : '全部开放'}<br>每关只多一个新变量，过关自动解锁下一关。`;
    const map = $('level-map');
    map.innerHTML = '';
    L.LEVELS.forEach(lv => {
      const stars = p.stars[lv.id] || 0;
      const unlocked = lv.id <= cur;
      const node = document.createElement('button');
      node.className = 'level-node' + (unlocked ? '' : ' locked') + (lv.id === cur ? ' current' : '') + (stars > 0 ? ' cleared' : '');
      node.innerHTML = `<div class="ln-num">${lv.chapter} · ${lv.id}</div>
        <div class="ln-name">${lv.name}</div>
        <div class="ln-new">${lv.newThing}</div>
        <div class="ln-stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
        ${unlocked ? '' : '<div class="ln-lock">🔒</div>'}`;
      node.onclick = () => { if (unlocked) startLevel(lv.id); };
      map.appendChild(node);
    });
  }

  function startLevel(id) {
    const lv = L.levelById(id);
    state.currentLevel = lv;
    state.isDaily = !!lv.isDaily;
    state.levelAttempt = 0;
    state.config = L.makeConfig(lv);
    // 助教自动布阵建议 + 隐形托底
    if (state.coachOn) {
      const sug = C.autoDeploy(lv);
      state.config.player.counts = sug.counts;
      state.config.player.formation = sug.formation;
      state.config.player.flags = sug.flags;
    }
    state.config.assist = C.assistFor(state.progress.failStreak || 0);
    state.deploy = makeDeploy(state.config);
    hideFeatureHighlights();
    enterDeploy(false);
    if (state.coachOn && lv.coach && lv.coach.length) {
      state.tutorialQueue = lv.coach.map(t => ({ text:t, next:'继续' }));
      tutorial(state.tutorialQueue.shift().text, '继续');
    }
  }

  function startDaily() {
    const key = new Date().toISOString().slice(0, 10);
    startLevelFromObject(L.dailyLevel(key));
  }

  function startLevelFromObject(lv) {
    state.currentLevel = lv;
    state.isDaily = !!lv.isDaily;
    state.levelAttempt = 0;
    state.config = L.makeConfig(lv);
    state.config.assist = C.assistFor(state.progress.failStreak || 0);
    state.deploy = makeDeploy(state.config);
    hideFeatureHighlights();
    enterDeploy(false);
    if (state.coachOn && lv.coach && lv.coach.length) {
      state.tutorialQueue = lv.coach.map(t => ({ text:t, next:'继续' }));
      tutorial(state.tutorialQueue.shift().text, '继续');
    }
  }

  function startQuickMatch() {
    const player = {
      counts: { infantry:30, spear:12, cavalry:8, archer:8, strategist:2 },
      formation: 'sancai', flags: ['commander','azure','white']
    };
    state.config = makeConfig('auto', player, null);
    state.config.enemy = generateEnemy(state.config.player, 'captain', 'assault');
    state.deploy = makeDeploy(state.config);
    enterDeploy(true);
    if (state.tutorial === 0) {
      state.tutorialQueue = [
        { text:'这是你的部队。左侧赤金是我方，右侧霜蓝是敌方（可在外观中改配色）。点击「开战」即可观战。', next:'继续' },
        { text:'战斗中可暂停、加速，还能使用三次将令。军队会自动按阵法作战。', next:'开始' }
      ];
      tutorial(state.tutorialQueue.shift().text, '继续');
      state.tutorial = 1; LS.set('tutorial', 1);
    }
  }

  // ==================== 设置 ====================
  function buildTroopInputs() {
    const grid = $('troop-grid');
    grid.innerHTML = '';
    D.UNIT_KEYS.forEach(k => {
      const t = D.UNIT_TYPES[k];
      const div = document.createElement('div');
      div.className = 'troop-item';
      div.innerHTML = `<div class="tname">${t.icon} ${t.name}</div><input type="number" min="0" max="500" value="0" data-type="${k}"><div class="tcost">${t.cost} 点/人</div>`;
      grid.appendChild(div);
    });
    grid.querySelectorAll('input').forEach(inp => inp.addEventListener('input', updateBudget));
    setDefaultTroops();
  }

  function setDefaultTroops() {
    const vals = { infantry:30, spear:12, cavalry:8, archer:8, strategist:2 };
    document.querySelectorAll('#troop-grid input').forEach(inp => { inp.value = vals[inp.dataset.type] || 0; });
    updateBudget();
  }

  function readTroops() {
    const obj = {};
    document.querySelectorAll('#troop-grid input').forEach(inp => { obj[inp.dataset.type] = Math.max(0, parseInt(inp.value) || 0); });
    return obj;
  }

  function troopBudget(counts) {
    let b = 0, n = 0;
    D.UNIT_KEYS.forEach(k => { b += (counts[k] || 0) * D.UNIT_TYPES[k].cost; n += counts[k] || 0; });
    return { budget:b, count:n };
  }

  function updateBudget() {
    const b = troopBudget(readTroops());
    $('val-p-count').textContent = b.count;
    $('val-p-budget').textContent = b.budget.toFixed(1);
    $('rng-p-count').value = clamp(b.count, 10, 500);
    const cap = parseInt($('rng-e-count').value) || 60;
    const pct = Math.min(100, b.budget / Math.max(1, cap) * 100);
    $('budget-fill').style.width = pct + '%';
    $('budget-fill').classList.toggle('over', b.budget > cap * 1.1);
  }

  function buildFormationSeg() {
    const seg = $('seg-formation');
    seg.innerHTML = '';
    D.FORMATION_KEYS.forEach(k => {
      const b = document.createElement('button');
      b.className = 'seg-btn' + (k === 'sancai' ? ' active' : '');
      b.dataset.value = k; b.textContent = D.FORMATIONS[k].short;
      b.onclick = () => { seg.querySelectorAll('.seg-btn').forEach(x => x.classList.remove('active')); b.classList.add('active'); };
      seg.appendChild(b);
    });
  }

  function buildFlagSeg() {
    const seg = $('seg-flags');
    seg.innerHTML = '';
    D.FLAG_KEYS.forEach(k => {
      const def = D.FLAGS[k];
      const b = document.createElement('button');
      b.className = 'seg-btn' + (['commander','azure','white'].includes(k) ? ' active' : '');
      b.dataset.value = k; b.textContent = def.icon + ' ' + def.name.replace('旗','');
      b.onclick = () => {
        if (b.classList.contains('active')) {
          if (def.required) { modal('主将旗必带', '主将旗是胜利条件之一，不能移除。'); return; }
          b.classList.remove('active');
        } else {
          if (seg.querySelectorAll('.seg-btn.active').length >= 5) { modal('最多5面阵旗', '为了避免操作混乱，每方最多携带5面阵旗。'); return; }
          b.classList.add('active');
        }
      };
      seg.appendChild(b);
    });
  }

  function syncModeSeg() {
    $('seg-mode').querySelectorAll('.seg-btn').forEach(b => b.classList.toggle('active', b.dataset.value === state.mode));
  }

  function bindSetup() {
    $('seg-mode').querySelectorAll('.seg-btn').forEach(b => b.onclick = () => {
      state.mode = b.dataset.value; syncModeSeg();
    });
    $('rng-p-count').addEventListener('input', e => {
      const n = parseInt(e.target.value);
      const scale = n / Math.max(1, troopBudget(readTroops()).count || 60);
      const counts = readTroops();
      D.UNIT_KEYS.forEach(k => { counts[k] = Math.round(counts[k] * scale); });
      document.querySelectorAll('#troop-grid input').forEach(inp => { inp.value = counts[inp.dataset.type]; });
      updateBudget();
    });
    $('rng-e-count').addEventListener('input', () => updateBudget());
    $('chk-fair').addEventListener('change', () => { $('rng-e-count').disabled = $('chk-fair').checked; });
    $('chk-fair').dispatchEvent(new Event('change'));

    $('btn-average').onclick = () => {
      const n = parseInt($('rng-p-count').value);
      const counts = { infantry:Math.round(n*0.5), spear:Math.round(n*0.2), cavalry:Math.round(n*0.13), archer:Math.round(n*0.13), strategist:Math.max(1,Math.round(n*0.04)) };
      document.querySelectorAll('#troop-grid input').forEach(inp => { inp.value = counts[inp.dataset.type]; });
      updateBudget();
    };
    $('btn-recommend').onclick = () => {
      const counts = readTroops();
      let form = 'sancai';
      if (counts.cavalry > counts.infantry * 0.4) form = 'zhui';
      else if (counts.archer > counts.infantry) form = 'yanxing';
      else if (counts.strategist >= 3) form = 'bagua';
      $('seg-formation').querySelectorAll('.seg-btn').forEach(b => b.classList.toggle('active', b.dataset.value === form));
      modal('推荐阵型', D.FORMATIONS[form].desc + '<br><br>弱点：' + D.FORMATIONS[form].weak);
    };
    $('setup-reset').onclick = () => {
      setDefaultTroops();
      $('seg-formation').querySelectorAll('.seg-btn').forEach(b => b.classList.toggle('active', b.dataset.value === 'sancai'));
      $('seg-flags').querySelectorAll('.seg-btn').forEach(b => b.classList.toggle('active', ['commander','azure','white'].includes(b.dataset.value)));
    };
    $('btn-to-deploy').onclick = () => {
      const counts = readTroops();
      const total = troopBudget(counts).count;
      if (total < 10) { modal('兵力不足', '至少需要 10 名士兵才能开战。'); return; }
      const player = {
        counts,
        formation: $('seg-formation').querySelector('.seg-btn.active').dataset.value,
        flags: Array.from($('seg-flags').querySelectorAll('.seg-btn.active')).map(b => b.dataset.value),
        reserve: 0
      };
      const diff = $('sel-difficulty').value, personality = $('sel-personality').value;
      state.currentLevel = null;
      state.isDaily = false;
      state.config = makeConfig(state.mode, player, null);
      state.config.difficulty = diff;
      state.config.personality = personality;
      state.config.terrain = $('sel-terrain').value;
      state.config.card = $('sel-card').value;
      state.config.defaultSpeed = parseFloat($('sel-speed').value);
      state.config.enemy = generateEnemy(player, diff, personality, $('chk-fair').checked ? null : parseInt($('rng-e-count').value));
      state.deploy = makeDeploy(state.config);
      enterDeploy(false);
    };
  }

  function makeConfig(mode, player, enemy) {
    return {
      mode, player, enemy,
      terrain:'plain', difficulty:'captain', personality:'assault',
      card:'none', defaultSpeed:1
    };
  }

  function generateEnemy(player, difficulty, personality, forcedCount) {
    const p = troopBudget(player.counts);
    const targetBudget = forcedCount ? forcedCount : p.budget;
    const pref = D.PERSONALITIES[personality] || D.PERSONALITIES.assault;
    const base = { infantry:0.45, spear:0.2, cavalry:0.15, archer:0.15, strategist:0.05 };
    if (personality === 'steady') { base.infantry = 0.35; base.spear = 0.3; base.archer = 0.25; base.cavalry = 0.08; base.strategist = 0.02; }
    if (personality === 'assault') { base.cavalry = 0.3; base.infantry = 0.4; base.spear = 0.15; base.archer = 0.1; base.strategist = 0.05; }
    if (personality === 'trickster') { base.strategist = 0.15; base.archer = 0.25; base.cavalry = 0.15; base.infantry = 0.3; base.spear = 0.15; }
    // 反制玩家
    if (player.counts.cavalry > 15) { base.spear += 0.15; base.infantry -= 0.1; }
    if (player.counts.archer > 15) { base.cavalry += 0.1; base.infantry -= 0.05; }

    const counts = {};
    let spent = 0;
    D.UNIT_KEYS.forEach(k => {
      counts[k] = Math.max(0, Math.floor(targetBudget * base[k] / D.UNIT_TYPES[k].cost));
      spent += counts[k] * D.UNIT_TYPES[k].cost;
    });
    // 修正余额
    let guard = 0;
    while (spent < targetBudget * 0.92 && guard++ < 100) { counts.infantry++; spent += 1; }
    while (spent > targetBudget * 1.08 && guard++ < 200 && counts.infantry > 0) { counts.infantry--; spent -= 1; }

    const form = pref.formations[Math.floor(Math.random() * pref.formations.length)];
    const flags = ['commander'];
    if (Math.random() < 0.6) flags.push('azure');
    if (Math.random() < 0.6) flags.push('white');
    if (personality === 'trickster') flags.push('change');
    return { counts, formation:form, flags, reserve:pref.reserve };
  }

  // ==================== 布阵 ====================
  function makeDeploy(config) {
    return {
      player: buildSide(config.player, 0),
      enemy: buildSide(config.enemy, 1)
    };
  }

  function buildSide(army, team) {
    const squads = [];
    let total = 0;
    D.UNIT_KEYS.forEach(k => { total += army.counts[k] || 0; });
    const f = D.FORMATIONS[army.formation] || D.FORMATIONS.sancai;
    const pts = f.layout(total, team);
    let idx = 0;
    D.UNIT_KEYS.forEach(k => {
      const count = army.counts[k] || 0;
      if (count <= 0) return;
      let sx = 0, sy = 0, n = 0;
      for (let i = 0; i < count && idx < pts.length; i++, idx++) { sx += pts[idx].x * GRID_W; sy += pts[idx].y * GRID_H; n++; }
      squads.push({ type:k, count, x: clamp(sx / Math.max(1,n), 1, GRID_W-1), y: clamp(sy / Math.max(1,n), 1, GRID_H-1) });
    });

    const flags = [];
    // army.flags 有两种形态：关卡初始是类型名数组，布阵回写后是阵旗实例数组；统一取类型名
    const fl = (army.flags || ['commander'])
      .map(f => (typeof f === 'string' ? f : (f && f.type)))
      .filter(t => !!D.FLAGS[t]);
    fl.forEach((type, i) => {
      let x, y;
      if (type === 'commander') { x = team === 0 ? 4.5 : GRID_W - 4.5; y = GRID_H / 2; }
      else {
        const a = (i / Math.max(1, fl.length - 1)) * Math.PI * 2;
        x = team === 0 ? 5.5 + Math.cos(a) * 2.5 : GRID_W - 5.5 - Math.cos(a) * 2.5;
        y = clamp(GRID_H / 2 + Math.sin(a) * 4, 1.5, GRID_H - 1.5);
      }
      flags.push({ type, x: clamp(x, 1.5, GRID_W - 1.5), y: clamp(y, 1.5, GRID_H - 1.5) });
    });

    return { squads, flags, formation:army.formation, reserve:army.reserve || 0 };
  }

  function bindDeploy() {
    const canvas = $('deploy-canvas');
    const wrap = $('deploy-wrap');

    function rebuildDeployEngine() {
      state.config.player.squads = state.deploy.player.squads;
      state.config.player.flags = state.deploy.player.flags;
      state.config.enemy.squads = state.deploy.enemy.squads;
      state.config.enemy.flags = state.deploy.enemy.flags;
      state.engine = new window.BattleEngine(state.config, { onEvent: () => {} });
      state.engine.phase = 'deploy';
    }

    function buildCards() {
      const row = $('deploy-cards');
      row.innerHTML = '';
      state.deploy.player.squads.forEach((s, i) => {
        const t = D.UNIT_TYPES[s.type];
        const b = document.createElement('button');
        b.className = 'unit-card' + (state.selected && state.selected.kind === 'squad' && state.selected.index === i ? ' active' : '');
        b.innerHTML = `<div class="uc-icon">${t.icon}</div><div class="uc-name">${t.name}</div><div class="uc-count">${s.count}</div>`;
        b.onclick = () => { state.selected = { kind:'squad', index:i }; buildCards(); };
        row.appendChild(b);
      });
      state.deploy.player.flags.forEach((f, i) => {
        const def = D.FLAGS[f.type];
        const b = document.createElement('button');
        b.className = 'unit-card flag-card' + (state.selected && state.selected.kind === 'flag' && state.selected.index === i ? ' active' : '');
        b.innerHTML = `<div class="uc-icon">${def.icon}</div><div class="uc-name">${def.name}</div><div class="uc-count">旗</div>`;
        b.onclick = () => { state.selected = { kind:'flag', index:i }; buildCards(); };
        row.appendChild(b);
      });
    }
    state._buildDeployCards = buildCards;

    function pointerPos(e) {
      const rect = canvas.getBoundingClientRect();
      const cx = (e.touches ? e.touches[0].clientX : e.clientX) - rect.left;
      const cy = (e.touches ? e.touches[0].clientY : e.clientY) - rect.top;
      return { sx:cx, sy:cy, world: state.renderer.toWorld(cx, cy) };
    }

    function hitTest(w) {
      const sel = state.selected;
      if (sel) {
        const arr = sel.kind === 'squad' ? state.deploy.player.squads : state.deploy.player.flags;
        const item = arr[sel.index];
        if (item && Math.hypot(item.x - w.x, item.y - w.y) < 1.5) return sel;
      }
      for (let i = 0; i < state.deploy.player.squads.length; i++) {
        const s = state.deploy.player.squads[i];
        if (Math.hypot(s.x - w.x, s.y - w.y) < 1.3 + Math.sqrt(s.count) * 0.12) return { kind:'squad', index:i };
      }
      for (let i = 0; i < state.deploy.player.flags.length; i++) {
        const f = state.deploy.player.flags[i];
        if (Math.hypot(f.x - w.x, f.y - w.y) < 1.0) return { kind:'flag', index:i };
      }
      return null;
    }

    let lastPointer = null;
    let pinchDist = 0;

    function onDown(e) {
      e.preventDefault();
      const p = pointerPos(e);
      lastPointer = p;
      if (e.touches && e.touches.length === 2) {
        pinchDist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        return;
      }
      const hit = hitTest(p.world);
      if (hit && p.world.x < GRID_W / 2) {
        state.selected = hit; state.drag = { hit, moved:false };
        state._buildDeployCards();
      } else {
        state.drag = { pan:true, moved:false };
      }
    }
    function onMove(e) {
      if (!lastPointer) return;
      e.preventDefault();
      if (e.touches && e.touches.length === 2) {
        const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        if (pinchDist > 0) state.view.zoom = clamp(state.view.zoom * (d / pinchDist), 0.7, 2.5);
        pinchDist = d;
        state.renderer.setView(state.view.zoom, state.view.panX, state.view.panY);
        return;
      }
      const p = pointerPos(e);
      if (state.drag && !state.drag.pan && state.drag.hit) {
        const arr = state.drag.hit.kind === 'squad' ? state.deploy.player.squads : state.deploy.player.flags;
        const item = arr[state.drag.hit.index];
        item.x = clamp(p.world.x, 1, GRID_W / 2 - 0.5);
        item.y = clamp(p.world.y, 1, GRID_H - 1);
        state.drag.moved = true;
        rebuildDeployEngine();
      } else if (state.drag && state.drag.pan) {
        state.view.panX += p.sx - lastPointer.sx;
        state.view.panY += p.sy - lastPointer.sy;
        state.renderer.setView(state.view.zoom, state.view.panX, state.view.panY);
      }
      lastPointer = p;
    }
    function onUp(e) {
      if (state.drag && state.drag.moved) pushUndo();
      state.drag = null; lastPointer = null; pinchDist = 0;
    }

    canvas.addEventListener('mousedown', onDown);
    canvas.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    canvas.addEventListener('touchstart', onDown, { passive:false });
    canvas.addEventListener('touchmove', onMove, { passive:false });
    window.addEventListener('touchend', onUp);
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      state.view.zoom = clamp(state.view.zoom * (e.deltaY > 0 ? 0.9 : 1.1), 0.7, 2.5);
      state.renderer.setView(state.view.zoom, state.view.panX, state.view.panY);
    }, { passive:false });

    state._undoStack = [];
    function pushUndo() {
      state._undoStack.push(JSON.stringify({ player:state.deploy.player, enemy:state.deploy.enemy }));
      if (state._undoStack.length > 20) state._undoStack.shift();
    }

    $('btn-auto-place').onclick = () => {
      pushUndo();
      state.deploy.player = buildSide(state.config.player, 0);
      state.deploy.enemy = buildSide(state.config.enemy, 1);
      rebuildDeployEngine(); buildCards();
    };
    $('btn-reset-place').onclick = () => {
      pushUndo();
      state.deploy.player = buildSide(state.config.player, 0);
      rebuildDeployEngine(); buildCards();
    };
    $('btn-undo').onclick = () => {
      const s = state._undoStack.pop();
      if (!s) { modal('没有可撤销的操作'); return; }
      const d = JSON.parse(s);
      state.deploy.player = d.player; state.deploy.enemy = d.enemy;
      rebuildDeployEngine(); buildCards();
    };
    $('btn-random-enemy').onclick = () => {
      pushUndo();
      state.config.enemy = generateEnemy(state.config.player, state.config.difficulty, state.config.personality,
        $('chk-fair').checked ? null : parseInt($('rng-e-count').value));
      state.deploy.enemy = buildSide(state.config.enemy, 1);
      rebuildDeployEngine();
    };
    $('btn-start-battle').onclick = () => startBattle(rebuildDeployEngine);

    state._rebuildDeploy = rebuildDeployEngine;
  }

  function enterDeploy(isQuick) {
    showScreen('deploy');
    setTimeout(() => {
      if (!state.renderer || state.renderer.canvas.id !== 'deploy-canvas') {
        state.renderer = new window.Renderer($('deploy-canvas'), state.colors, state.config.terrain);
      }
      state.renderer.setColors(state.colors);
      state.renderer.setTerrain(state.config.terrain);
      state.renderer.lowPerf = state.lowPerf;
      state.view = { zoom:1, panX:0, panY:0 };
      state.renderer.setView(1, 0, 0);
      state.selected = null;
      state._rebuildDeploy();
      state._buildDeployCards();
      $('deploy-formation').textContent = '阵法：' + D.FORMATIONS[state.config.player.formation].name;
      const pc = troopBudget(state.config.player.counts).count;
      const ec = troopBudget(state.config.enemy.counts).count;
      $('deploy-side').innerHTML = `我方 <b>${pc}</b> / 敌方 <b>${ec}</b>`;
      deployLoop();
    }, 30);
  }

  function deployLoop() {
    if (state.screen !== 'deploy') return;
    state.renderer.render(state.engine, { deploy:true, selected:state.selected });
    requestAnimationFrame(deployLoop);
  }

  // ==================== 战斗 ====================
  function startBattle(rebuildDeploy) {
    hideTutorial(true);
    if (rebuildDeploy) rebuildDeploy();
    state.config.player.squads = state.deploy.player.squads;
    state.config.player.flags = state.deploy.player.flags;
    state.config.enemy.squads = state.deploy.enemy.squads;
    state.config.enemy.flags = state.deploy.enemy.flags;

    state.engine = new window.BattleEngine(state.config, { onEvent: handleBattleEvent });
    if (state.mode === 'turn' || state.config.mode === 'turn') state.engine.beginTurnMode();
    if (state.config.mode === 'sandbox') { /* 双AI：同自动战，但双方都由AI驱动 */ }

    state.paused = false;
    state.speed = state.config.defaultSpeed || 1;
    state.orders = { rush:3, hold:3, switch:3 };
    state.hitStop = 0;
    state.slowmo = null;
    state.flagFallTimes = [];
    state.commentary = [];
    $('commentary-box').innerHTML = '';
    $('btn-pause').textContent = '⏸ 暂停';
    $('btn-speed').textContent = state.speed + '×';
    const isTurn = state.engine.phase === 'turn';
    $('turn-controls').style.display = isTurn ? 'flex' : 'none';
    $('turn-action-row').style.display = isTurn ? 'flex' : 'none';
    state.turnAction = 'move';
    state.selectedSquad = null;
    updateTurnUI();

    showScreen('battle');
    if (A) A.play('drum');
    setTimeout(() => {
      state.renderer = new window.Renderer($('battle-canvas'), state.colors, state.config.terrain);
      state.renderer.setColors(state.colors);
      state.renderer.setTerrain(state.config.terrain);
      state.renderer.lowPerf = state.lowPerf;
      state.view = { zoom:1, panX:0, panY:0 };
      state.renderer.setView(1, 0, 0);
      state.lastT = performance.now();
      state.raf = requestAnimationFrame(battleLoop);
    }, 30);
  }

  function handleBattleEvent(ev) {
    if (ev.type === 'event') {
      if (ev.level === 'critical') {
        state.hitStop = 0.09;
        if (/旗/.test(ev.text)) {
          // 斩旗慢动作 + 大字
          state.slowmo = { t:0.45, scale:0.35 };
          showBigBanner('旗 倒 矣！');
          if (A) A.play('flag');
          state.flagFallTimes.push(performance.now());
          if (state.flagFallTimes.length > 4) state.flagFallTimes.shift();
          const recent = state.flagFallTimes.filter(t => performance.now() - t < 2500);
          if (recent.length >= 2) {
            showBigBanner('双 旗 俱 焚');
            state.slowmo = { t:0.6, scale:0.25 };
          }
        }
        if (/破|崩|溃/.test(ev.text)) { showBigBanner('大 阵 崩 坏'); if (A) A.play('break'); }
      }
      state.commentary.push({ level:ev.level, text:ev.text, born:performance.now() });
      state.commentary = state.commentary.slice(-4);
      renderCommentary();
    } else if (ev.type === 'counter') {
      showCounter(ev.text, ev.x, ev.y);
      const now = performance.now();
      if (A && now - (state.lastCounterSound || 0) > 260) { A.play('counter'); state.lastCounterSound = now; }
    } else if (ev.type === 'result') {
      showResult(ev.result);
    } else if (ev.type === 'turn') {
      updateTurnUI();
    }
  }

  function renderCommentary() {
    const box = $('commentary-box');
    box.innerHTML = '';
    state.commentary.forEach(c => {
      const d = document.createElement('div');
      d.className = 'comment-item ' + (c.level === 'critical' ? 'critical' : c.level === 'important' ? 'important' : '');
      d.textContent = c.text;
      box.appendChild(d);
    });
  }

  function showCounter(text, x, y) {
    const tip = $('counter-tip');
    const p = state.renderer.toScreen(x, y);
    tip.textContent = text;
    tip.style.left = p.x + 'px';
    tip.style.top = p.y + 'px';
    tip.style.animation = 'none';
    void tip.offsetWidth;
    tip.style.animation = '';
  }

  function bindBattle() {
    $('btn-pause').onclick = () => {
      state.paused = !state.paused;
      $('btn-pause').textContent = state.paused ? '▶ 继续' : '⏸ 暂停';
    };
    $('btn-speed').onclick = () => {
      const speeds = [0.5, 1, 2, 4];
      state.speed = speeds[(speeds.indexOf(state.speed) + 1) % speeds.length];
      $('btn-speed').textContent = state.speed + '×';
    };
    $('btn-skip').onclick = () => {
      if (!state.engine || state.engine.phase === 'ended') return;
      let n = 0;
      while (n++ < 400 && state.engine.phase !== 'ended') {
        state.engine.update(0.1);
        const crit = state.engine.effects.some(e => e.type === 'flagfall');
        if (crit) break;
      }
    };
    $('btn-commentary-toggle').onclick = () => {
      const box = $('commentary-box');
      box.style.display = box.style.display === 'none' ? 'flex' : 'none';
    };
    $('btn-order-rush').onclick = () => useOrder('rush');
    $('btn-order-hold').onclick = () => useOrder('hold');
    $('btn-order-switch').onclick = () => useOrder('switch');
    $('btn-turn-end').onclick = () => {
      if (!state.engine) return;
      state.engine.endTurn();
      $('btn-turn-end').disabled = true;
    };
    document.querySelectorAll('.turn-action').forEach(b => {
      b.onclick = () => {
        state.turnAction = b.dataset.turnAction;
        document.querySelectorAll('.turn-action').forEach(x => x.classList.toggle('active', x === b));
      };
    });

    // 战斗画布点击选中我方小队（用于将令/回合指令）
    const canvas = $('battle-canvas');
    canvas.addEventListener('click', e => {
      if (!state.engine) return;
      const rect = canvas.getBoundingClientRect();
      const w = state.renderer.toWorld(e.clientX - rect.left, e.clientY - rect.top);
      let best = null, bd = 2;
      state.engine.units.forEach(u => {
        if (!u.alive || u.team !== 0) return;
        const d = Math.hypot(u.x - w.x, u.y - w.y);
        if (d < bd) { bd = d; best = u; }
      });
      state.engine.units.forEach(u => { u.selected = u === best; });
      if (best) state.selectedSquad = best.squadId;

      if (state.engine.phase === 'turn' && state.engine.turnPhase === 'player' && best) {
        const cmd = {
          type: state.turnAction, squadId: best.squadId,
          x: clamp(w.x, 0.5, GRID_W - 0.5), y: clamp(w.y, 0.5, GRID_H - 0.5)
        };
        const ok = state.engine.command(cmd);
        if (!ok) {
          modal('号令不足', '当前号令点数不足，或该指令不可用。');
        } else {
          handleBattleEvent({ type:'event', level:'normal', text:'军令已下达：' + ({ move:'移动', attack:'攻击', shoot:'射击', spell:'施法', reserve:'预备队', hold:'固守' }[cmd.type] || '') });
        }
      }
    });
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      state.view.zoom = clamp(state.view.zoom * (e.deltaY > 0 ? 0.9 : 1.1), 0.7, 2.5);
      state.renderer.setView(state.view.zoom, state.view.panX, state.view.panY);
    }, { passive:false });
  }

  function useOrder(type) {
    if (!state.engine || state.engine.phase === 'ended') return;
    if (state.orders[type] <= 0) { modal('将令已用尽', '每局只有三次将令，请谨慎使用。'); return; }
    const ok = state.engine.useOrder(type, state.selectedSquad);
    if (!ok) { modal('换阵条件不足', '变化旗已倒，无法换阵。'); return; }
    state.orders[type]--;
    if (A) A.play('horn');
    $('cnt-' + type).textContent = state.orders[type];
  }

  function updateTurnUI() {
    if (!state.engine || state.engine.phase !== 'turn') return;
    $('turn-points').textContent = state.engine.turnPoints;
    $('turn-num').textContent = state.engine.turnNumber;
    $('btn-turn-end').disabled = state.engine.turnPhase !== 'player';
  }

  function battleLoop(t) {
    if (state.screen !== 'battle') return;
    const rawDt = Math.min(0.05, (t - state.lastT) / 1000);
    state.lastT = t;
    // 低性能自动降特效（仅影响表现，不影响战斗逻辑）
    if (rawDt > 0) {
      state.fpsSamples.push(rawDt);
      if (state.fpsSamples.length > 60) state.fpsSamples.shift();
      if (state.fpsSamples.length === 60 && !state.lowPerf) {
        const avg = state.fpsSamples.reduce((a, b) => a + b, 0) / 60;
        if (avg > 0.038 && state.renderer) {
          state.renderer.lowPerf = true;
          handleBattleEvent({ type:'event', level:'normal', text:'已自动开启省电特效，战斗逻辑不变' });
        }
      }
    }
    if (state.hitStop > 0) {
      state.hitStop -= rawDt;
    } else if (!state.paused && state.engine) {
      let scale = state.speed;
      if (state.slowmo && state.slowmo.t > 0) {
        scale *= state.slowmo.scale;
        state.slowmo.t -= rawDt;
      }
      const dt = rawDt * scale;
      if (state.engine.phase === 'turn') state.engine.tickTurn(dt);
      else state.engine.update(dt);
    }
    if (state.renderer && state.engine) {
      state.renderer.render(state.engine, {
        showWeak: state.config.difficulty !== 'ghost' && state.config.difficulty !== 'strategist'
      });
      $('p-integrity').textContent = Math.round(state.engine.integrity[0]) + '%';
      $('e-integrity').textContent = Math.round(state.engine.integrity[1]) + '%';
      $('p-int-fill').style.width = state.engine.integrity[0] + '%';
      $('e-int-fill').style.width = state.engine.integrity[1] + '%';
      const secs = Math.floor(state.engine.time);
      $('battle-timer').textContent = String(Math.floor(secs / 60)).padStart(2,'0') + ':' + String(secs % 60).padStart(2,'0');
      $('battle-phase').textContent = state.engine.phase === 'drum' ? '擂鼓' : state.engine.phase === 'turn' ? '第' + state.engine.turnNumber + '回合' : '交战中';
      $('battle-streak').textContent = '🔥 ' + (state.streak || 0);
      if (state.engine.phase === 'turn') updateTurnUI();
    }
    state.raf = requestAnimationFrame(battleLoop);
  }

  // ==================== 结算 ====================
  function bindResult() {
    $('btn-result-home').onclick = () => showScreen(state.currentLevel ? 'levels' : 'home');
    $('btn-retry-stars').onclick = () => {
      if (state.currentLevel && state.isDaily) startDaily();
      else if (state.currentLevel) startLevel(state.currentLevel.id);
      else { state.deploy = makeDeploy(state.config); enterDeploy(false); }
    };
    $('btn-replay-play').onclick = () => {
      const snaps = state.resultData && state.resultData.snapshots;
      if (!snaps || snaps.length === 0) return;
      state.replay.playing = !state.replay.playing;
      $('btn-replay-play').textContent = state.replay.playing ? '⏸ 暂停' : '▶ 回放';
    };
    $('replay-slider').oninput = e => {
      state.replay.index = parseInt(e.target.value);
      drawReplay();
    };
  }

  function showResult(result) {
    state.resultData = result;
    cancelAnimationFrame(state.raf);
    showScreen('result');
    const win = result.winner === 0;
    if (A) A.play(win ? 'victory' : 'defeat');
    // 连胜火苗：只做正反馈，失败归零但不惩罚
    state.streak = win ? (state.streak || 0) + 1 : 0;
    LS.set('streak', state.streak);
    $('home-streak').textContent = '🔥 ' + state.streak;
    $('battle-streak').textContent = '🔥 ' + state.streak;
    $('home-streak').classList.remove('bump');
    void $('home-streak').offsetWidth;
    $('home-streak').classList.add('bump');
    $('result-banner').textContent = win ? '大 捷' : '败 北';
    $('result-banner').className = 'result-banner' + (win ? '' : ' defeat');
    $('result-reason').textContent = result.reason;

    // 闯关星级与进度
    const lv = state.currentLevel;
    const stars = lv && win ? L.evaluateStars(lv, result) : 0;
    state.resultStars = stars;
    $('star-row').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
    drawReport(result, lv, stars);
    $('coach-review-section').style.display = (state.coachOn && lv) ? 'block' : 'none';

    const exchange = result.initial[1] > 0 ? (result.alive[0] / Math.max(1, result.initial[0])).toFixed(2) : '—';
    $('result-grid').innerHTML = `
      <div>我方投入<b>${result.initial[0]}</b></div>
      <div>敌方投入<b>${result.initial[1]}</b></div>
      <div>我方剩余<b>${result.alive[0]}</b></div>
      <div>敌方剩余<b>${result.alive[1]}</b></div>
      <div>我方完整度<b>${Math.round(result.integrity[0])}%</b></div>
      <div>战斗时长<b>${Math.floor(result.time)}秒</b></div>`;

    const chart = $('chart-canvas');
    const ctx = chart.getContext('2d');
    ctx.clearRect(0, 0, chart.width, chart.height);
    ctx.strokeStyle = '#ffffff22'; ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) { const y = i / 4 * chart.height; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(chart.width, y); ctx.stroke(); }
    const snaps = result.snapshots;
    if (snaps.length > 1) {
      const maxT = snaps[snaps.length - 1].t || 1;
      [[0, state.colors.p], [1, state.colors.e]].forEach(([team, color]) => {
        ctx.strokeStyle = color; ctx.lineWidth = 2;
        ctx.beginPath();
        snaps.forEach((s, i) => {
          const x = s.t / maxT * chart.width;
          const y = chart.height - (s.integrity[team] / 100) * chart.height;
          i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        });
        ctx.stroke();
      });
      ctx.fillStyle = '#a8987c'; ctx.font = '12px sans-serif';
      ctx.fillText('蓝：我方完整度', 10, 18);
      ctx.fillStyle = state.colors.e; ctx.fillText('红：敌方完整度', 10, 34);
    }

    const reviews = [];
    reviews.push('关键破阵点：' + D.FORMATIONS[state.config.enemy.formation].weak + '，' + D.FORMATIONS[state.config.enemy.formation].advice);
    reviews.push('AI 性格「' + D.PERSONALITIES[state.config.personality].name + '」偏好' + D.PERSONALITIES[state.config.personality].formations.map(f => D.FORMATIONS[f].short).join('、') + '。');
    if (result.flagEvents.length) {
      result.flagEvents.slice(0, 4).forEach(e => {
        reviews.push(`${Math.floor(e.time)}秒，${D.FLAGS[e.type].name}${e.action === 'destroy' ? '倒下' : '易主'}。`);
      });
    } else reviews.push('双方阵旗均未失守，阵法完整度是胜负关键。');
    if (result.weakFound[0]) reviews.push('你发现了敌方弱点并组织突破，这是取胜的正道。');
    else reviews.push('建议：留意红色弱点圈，集中兵力攻击节点可令完整度下降加倍。');
    if (!win) reviews.push('重布再战提示：' + (state.config.player.flags.length < 3 ? '多带一面阵旗护住侧翼。' : '将远程部队放在阵法后方，避免被骑兵冲散。'));
    $('review-list').innerHTML = reviews.map(r => '<li>' + r + '</li>').join('');

    if (state.coachOn && lv) {
      const coachLines = C.review(lv, result, stars);
      if (!win) coachLines.push(C.failAdvice(lv, state.progress.failStreak + 1));
      $('coach-review-list').innerHTML = coachLines.map(t => '<li>' + t + '</li>').join('');
    }

    if (!state.replayRenderer || state.replayRenderer.canvas.id !== 'replay-canvas') {
      state.replayRenderer = new window.Renderer($('replay-canvas'), state.colors, state.config.terrain);
    }
    $('replay-slider').max = Math.max(1, snaps.length - 1);
    $('replay-slider').value = snaps.length - 1;
    state.replay.index = snaps.length - 1;
    state.replay.playing = false;
    $('btn-replay-play').textContent = '▶ 回放';
    drawReplay();

    // 保存战绩
    const records = LS.get('records', []);
    records.unshift({
      date: new Date().toLocaleString('zh-CN', { month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit' }),
      win, mode:state.mode, formation:D.FORMATIONS[state.config.player.formation].name,
      enemyFormation:D.FORMATIONS[state.config.enemy.formation].name,
      pAlive:result.alive[0], eAlive:result.alive[1], initial:result.initial.slice(),
      level: lv ? (lv.isDaily ? '每日' : lv.id + ' ' + lv.name) : '自由对局', stars
    });
    LS.set('records', records.slice(0, 30));

    // 闯关进度：星级取最高，连败托底，通关解锁下一关
    if (lv && !lv.isDaily) {
      if (win) {
        const oldStars = state.progress.stars[lv.id] || 0;
        state.progress.stars[lv.id] = Math.max(oldStars, stars);
        state.progress.cleared = clearedCount();
        state.progress.failStreak = 0;
        if (lv.id < L.LEVELS.length && state.progress.current <= lv.id) state.progress.current = lv.id + 1;
        saveProgress();
        const nextUnlock = L.UNLOCK_ORDER.find(u => u.at === state.progress.current);
        if (nextUnlock && !state.progress.seenFeatures.includes(nextUnlock.key)) {
          state.progress.seenFeatures.push(nextUnlock.key);
          saveProgress();
          setTimeout(() => modal('解锁新功能', `<b style="color:#d9a441;font-size:18px">${nextUnlock.name}</b><br><br>已在首页亮起，试试看！`, [{ label:'太好了', primary:true }]), 700);
        }
      } else {
        state.progress.failStreak = (state.progress.failStreak || 0) + 1;
        state.levelAttempt = (state.levelAttempt || 0) + 1;
        saveProgress();
        if (state.coachOn && state.progress.failStreak >= 2) {
          setTimeout(() => modal('助教托底', C.failAdvice(lv, state.progress.failStreak), [{ label:'再战一局', primary:true, onClick:() => startLevel(lv.id) }, { label:'返回地图' }]), 700);
        }
      }
    }

    // 新手进度
    if (state.tutorial < 3) { state.tutorial++; LS.set('tutorial', state.tutorial); }
  }

  function drawReplay() {
    const snaps = state.resultData && state.resultData.snapshots;
    if (!snaps || !snaps.length) return;
    const i = clamp(state.replay.index, 0, snaps.length - 1);
    state.replayRenderer.setColors(state.colors);
    state.replayRenderer.renderSnapshot(snaps[i], state.colors);
    $('replay-time').textContent = snaps[i].t.toFixed(1) + ' 秒';
  }

  // ==================== 战报图 ====================
  function reportVerdict(result, stars) {
    if (result.winner !== 0) return '败而不馁，来日再战';
    const ratio = result.initial[0] ? result.alive[0] / result.initial[0] : 0;
    if (ratio >= 0.85) return '几乎无损，算无遗策';
    if (ratio >= 0.6) return '稳扎稳打，阵法得宜';
    if (result.flagLostPlayer) return '旗折而胜，险中求胜';
    return '惨胜亦是胜，守住了阵眼';
  }

  function drawReport(result, lv, stars) {
    const cv = $('report-canvas');
    const c = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    const dateKey = lv && lv.isDaily ? new Date().toISOString().slice(0,10) : new Date().toLocaleDateString('zh-CN');
    const col = state.colors;

    c.fillStyle = col.bg || '#1a1510'; c.fillRect(0, 0, W, H);
    c.strokeStyle = col.flag || '#d9a441'; c.lineWidth = 3; c.strokeRect(16, 16, W - 32, H - 32);
    c.textAlign = 'center';
    c.fillStyle = col.flag || '#d9a441';
    c.font = 'bold 42px serif'; c.fillText(winText(result), W / 2, 100);
    c.font = '22px serif'; c.fillText(lv ? lv.name : '自由对局', W / 2, 145);
    c.font = '18px sans-serif'; c.fillStyle = '#a8987c';
    c.fillText(dateKey + ' · 千古阵决胜', W / 2, 180);

    // 星级（色块代替文字，不剧透阵型）
    c.font = '56px sans-serif'; c.fillStyle = col.flag || '#d9a441';
    c.fillText('★'.repeat(stars) + '☆'.repeat(3 - stars), W / 2, 255);

    // 双方色块对比条
    const ratio = result.initial[0] ? result.alive[0] / result.initial[0] : 0;
    const ratioE = result.initial[1] ? result.alive[1] / result.initial[1] : 0;
    c.fillStyle = '#ffffff22'; c.fillRect(60, 300, W - 120, 26);
    c.fillStyle = col.p; c.fillRect(60, 300, (W - 120) * ratio, 26);
    c.fillStyle = '#ffffff22'; c.fillRect(60, 350, W - 120, 26);
    c.fillStyle = col.e; c.fillRect(60, 350, (W - 120) * ratioE, 26);
    c.font = '18px sans-serif'; c.fillStyle = '#d8ccb4'; c.textAlign = 'left';
    c.fillText('我方存活 ' + Math.round(ratio * 100) + '%', 60, 292);
    c.fillText('敌方存活 ' + Math.round(ratioE * 100) + '%', 60, 342);

    // 不剧透阵型的抽象粒子图：随机点阵（按日期种子）
    let seed = 0; for (let i = 0; i < dateKey.length; i++) seed = (seed * 31 + dateKey.charCodeAt(i)) >>> 0;
    c.textAlign = 'center';
    for (let i = 0; i < 90; i++) {
      seed = (seed * 1103515245 + 12345) >>> 0;
      const x = 60 + (seed % (W - 120));
      seed = (seed * 1103515245 + 12345) >>> 0;
      const y = 410 + (seed % 200);
      const team = seed % 2;
      c.fillStyle = hexToRgba(team ? col.e : col.p, 0.75);
      c.beginPath(); c.arc(x, y, 3 + seed % 3, 0, Math.PI * 2); c.fill();
    }
    c.strokeStyle = hexToRgba(col.line || '#fff', 0.3); c.lineWidth = 1;
    c.beginPath(); c.moveTo(W / 2, 410); c.lineTo(W / 2, 610); c.stroke();

    // 一句话战评
    c.fillStyle = col.flag || '#d9a441'; c.font = 'bold 26px serif';
    c.fillText(reportVerdict(result, stars), W / 2, 675);
    c.fillStyle = '#a8987c'; c.font = '16px sans-serif';
    c.fillText('连胜 🔥 ' + (state.streak || 0) + ' · 用时 ' + Math.floor(result.time) + ' 秒', W / 2, 720);
    c.font = '15px sans-serif';
    c.fillText('同一天全服同题 · 扫码不含阵型情报', W / 2, 765);
  }

  function winText(result) { return result.winner === 0 ? '大 捷' : '败 北'; }

  function reportText(result, lv, stars) {
    const dateKey = lv && lv.isDaily ? new Date().toISOString().slice(0,10) : new Date().toLocaleDateString('zh-CN');
    return `【千古阵决胜】${dateKey} ${lv ? lv.name : '自由对局'} ${winText(result)} ${'★'.repeat(stars)}${'☆'.repeat(3-stars)}\n${reportVerdict(result, stars)}｜连胜🔥${state.streak || 0}\n同一天全服同题，来试试你的阵法？`;
  }

  function bindReport() {
    $('btn-report-save').onclick = () => {
      const a = document.createElement('a');
      a.download = '阵决胜战报.png';
      a.href = $('report-canvas').toDataURL('image/png');
      a.click();
      $('report-hint').textContent = '已保存，可发到微信/朋友圈';
    };
    $('btn-report-copy').onclick = async () => {
      const text = reportText(state.resultData, state.currentLevel, state.resultStars || 0);
      try {
        await navigator.clipboard.writeText(text);
        $('report-hint').textContent = '文案已复制，可粘贴分享';
      } catch (e) {
        modal('分享文案', text.replace(/\n/g, '<br>'));
      }
    };
  }

  // ==================== 兵谱 ====================
  function bindCodex() {
    $('codex-tabs').querySelectorAll('button').forEach(b => b.onclick = () => {
      $('codex-tabs').querySelectorAll('button').forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      renderCodex(b.dataset.tab);
    });
  }

  function renderCodex(tab) {
    const list = $('codex-list');
    list.innerHTML = '';
    if (tab === 'formation') {
      D.FORMATION_KEYS.forEach(k => {
        const f = D.FORMATIONS[k];
        list.appendChild(codexCard(f.name,
          '特点：' + f.desc,
          `推荐兵种：${f.counter} ｜ 弱点：${f.weak}`,
          f.pros, f.cons, `破阵口诀：${f.codex}`, [f.short, '完整度决定威力']));
      });
    } else if (tab === 'unit') {
      D.UNIT_KEYS.forEach(k => {
        const t = D.UNIT_TYPES[k];
        const strong = Object.entries(D.COUNTERS).filter(([a, m]) => m[k] && m[k] > 1).map(([a]) => D.UNIT_TYPES[a].name);
        const weak = Object.entries(D.COUNTERS[k] || {}).filter(([d, m]) => m > 1).map(([d]) => D.UNIT_TYPES[d].name);
        list.appendChild(codexCard(t.icon + ' ' + t.name, t.desc,
          `生命 ${t.hp} · 攻击 ${t.atk} · 速度 ${t.speed} · 射程 ${t.range === 0.9 ? '近战' : t.range + '格'} · 预算 ${t.cost} 点`,
          [`克制：${strong.join('、') || '无'}`, `定位：${t.desc}`],
          [`被克：${weak.join('、') || '无'}`, t.type === 'archer' ? '被近身后攻击降低' : '注意阵型保护'],
          '战场口诀：认清克制，比拼人数更比拼站位。', [t.name]));
      });
    } else {
      D.FLAG_KEYS.forEach(k => {
        const f = D.FLAGS[k];
        list.appendChild(codexCard(f.icon + ' ' + f.name + `（${f.hp}血）`, f.effect, f.desc,
          [f.required ? '必带阵旗' : '可带','光环 ' + (f.radius || 0) + ' 格'],
          [f.type === 'commander' ? '倒下全军混乱' : '倒下阵法效果减弱', '占领需持续3秒'],
          '护旗口诀：旗在阵在，旗折阵乱。', [f.name]));
      });
    }
  }

  function codexCard(title, quote, row, pros, cons, verse, tags) {
    const div = document.createElement('div');
    div.className = 'codex-card';
    div.innerHTML = `<h4>${title}</h4><div class="quote">${quote}</div><div class="row">${row}</div>
      <div class="row">${pros.map(p => '✔ ' + p).join('　')}</div>
      <div class="row">${cons.map(c => '✘ ' + c).join('　')}</div>
      <div class="quote">${verse}</div>
      <div class="tags">${(tags || []).map(t => '<span class="tag">' + t + '</span>').join('')}</div>
      <div class="quote" style="font-size:11px;color:#8a7a64">历史灵感为游戏化演绎，非史实复原。</div>`;
    return div;
  }

  // ==================== 外观 ====================
  function buildThemeSeg() {
    const seg = $('theme-seg');
    seg.innerHTML = '';
    const totalStars = Object.values(state.progress.stars || {}).reduce((a, b) => a + b, 0);
    Object.keys(D.THEMES).forEach(k => {
      const need = (D.THEME_UNLOCK && D.THEME_UNLOCK[k]) || 0;
      const locked = totalStars < need;
      const b = document.createElement('button');
      b.className = 'seg-btn' + (k === state.theme ? ' active' : '') + (locked ? ' theme-node locked' : '');
      b.dataset.value = k;
      b.innerHTML = D.THEMES[k].name + (locked ? `<span class="tn-lock">需 ${need} 星</span>` : '');
      b.onclick = () => {
        if (locked) { modal('皮肤未解锁', `累计 ${need} 颗星可解锁「${D.THEMES[k].name}」。当前 ${totalStars} 星。`); return; }
        state.theme = k; state.colors = defaultColors();
        LS.set('theme', k); LS.set('colors', null);
        seg.querySelectorAll('.seg-btn').forEach(x => x.classList.remove('active'));
        b.classList.add('active');
        applyColorblind(); renderAppearance();
      };
      seg.appendChild(b);
    });
  }

  function bindAppearance() {
    $('btn-color-reset').onclick = () => {
      state.colors = defaultColors(); LS.set('colors', null);
      applyColorblind(); renderAppearance();
    };
    $('btn-color-random').onclick = () => {
      Object.keys(state.colors).forEach(k => {
        if (['bg','ground'].includes(k)) return;
        state.colors[k] = '#' + Math.floor(Math.random() * 0xffffff).toString(16).padStart(6,'0');
      });
      LS.set('colors', state.colors); renderAppearance();
    };
    $('btn-color-export').onclick = () => {
      const code = btoa(unescape(encodeURIComponent(JSON.stringify(state.colors))));
      const box = $('color-code'); box.style.display = 'block'; box.textContent = code;
      modal('配色代码', '复制以下代码保存：<br><br><span style="font-size:10px;word-break:break-all">' + code + '</span>');
    };
    $('btn-color-import').onclick = () => {
      const code = prompt('粘贴配色代码：');
      if (!code) return;
      try {
        const obj = JSON.parse(decodeURIComponent(escape(atob(code.trim()))));
        Object.keys(obj).forEach(k => { if (k in state.colors) state.colors[k] = obj[k]; });
        LS.set('colors', state.colors); renderAppearance();
      } catch (e) { modal('导入失败', '配色代码格式不正确。'); }
    };
    $('chk-colorblind').checked = state.colorblind;
    $('chk-colorblind').onchange = e => {
      state.colorblind = e.target.checked; LS.set('colorblind', state.colorblind);
      if (state.colorblind) applyColorblind(); else state.colors = defaultColors();
      renderAppearance();
    };
    $('chk-lowperf').checked = state.lowPerf;
    $('chk-lowperf').onchange = e => {
      state.lowPerf = e.target.checked; LS.set('lowperf', state.lowPerf);
      if (state.renderer) state.renderer.lowPerf = state.lowPerf;
    };
    const audioChk = $('chk-audio');
    if (audioChk) {
      audioChk.checked = !!(A && A.isEnabled());
      audioChk.onchange = e => { if (A) A.setEnabled(e.target.checked); state.audioOn = e.target.checked; };
    }
  }

  function renderAppearance() {
    buildThemeSeg();
    const grid = $('color-grid');
    grid.innerHTML = '';
    Object.keys(D.COLOR_LABELS).forEach(k => {
      const item = document.createElement('div');
      item.className = 'color-item';
      item.innerHTML = `<span>${D.COLOR_LABELS[k]}</span>`;
      const inp = document.createElement('input');
      inp.type = 'color'; inp.value = /^#[0-9a-f]{6}$/i.test(state.colors[k]) ? state.colors[k] : '#888888';
      inp.oninput = () => {
        state.colors[k] = inp.value;
        LS.set('colors', state.colors);
        drawPreview();
      };
      item.appendChild(inp);
      grid.appendChild(item);
    });
    drawPreview();
  }

  function drawPreview() {
    const cv = $('preview-canvas');
    const ctx = cv.getContext('2d');
    const col = state.colors;
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = col.bg; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = col.ground; ctx.fillRect(0, cv.height * 0.15, cv.width, cv.height * 0.7);
    // 8人演示小队
    for (let team = 0; team < 2; team++) {
      for (let i = 0; i < 8; i++) {
        const x = team === 0 ? 60 + i * 8 : cv.width - 60 - i * 8;
        const y = cv.height / 2 + Math.sin(i * 1.1) * 25;
        const type = D.UNIT_KEYS[i % 5];
        ctx.fillStyle = col[type];
        ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = team === 0 ? col.p : col.e; ctx.lineWidth = 2; ctx.stroke();
      }
    }
    ctx.fillStyle = col.line; ctx.strokeStyle = col.line; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(120, cv.height/2); ctx.lineTo(cv.width - 120, cv.height/2); ctx.stroke();
    ctx.fillStyle = col.flag; ctx.fillRect(cv.width/2 - 15, 40, 30, 30);
    ctx.fillStyle = '#000'; ctx.font = '20px serif'; ctx.textAlign = 'center'; ctx.fillText('旗', cv.width/2, 63);
    ctx.strokeStyle = col.attack; ctx.beginPath(); ctx.moveTo(cv.width/2, 90); ctx.lineTo(cv.width/2, 130); ctx.stroke();
  }

  // ==================== 战绩 ====================
  function bindResultRecords() {}
  function renderRecords() {
    const list = $('records-list');
    const records = LS.get('records', []);
    if (!records.length) { list.innerHTML = '<div class="empty-tip">暂无战绩，去打一局吧</div>'; return; }
    list.innerHTML = records.map((r, i) => `
      <div class="record-item">
        <div class="r-head"><span>${r.date} · ${r.level || (r.mode === 'auto' ? '自动战' : r.mode === 'turn' ? '回合战' : '沙盒')}</span>
        <span class="${r.win ? 'win' : 'lose'}">${r.win ? '★'.repeat(r.stars || 1) : '败'}</span></div>
        <div>我方 ${D.FORMATIONS[Object.keys(D.FORMATIONS).find(k => D.FORMATIONS[k].name === r.formation) || 'sancai'].short} vs 敌方 ${D.FORMATIONS[Object.keys(D.FORMATIONS).find(k => D.FORMATIONS[k].name === r.enemyFormation) || 'sancai'].short}</div>
        <div>投入 ${r.initial[0]} : ${r.initial[1]} · 剩余 ${r.pAlive} : ${r.eAlive}</div>
      </div>`).join('');
  }
  function clearRecords() {}

  document.addEventListener('DOMContentLoaded', () => {
    init();
    $('btn-clear-records').onclick = () => {
      modal('清空战绩', '确定删除所有本地战绩记录？', [
        { label:'取消' },
        { label:'确定', primary:true, onClick:() => { LS.set('records', []); renderRecords(); } }
      ]);
    };
    window.addEventListener('resize', () => {
      if (state.renderer) state.renderer.resize();
    });
    // 回放播放循环
    (function replayLoop(t) {
      if (state.replay.playing && state.screen === 'result') {
        const snaps = state.resultData && state.resultData.snapshots;
        if (snaps && snaps.length) {
          state.replay.timer = (state.replay.timer || 0) + 0.03;
          if (state.replay.timer >= 0.5) {
            state.replay.timer = 0;
            state.replay.index = (state.replay.index + 1) % snaps.length;
            $('replay-slider').value = state.replay.index;
            drawReplay();
          }
        }
      }
      requestAnimationFrame(replayLoop);
    })();
  });
  window.GameAppBridge = { getState: () => state };
})();
