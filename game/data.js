/* 千古阵决胜 - 游戏数据层 */
(function (global) {
  'use strict';

  // ==================== 兵种 ====================
  const UNIT_TYPES = {
    infantry: { id:'infantry', name:'步兵', icon:'盾', hp:120, atk:12, speed:1.0, range:0.9, cost:1, shape:'circle', desc:'防守占线，克制弓兵' },
    spear:    { id:'spear',    name:'枪兵', icon:'枪', hp:130, atk:10, speed:0.9, range:1.0, cost:1, shape:'diamond', desc:'正面拒马，克制骑兵' },
    cavalry:  { id:'cavalry',  name:'骑兵', icon:'骑', hp:140, atk:18, speed:1.65, range:0.9, cost:2, shape:'triangle', desc:'冲锋斩旗，克制步兵' },
    archer:   { id:'archer',   name:'弓兵', icon:'弓', hp:75,  atk:13, speed:0.85, range:4.2, cost:1.2, shape:'square', desc:'远程消耗，克制枪兵' },
    strategist:{id:'strategist',name:'策士',icon:'策',hp:80,  atk:8,  speed:0.8, range:3.5, cost:3, shape:'hex', desc:'法术增益，维持奇阵' }
  };
  const UNIT_KEYS = Object.keys(UNIT_TYPES);

  // 克制倍率：attacker -> defender
  const COUNTERS = {
    cavalry:  { infantry:1.35, spear:0.85 },
    spear:    { cavalry:1.4 },
    infantry: { archer:1.3 },
    archer:   { spear:1.25, cavalry:0.9 },
    strategist:{}
  };
  const CHARGE_FIRST = 1.7;
  const SPEAR_REFLECT = 0.35; // 骑兵冲枪兵正面反冲伤害比例

  // ==================== 阵法 ====================
  const FORMATIONS = {
    changshe: {
      id:'changshe', name:'一字长蛇阵', short:'长蛇', color:'#6ab',
      buff:{ speed:0.10, target:'headTail' },
      desc:'横线展开，首尾机动，中段是七寸。',
      pros:['覆盖范围大','首尾速度 +10%','调动迅速'],
      cons:['中段受创易断为两截','怕集中突破'],
      counter:'步弓混合', weak:'中央节点', weakX:0.5, weakY:0.5,
      advice:'长蛇中段动摇，此处正是七寸！',
      codex:'一字排开如长蛇，首尾相顾在中节。',
      layout: (n, team) => lineLayout(n, team, 'horizontal')
    },
    erlong: {
      id:'erlong', name:'二龙出水阵', short:'二龙', color:'#4b8',
      buff:{ speed:0.15, target:'wings' },
      desc:'左右两路包抄，中央留缺口。',
      pros:['两翼速度 +15%','夹击伤害 +10%','侧翼包抄强'],
      cons:['中央空虚','主旗靠前易被直取'],
      counter:'骑步混编', weak:'中央缺口与两翼连接处', weakX:0.5, weakY:0.5,
      advice:'二龙中央空虚，直取阵心！',
      codex:'双龙出水分左右，中门大开诱敌来。',
      layout: (n, team) => twoWingsLayout(n, team)
    },
    sancai: {
      id:'sancai', name:'三才阵', short:'三才', color:'#d9a441',
      buff:{ defense:0.08, target:'all' },
      desc:'前中后三层，攻守平衡，新手最稳。',
      pros:['全军防御 +8%','攻守平衡','前中后呼应'],
      cons:['前排崩溃后后排暴露','缺乏爆发'],
      counter:'五兵均衡', weak:'前排中点', weakX:0.72, weakY:0.5,
      advice:'三才前排中点动摇，压上去！',
      codex:'天地人三才立，前拒中击后远谋。',
      layout: (n, team) => layerLayout(n, team, 3)
    },
    simen: {
      id:'simen', name:'四门兜底阵', short:'四门', color:'#5ac',
      buff:{ defenseCenter:0.15, speed:-0.10, target:'center' },
      desc:'四面围合护中央，防御极强。',
      pros:['中央减伤 15%','护旗拖延','防守稳固'],
      cons:['进攻速度 -10%','怕远程消耗'],
      counter:'步枪弓', weak:'任一门旗', weakX:0.5, weakY:0.5,
      advice:'四门阵门旗一倒，缺口即开！',
      codex:'四门兜底护中军，门破一处全局危。',
      layout: (n, team) => ringLayout(n, team, 4)
    },
    wuxing: {
      id:'wuxing', name:'五行阵', short:'五行', color:'#a5c',
      buff:{ heal:0.02, interval:8, target:'lowest' },
      desc:'五队梅花分布，循环增益，持续作战。',
      pros:['每8秒恢复最低生命友军','持续作战强','队形灵活'],
      cons:['展开慢','两队被分割则治疗中断'],
      counter:'策士中速部队', weak:'连接两队的枢纽', weakX:0.5, weakY:0.3,
      advice:'五行枢纽断开，治疗已止！',
      codex:'金木水火土相生，五队梅花续生机。',
      layout: (n, team) => plumLayout(n, team, 5)
    },
    bagua: {
      id:'bagua', name:'八卦阵', short:'八卦', color:'#b8f',
      buff:{ enemySlow:0.20, confuse:0.15, target:'inside' },
      desc:'环绕换位成八门，入阵敌军减速迷惑。',
      pros:['敌军入阵减速 20%','15% 概率迷失方向','保护后排'],
      cons:['需存活策士维持','变化旗倒则阵法失效'],
      counter:'策枪弓', weak:'中央策士与变化旗', weakX:0.5, weakY:0.5,
      advice:'八卦变化旗已倒，奇阵将散！',
      codex:'敌入休门缓其行，先斩变化后擒将。',
      layout: (n, team) => ringLayout(n, team, 8)
    },
    yanxing: {
      id:'yanxing', name:'雁行阵', short:'雁行', color:'#ec6',
      buff:{ range:0.12, volley:0.10, target:'archer' },
      desc:'弓兵斜线展开，远程爆发极强。',
      pros:['弓兵射程 +12%','齐射伤害 +10%','远程火力密集'],
      cons:['近战防御 -15%','怕骑兵绕后'],
      counter:'大量弓兵', weak:'两翼末端', weakX:0.5, weakY:0.85,
      advice:'雁行两翼末端暴露，绕后冲散！',
      codex:'雁行斜列如张弓，远射破阵近则危。',
      layout: (n, team) => lineLayout(n, team, 'diagonal')
    },
    zhui: {
      id:'zhui', name:'锥形阵', short:'锥形', color:'#e74',
      buff:{ charge:0.25, target:'tip' },
      desc:'骑兵集尖端冲锋，正面撕开，两翼薄弱。',
      pros:['尖端冲锋伤害 +25%','正面突破强','快速斩旗'],
      cons:['冲锋未破则受伤害 +15%','两侧薄弱'],
      counter:'骑兵突击', weak:'尖端后方连接处', weakX:0.65, weakY:0.5,
      advice:'锥形冲锋受挫，骑兵已陷包围！',
      codex:'锥锋直指破敌阵，一击不中反被围。',
      layout: (n, team) => wedgeLayout(n, team)
    }
  };
  const FORMATION_KEYS = Object.keys(FORMATIONS);

  // ---- 阵型坐标生成（返回归一化 0..1 坐标，team:0我方在左，1敌方在右）----
  function orient(x, team) { return team === 0 ? x : 1 - x; }

  function lineLayout(n, team, kind) {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0.5 : i / (n - 1);
      let x, y;
      if (kind === 'horizontal') { x = 0.28; y = 0.10 + 0.80 * t; }
      else { x = 0.18 + 0.45 * t; y = 0.10 + 0.80 * t; } // diagonal
      pts.push({ x: orient(x, team), y });
    }
    return pts;
  }
  function layerLayout(n, team, layers) {
    const pts = [];
    const per = Math.ceil(n / layers);
    for (let i = 0; i < n; i++) {
      const layer = Math.min(layers - 1, Math.floor(i / per));
      const idxInLayer = i % per;
      const countInLayer = Math.min(per, n - layer * per);
      const x = [0.68, 0.42, 0.18][layer] || 0.2;
      const y = 0.15 + 0.70 * (countInLayer === 1 ? 0.5 : idxInLayer / (countInLayer - 1));
      pts.push({ x: orient(x, team), y });
    }
    return pts;
  }
  function twoWingsLayout(n, team) {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const upper = i % 2 === 0;
      const k = Math.floor(i / 2);
      const per = Math.ceil(n / 2);
      const y = upper ? 0.12 + 0.36 * (per === 1 ? 0.5 : k / (per - 1))
                      : 0.88 - 0.36 * (per === 1 ? 0.5 : k / (per - 1));
      const x = 0.30 + 0.22 * (upper ? Math.sin(k * 0.6) : Math.sin(k * 0.6 + 1));
      pts.push({ x: orient(x, team), y });
    }
    return pts;
  }
  function ringLayout(n, team, sides) {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / Math.max(1, n)) * Math.PI * 2;
      const x = 0.42 + 0.24 * Math.cos(a);
      const y = 0.5 + 0.36 * Math.sin(a);
      pts.push({ x: orient(x, team), y });
    }
    return pts;
  }
  function plumLayout(n, team, clusters) {
    const pts = [];
    const cx = [0.28, 0.5, 0.72, 0.5, 0.28];
    const cy = [0.28, 0.18, 0.5, 0.82, 0.72];
    for (let i = 0; i < n; i++) {
      const c = i % clusters;
      const k = Math.floor(i / clusters);
      const per = Math.ceil(n / clusters);
      const a = (k / Math.max(1, per)) * Math.PI * 2;
      pts.push({
        x: orient(cx[c] + 0.07 * Math.cos(a), team),
        y: Math.max(0.05, Math.min(0.95, cy[c] + 0.07 * Math.sin(a)))
      });
    }
    return pts;
  }
  function wedgeLayout(n, team) {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const row = Math.floor(Math.sqrt(i));
      const idx = i - row * row;
      const x = 0.72 - 0.055 * row;
      const y = 0.5 + 0.045 * (idx - row);
      pts.push({ x: orient(x, team), y });
    }
    return pts;
  }

  const GRID_W = 24, GRID_H = 14;

  // 把阵法模板坐标按玩家拖放的小队位置做平移：
  // 每个小队占据模板中的一段，段中心对齐到小队放置点，因此阵型真实铺开且拖放仍生效。
  function resolvePositions(army, team) {
    if (!army) return [];
    const formation = FORMATIONS[army.formation] || FORMATIONS.sancai;
    const squads = army.squads || [];
    let total = 0;
    squads.forEach(s => { total += s.count; });
    const pts = formation.layout(total, team);
    const out = [];
    let idx = 0;
    squads.forEach(squad => {
      const n = Math.max(0, Math.floor(squad.count));
      const seg = pts.slice(idx, idx + n);
      let cx = 0, cy = 0;
      seg.forEach(p => { cx += p.x * GRID_W; cy += p.y * GRID_H; });
      cx /= Math.max(1, seg.length); cy /= Math.max(1, seg.length);
      const ox = (squad.x === undefined ? cx : squad.x) - cx;
      const oy = (squad.y === undefined ? cy : squad.y) - cy;
      seg.forEach(p => {
        out.push({
          x: Math.max(0.5, Math.min(GRID_W - 0.5, p.x * GRID_W + ox)),
          y: Math.max(0.5, Math.min(GRID_H - 0.5, p.y * GRID_H + oy)),
          type: squad.type
        });
      });
      idx += n;
    });
    return out;
  }

  // ==================== 阵旗 ====================
  const FLAGS = {
    commander: { id:'commander', name:'主将旗', icon:'将', hp:600, radius:5, effect:'全军攻击防御 +8%', desc:'必带。倒下全军混乱2秒，攻防 -15% 持续6秒。', required:true, unique:true },
    azure:     { id:'azure', name:'青龙旗', icon:'龙', hp:350, radius:4, effect:'左翼速度 +12%', desc:'左翼部队 faster，旗倒则加成消失。' },
    white:     { id:'white', name:'白虎旗', icon:'虎', hp:350, radius:4, effect:'右翼攻击 +12%', desc:'右翼部队攻击提升，旗倒则失效。' },
    vermilion: { id:'vermilion', name:'朱雀旗', icon:'雀', hp:350, radius:4, effect:'前军冲锋 +15%', desc:'前军冲锋伤害提升，旗倒则加成消失。' },
    black:     { id:'black', name:'玄武旗', icon:'武', hp:350, radius:4, effect:'后军受伤 -12%', desc:'后军更加坚固，旗倒则更易被突破。' },
    change:    { id:'change', name:'变化旗', icon:'变', hp:350, radius:3, effect:'换阵冷却 -30%', desc:'奇阵稳定性依赖此旗，倒下则换阵冷却恢复。' },
    decoy:     { id:'decoy', name:'诱敌旗', icon:'诱', hp:350, radius:0, effect:'制造6个幻影小队', desc:'幻影限时存在；若未被识破，诱敌部队获得一次暴击。' },
    supply:    { id:'supply', name:'补给旗', icon:'补', hp:350, radius:3.5, effect:'每3秒恢复少量生命', desc:'光环内友军周期性恢复，旗倒则停止。' }
  };
  const FLAG_KEYS = Object.keys(FLAGS);

  // ==================== 兵法卡 ====================
  const CARDS = {
    none: { name:'无', desc:'不携带兵法卡' },
    drum: { name:'擂鼓', desc:'首次冲锋伤害 +10%' },
    palisade: { name:'拒马', desc:'枪兵反骑伤害 +20%' },
    archery: { name:'神射', desc:'弓兵首次齐射射程 +1' },
    decoy: { name:'疑兵', desc:'开局生成两个短命幻影' },
    qimen: { name:'奇门', desc:'八卦阵换阵冷却再减 1 回合' }
  };

  // ==================== AI ====================
  const DIFFICULTIES = {
    recruit: { name:'新兵', evalInterval:2.5, mistake:0.3, vision:0.55, reserveSkill:0.3 },
    captain: { name:'校尉', evalInterval:1.8, mistake:0.12, vision:0.8, reserveSkill:0.7 },
    strategist:{ name:'军师', evalInterval:1.3, mistake:0.05, vision:1.0, reserveSkill:0.9 },
    ghost: { name:'鬼谋', evalInterval:1.0, mistake:0.02, vision:1.0, reserveSkill:1.0 }
  };
  const PERSONALITIES = {
    steady: { name:'稳守型', formations:['simen','sancai','wuxing'], reserve:0.3, aggro:0.6 },
    assault:{ name:'突袭型', formations:['zhui','erlong','changshe'], reserve:0.15, aggro:1.0 },
    trickster:{ name:'诡变型', formations:['bagua','wuxing','erlong'], reserve:0.25, aggro:0.8 }
  };
  const TERRAINS = {
    plain: { name:'平原', speed:1, range:1, cover:1 },
    mountain:{ name:'山地', speed:0.85, range:1, cover:1.1 },
    forest:{ name:'林地', speed:0.9, range:0.85, cover:0.9 },
    river:{ name:'河谷', speed:0.8, range:1.05, cover:1 }
  };

  // ==================== 默认主题配色 ====================
  const THEMES = {
    ink: { name:'水墨山河', colors:{ p:'#4a5a68', e:'#8a3a32', infantry:'#c9c0ae', spear:'#9fb0a0', cavalry:'#8a9ab0', archer:'#b0a080', strategist:'#a080b0', flag:'#d9a441', line:'#cfd8e0', attack:'#ffe8b0', charge:'#ffb060', heal:'#80d0a0', break:'#e05040', rout:'#888', bg:'#2c2823', ground:'#3a342b' } },
    three: { name:'三国烽火', colors:{ p:'#d84a32', e:'#4a8ad8', infantry:'#e0c88a', spear:'#d8b060', cavalry:'#e88a4a', archer:'#c8d88a', strategist:'#b090e0', flag:'#ffd060', line:'#ffe0a0', attack:'#fff0c0', charge:'#ff9a40', heal:'#80e0a0', break:'#ff5040', rout:'#999', bg:'#201a14', ground:'#3a2c1e' } },
    galaxy:{ name:'星河玄阵', colors:{ p:'#a060e0', e:'#40c0d0', infantry:'#c0b0e8', spear:'#8070d0', cavalry:'#e0a0ff', archer:'#80d8e8', strategist:'#f0d060', flag:'#ffe080', line:'#b0a0ff', attack:'#ffffff', charge:'#ff80ff', heal:'#80ffd0', break:'#ff4080', rout:'#666', bg:'#141024', ground:'#201a38' } },
    sand:{ name:'铁血黄沙', colors:{ p:'#c8a040', e:'#a04030', infantry:'#d8c090', spear:'#b0a070', cavalry:'#e0b050', archer:'#a8b070', strategist:'#9080c0', flag:'#f0d080', line:'#e0c8a0', attack:'#ffe0a0', charge:'#ff9040', heal:'#80c090', break:'#e04030', rout:'#777', bg:'#2a2018', ground:'#4a3824' } },
    cyber:{ name:'霓虹赛博古阵', colors:{ p:'#20e0b0', e:'#ff40c0', infantry:'#70ffe0', spear:'#20a0ff', cavalry:'#ff60e0', archer:'#80ff60', strategist:'#ffd040', flag:'#ffffff', line:'#00ffcc', attack:'#ffffff', charge:'#ff40ff', heal:'#40ff80', break:'#ff3060', rout:'#556', bg:'#0a1018', ground:'#102028' } }
  };

  const COLOR_LABELS = {
    p:'我方主色', e:'敌方主色', infantry:'步兵', spear:'枪兵', cavalry:'骑兵', archer:'弓兵', strategist:'策士',
    flag:'阵旗', line:'阵法连线', attack:'攻击', charge:'冲锋', heal:'治疗', break:'破阵', rout:'溃散', bg:'背景', ground:'地面'
  };

  // 主题皮肤按累计星数解锁（纯外观，不带数值）
  const THEME_UNLOCK = { ink:0, three:0, galaxy:6, sand:12, cyber:20 };

  global.GameData = {
    UNIT_TYPES, UNIT_KEYS, COUNTERS, CHARGE_FIRST, SPEAR_REFLECT,
    FORMATIONS, FORMATION_KEYS, FLAGS, FLAG_KEYS, CARDS,
    DIFFICULTIES, PERSONALITIES, TERRAINS, THEMES, THEME_UNLOCK, COLOR_LABELS,
    GRID_W, GRID_H, resolvePositions
  };
})(window);
