/* 千古阵决胜 - 闯关数据层 */
(function (global) {
  'use strict';

  // 每关只多一个新变量；unlock 决定 UI 逐步亮起的内容
  const LEVELS = [
    {
      id: 1, name: '长蛇初阵', chapter: '初入沙盘',
      story: '敌军散兵列成一线。用步兵长蛇阵压过去，稳稳赢下第一局。',
      newThing: '步兵 + 一字长蛇阵',
      unlock: { units:['infantry'], formations:['changshe'], flags:[], feature:'base', label:'兵力细调' },
      player: { counts:{ infantry:12 }, formation:'changshe', flags:[], reserve:0 },
      enemy:  { counts:{ infantry:8 },  formation:'changshe', flags:[], reserve:0 },
      difficulty:'recruit', personality:'steady', terrain:'plain', mode:'auto',
      coach: ['这是你的 12 名步兵，已排成一字长蛇阵。','直接点「开战」，看粒子士兵如何自动冲锋。'],
      hint: '数量占优，直推即可获胜。',
      stars: { two:{ aliveRatio:0.7 }, three:{ aliveRatio:0.85, time:20 } },
      failTip: '兵力占优却输了？试试把阵法换成三才，前排更稳。'
    },
    {
      id: 2, name: '弓手登场', chapter: '初入沙盘',
      story: '后方加入 4 名弓兵。远程消耗后再接战， losses 更小。',
      newThing: '弓兵（远程消耗）',
      unlock: { units:['infantry','archer'], formations:['changshe'], flags:[], feature:'troops', label:'兵种配比' },
      player: { counts:{ infantry:10, archer:4 }, formation:'changshe', flags:[], reserve:0 },
      enemy:  { counts:{ infantry:11 }, formation:'changshe', flags:[], reserve:0 },
      difficulty:'recruit', personality:'steady', terrain:'plain', mode:'auto',
      coach: ['新单位：弓兵。射程 4.2 格，站在后排自动齐射。','注意：弓兵被近身后攻击降低，别让它冲太前。'],
      hint: '让弓兵留在后排，步兵顶在前面。',
      stars: { two:{ aliveRatio:0.65 }, three:{ aliveRatio:0.8, time:22 } },
      failTip: '弓兵太靠前了。布阵时把它拖到队伍最后。'
    },
    {
      id: 3, name: '锥形破线', chapter: '初入沙盘',
      story: '解锁锥形阵。尖锐队形正面撕开敌阵，但要小心两翼。',
      newThing: '锥形阵（突击）',
      unlock: { units:['infantry','archer'], formations:['changshe','zhui'], flags:[], feature:'formation2', label:'阵法二选一' },
      player: { counts:{ infantry:12, archer:4 }, formation:'zhui', flags:[], reserve:0 },
      enemy:  { counts:{ infantry:12, archer:3 }, formation:'changshe', flags:[], reserve:0 },
      difficulty:'recruit', personality:'steady', terrain:'plain', mode:'auto',
      coach: ['锥形阵把兵力集中在尖端，正面突破力强。','但冲锋若没撕开，两翼会暴露——别硬顶太久。'],
      hint: '锥形阵适合正面硬冲，一击不中就撤。',
      stars: { two:{ aliveRatio:0.6 }, three:{ aliveRatio:0.75, time:20 } },
      failTip: '锥形冲锋受挫后很脆弱，换回长蛇阵稳扎稳打。'
    },
    {
      id: 4, name: '铁骑疾驰', chapter: '锋芒初露',
      story: '骑兵加入。速度极快，优先寻找敌方弓兵与薄弱处。',
      newThing: '骑兵（冲锋斩旗）',
      unlock: { units:['infantry','archer','cavalry'], formations:['changshe','zhui'], flags:[], feature:'ratio', label:'自由配比' },
      player: { counts:{ infantry:10, archer:4, cavalry:3 }, formation:'zhui', flags:[], reserve:0 },
      enemy:  { counts:{ infantry:12, archer:4 }, formation:'changshe', flags:[], reserve:0 },
      difficulty:'captain', personality:'assault', terrain:'plain', mode:'auto',
      coach: ['骑兵速度 1.65，冲锋首击伤害 1.7 倍。','它会自己去找敌方弓兵——这就是「骑克步」的威力。'],
      hint: '骑兵绕后打弓兵，步兵正面推进。',
      stars: { two:{ aliveRatio:0.6 }, three:{ aliveRatio:0.72, time:25 } },
      failTip: '骑兵别单独深入，配 2 名步兵跟上。'
    },
    {
      id: 5, name: '将旗立在', chapter: '锋芒初露',
      story: '主将旗登场。全军攻防 +8%，但倒下会全军混乱。',
      newThing: '主将旗（必带）',
      unlock: { units:['infantry','archer','cavalry'], formations:['changshe','zhui','sancai'], flags:['commander'], feature:'flags', label:'阵旗布置' },
      player: { counts:{ infantry:14, archer:5, cavalry:3 }, formation:'sancai', flags:['commander'], reserve:0 },
      enemy:  { counts:{ infantry:14, archer:4 }, formation:'sancai', flags:['commander'], reserve:0 },
      difficulty:'captain', personality:'steady', terrain:'plain', mode:'auto',
      coach: ['主将旗全军攻防 +8%，放在核心但别太靠前。','旗倒会混乱 2 秒——守旗就是守胜势。'],
      hint: '把主将旗放在阵法中央偏后。',
      stars: { two:{ aliveRatio:0.55, flagIntact:true }, three:{ aliveRatio:0.7, flagIntact:true } },
      failTip: '主将旗太靠前被斩了。把它拖到阵型中心。'
    },
    {
      id: 6, name: '七寸之危', chapter: '锋芒初露',
      story: '敌人学会破阵：专挑你的红色弱点区域猛攻。',
      newThing: '敌人破阵（弱点突破）',
      unlock: { units:['infantry','archer','cavalry'], formations:['changshe','zhui','sancai'], flags:['commander'], feature:'switch', label:'战中换阵' },
      player: { counts:{ infantry:16, archer:6, cavalry:3 }, formation:'changshe', flags:['commander'], reserve:0 },
      enemy:  { counts:{ infantry:15, archer:5, cavalry:3 }, formation:'zhui', flags:['commander'], reserve:0 },
      difficulty:'captain', personality:'assault', terrain:'plain', mode:'auto', enemyBreak:true,
      coach: ['看到红色弱点圈了吗？敌人也会盯着它打。','战中可以用「换阵」躲开弱点——你有 3 次将令。'],
      hint: '弱点被打时立刻换阵，躲开锋芒。',
      stars: { two:{ aliveRatio:0.5 }, three:{ aliveRatio:0.65, time:30 } },
      failTip: '长蛇中段是七寸。换三才阵，把弱点藏起来。'
    },
    {
      id: 7, name: '拒马八卦', chapter: '阵法精研',
      story: '枪兵与八卦阵解锁。枪克骑，八卦困敌于阵中。',
      newThing: '枪兵 + 八卦阵',
      unlock: { units:['infantry','spear','archer','cavalry'], formations:['changshe','zhui','sancai','bagua'], flags:['commander'], feature:'color', label:'粒子调色' },
      player: { counts:{ infantry:12, spear:6, archer:6 }, formation:'bagua', flags:['commander'], reserve:0 },
      enemy:  { counts:{ infantry:10, cavalry:8, archer:4 }, formation:'zhui', flags:['commander'], reserve:0 },
      difficulty:'captain', personality:'assault', terrain:'plain', mode:'auto',
      coach: ['枪兵对骑兵 1.4 倍伤害，还能反冲。','八卦阵让入阵敌军减速 20%，但要有策士维持——本关先体验阵型。'],
      hint: '枪兵前置，等骑兵撞上来。',
      stars: { two:{ aliveRatio:0.5 }, three:{ aliveRatio:0.65, time:32 } },
      failTip: '敌方骑兵多，把枪兵摆在最前面拒马。'
    },
    {
      id: 8, name: '变化无常', chapter: '阵法精研',
      story: '变化旗解锁。可带两面旗，战中换阵冷却更短。',
      newThing: '变化旗 + 双阵切换',
      unlock: { units:['infantry','spear','archer','cavalry'], formations:['changshe','zhui','sancai','bagua','wuxing'], flags:['commander','change'], feature:'theme', label:'主题切换' },
      player: { counts:{ infantry:14, spear:5, archer:6, cavalry:3 }, formation:'bagua', flags:['commander','change'], reserve:0 },
      enemy:  { counts:{ infantry:14, spear:4, archer:6, cavalry:4 }, formation:'wuxing', flags:['commander'], reserve:0 },
      difficulty:'strategist', personality:'trickster', terrain:'plain', mode:'auto',
      coach: ['变化旗降低换阵冷却，还能稳定奇阵。','试试开局八卦困敌，再换三才稳住。'],
      hint: '双阵轮换：八卦困敌 → 三才固守。',
      stars: { two:{ aliveRatio:0.5 }, three:{ aliveRatio:0.62, time:35 } },
      failTip: '变化旗别丢，丢了八卦阵会失效。'
    },
    {
      id: 9, name: '夺旗诡谋', chapter: '名将试炼',
      story: '敌军军师会用诱敌旗与幻影，并伺机夺你的旗。',
      newThing: '高级 AI 夺旗 + 诱敌旗',
      unlock: { units:['infantry','spear','archer','cavalry','strategist'], formations:['changshe','zhui','sancai','bagua','wuxing','erlong'], flags:['commander','change','azure'], feature:'reserve', label:'预备队' },
      player: { counts:{ infantry:16, spear:6, archer:8, cavalry:4, strategist:1 }, formation:'sancai', flags:['commander','azure'], reserve:0.15 },
      enemy:  { counts:{ infantry:16, spear:5, archer:7, cavalry:5, strategist:2 }, formation:'erlong', flags:['commander','decoy'], reserve:0.15 },
      difficulty:'strategist', personality:'trickster', terrain:'plain', mode:'auto',
      coach: ['敌军有诱敌旗，会生成幻影——别被假目标骗了。','它还会夺旗。留一支预备队回援。'],
      hint: '守住主旗，别被幻影牵着走。',
      stars: { two:{ aliveRatio:0.45 }, three:{ aliveRatio:0.58, flagIntact:true } },
      failTip: '主旗被夺了。带青龙旗守左翼，并留预备队。'
    },
    {
      id: 10, name: '山河不论', chapter: '名将试炼',
      story: '地形与天气加入。河谷减速、林地遮射，看天时用兵。',
      newThing: '地形 + 天气',
      unlock: { units:['infantry','spear','archer','cavalry','strategist'], formations:null, flags:null, feature:'all', label:'全部开放' },
      player: { counts:{ infantry:18, spear:7, archer:9, cavalry:5, strategist:2 }, formation:'sancai', flags:['commander','azure','white'], reserve:0.2 },
      enemy:  { counts:{ infantry:18, spear:6, archer:8, cavalry:6, strategist:2 }, formation:'bagua', flags:['commander','change'], reserve:0.2 },
      difficulty:'ghost', personality:'trickster', terrain:'river', mode:'auto',
      coach: ['河谷减速，骑兵冲锋会打折扣。','最后一关了：用你学过的一切——克制、护旗、破阵。'],
      hint: '河谷利防守，别急着骑兵冲锋。',
      stars: { two:{ aliveRatio:0.4 }, three:{ aliveRatio:0.55, time:60 } },
      failTip: '河谷地形骑兵吃亏，换三才阵稳步推进。'
    },
    {
      id: 11, name: '烈焰林地', chapter: '计策初探',
      story: '林中敌营相连。火攻点燃草木，林地火势加倍。',
      newThing: '计策牌 · 火攻',
      unlock: { units:null, formations:null, flags:null, feature:'fire', label:'计策牌' },
      player: { counts:{ infantry:16, spear:5, archer:6, cavalry:3 }, formation:'sancai', flags:['commander'], reserve:0.1 },
      enemy:  { counts:{ infantry:16, spear:5, archer:7, cavalry:4 }, formation:'bagua', flags:['commander'], reserve:0.1 },
      difficulty:'strategist', personality:'assault', terrain:'forest', mode:'auto', strategies:['fire'],
      coach: ['新变量：计策牌。每关最多带 3 张，本关只给你「火攻」。','布阵时选好火攻，开战后点「火攻」按钮点燃敌阵——林地火势翻倍。'],
      hint: '林地火攻最烈，瞄准敌阵密集处。',
      stars: { two:{ aliveRatio:0.5 }, three:{ aliveRatio:0.65, time:45 } },
      failTip: '火攻别乱放，等敌军聚拢再点按钮。'
    },
    {
      id: 12, name: '草莽伏兵', chapter: '计策初探',
      story: '草深没膝。藏起一队精锐，等敌骑靠近再杀出。',
      newThing: '计策牌 · 伏兵',
      unlock: { units:null, formations:null, flags:null, feature:'ambush', label:'伏兵' },
      player: { counts:{ infantry:14, spear:6, archer:6, cavalry:5 }, formation:'zhui', flags:['commander'], reserve:0.1 },
      enemy:  { counts:{ infantry:15, spear:5, archer:6, cavalry:5 }, formation:'changshe', flags:['commander'], reserve:0.1 },
      difficulty:'strategist', personality:'assault', terrain:'forest', mode:'auto', strategies:['fire','ambush'],
      coach: ['新变量：伏兵。最大一队会隐匿，接近敌军时现身，首击 1.8 倍。','敌军不会主动打隐藏单位——把伏兵留到敌骑冲阵时用。'],
      hint: '伏兵配火攻，先烧后伏。',
      stars: { two:{ aliveRatio:0.5 }, three:{ aliveRatio:0.62, time:45 } },
      failTip: '伏兵别提前暴露，等敌人走到三格内。'
    },
    {
      id: 13, name: '虚张声势', chapter: '计策初探',
      story: '以寡示众。疑兵幻影会让敌军判断失误。',
      newThing: '计策牌 · 疑兵',
      unlock: { units:null, formations:null, flags:null, feature:'bluff', label:'疑兵' },
      player: { counts:{ infantry:16, spear:6, archer:7, cavalry:4 }, formation:'wuxing', flags:['commander','change'], reserve:0.15 },
      enemy:  { counts:{ infantry:18, spear:6, archer:8, cavalry:5 }, formation:'bagua', flags:['commander'], reserve:0.15 },
      difficulty:'strategist', personality:'trickster', terrain:'plain', mode:'auto', strategies:['fire','ambush','bluff'],
      coach: ['新变量：疑兵。两组幻影会吸引敌军火力。','三张牌都可用了——阵法 + 计策才是完整流派。'],
      hint: '疑兵开局放，趁敌军转向时突袭。',
      stars: { two:{ aliveRatio:0.48 }, three:{ aliveRatio:0.6, time:50 } },
      failTip: '疑兵只有一次，配合换阵才能拖住敌人。'
    },
    {
      id: 14, name: '军心如虹', chapter: '军心试炼',
      story: '山地险峻。连斩涨士气，被围则军心溃散。',
      newThing: '士气与军心',
      unlock: { units:null, formations:null, flags:null, feature:'morale', label:'士气条' },
      player: { counts:{ infantry:18, spear:7, archer:8, cavalry:5 }, formation:'sancai', flags:['commander','azure'], reserve:0.15 },
      enemy:  { counts:{ infantry:19, spear:7, archer:9, cavalry:6 }, formation:'erlong', flags:['commander'], reserve:0.15 },
      difficulty:'ghost', personality:'assault', terrain:'mountain', mode:'auto', morale:true, strategies:['fire','ambush','bluff'],
      coach: ['新变量：士气。连斩与斩旗让士气如虹，全军伤害提升。','被三人包围、主旗受创会掉士气；归零就会溃逃直接判负。'],
      hint: '别让小队被围，连斩才能滚雪球。',
      stars: { two:{ aliveRatio:0.45 }, three:{ aliveRatio:0.58, time:55 } },
      failTip: '士气崩了就输了。用将令固守拉开包围。'
    },
    {
      id: 15, name: '重甲象阵', chapter: '军心试炼',
      story: '兵种进阶解锁。重甲、轻骑、弩兵各改克制关系。',
      newThing: '兵种进阶树',
      unlock: { units:null, formations:null, flags:null, feature:'tiers', label:'兵种进阶' },
      player: { counts:{ infantry:20, spear:8, archer:9, cavalry:6, strategist:1 }, formation:'bagua', flags:['commander','white'], reserve:0.2,
        tiers:{ infantry:'heavy', cavalry:'light', archer:'crossbow' } },
      enemy:  { counts:{ infantry:20, spear:8, archer:10, cavalry:7, strategist:1 }, formation:'wuxing', flags:['commander','change'], reserve:0.2,
        tiers:{ infantry:'rattan', cavalry:'elephant', archer:'fire' } },
      difficulty:'ghost', personality:'trickster', terrain:'plain', mode:'auto', morale:true, strategies:['fire','ambush','bluff'],
      coach: ['新变量：兵种进阶。重甲抗骑、轻骑扰弓、弩兵克骑。','敌方藤甲畏火、象兵踏步——火攻 + 弩兵是正解。'],
      hint: '看敌方进阶再选己方进阶，克制会重写。',
      stars: { two:{ aliveRatio:0.42 }, three:{ aliveRatio:0.55, time:60 } },
      failTip: '藤甲怕火，象兵怕枪；换进阶再打。'
    }
  ];

  // 逐步解锁的 UI 能力（由已通关关卡数推导）
  const UNLOCK_ORDER = [
    { at:1,  key:'base',       name:'兵力（默认给好）' },
    { at:2,  key:'troops',     name:'兵力细调' },
    { at:3,  key:'formation2', name:'兵种配比' },
    { at:4,  key:'ratio',      name:'阵旗布置' },
    { at:5,  key:'flags',      name:'战中变阵' },
    { at:6,  key:'switch',     name:'粒子调色' },
    { at:7,  key:'color',      name:'主题切换' },
    { at:8,  key:'theme',      name:'预备队' },
    { at:9,  key:'reserve',    name:'高级设置' },
    { at:10, key:'all',        name:'全部开放' },
    { at:11, key:'fire',       name:'计策牌 · 火攻' },
    { at:12, key:'ambush',     name:'计策牌 · 伏兵' },
    { at:13, key:'bluff',      name:'计策牌 · 疑兵' },
    { at:14, key:'morale',     name:'士气与军心' },
    { at:15, key:'tiers',      name:'兵种进阶树' }
  ];

  function unlockedFeatures(clearedCount) {
    const set = {};
    UNLOCK_ORDER.forEach(u => { if (clearedCount + 1 >= u.at) set[u.key] = true; });
    return set;
  }

  function levelById(id) { return LEVELS.find(l => l.id === id) || LEVELS[0]; }

  function makeConfig(level, overrides) {
    const l = Object.assign({}, level, overrides || {});
    return {
      mode: l.mode || 'auto',
      player: JSON.parse(JSON.stringify(l.player)),
      enemy: JSON.parse(JSON.stringify(l.enemy)),
      terrain: l.terrain, difficulty: l.difficulty, personality: l.personality,
      card: l.card || 'none', defaultSpeed: 1,
      strategies: (l.strategies || []).slice(), morale: !!l.morale, deception: l.deception || '',
      levelId: l.id, enemyBreak: !!l.enemyBreak
    };
  }

  function evaluateStars(level, result) {
    let stars = 1;
    if (result.winner !== 0) return 0;
    const ratio = result.initial[0] > 0 ? result.alive[0] / result.initial[0] : 0;
    const s = level.stars || {};
    if (s.two && ratio >= (s.two.aliveRatio || 0) && (!s.two.time || result.time <= s.two.time)
        && (!s.two.flagIntact || !result.flagLostPlayer)) stars = 2;
    if (s.three && ratio >= (s.three.aliveRatio || 0) && (!s.three.time || result.time <= s.three.time)
        && (!s.three.flagIntact || !result.flagLostPlayer)) stars = 3;
    return stars;
  }

  // 每日一关：以日期为种子生成稳定配置
  function dailyLevel(dateKey) {
    let seed = 0;
    for (let i = 0; i < dateKey.length; i++) seed = (seed * 31 + dateKey.charCodeAt(i)) >>> 0;
    const pick = arr => arr[seed % arr.length];
    const terrains = ['plain','forest','mountain','river'];
    const forms = ['changshe','zhui','sancai','bagua','wuxing'];
    const banned = ['infantry','spear','cavalry','archer','strategist'][Math.floor(seed / 7) % 5];
    const counts = { infantry:14 + seed % 6, spear:4 + (seed >> 2) % 5, archer:5 + (seed >> 3) % 5,
      cavalry:2 + (seed >> 4) % 4, strategist: seed % 3 };
    counts[banned] = 0;
    return {
      id: 99, name: '每日阵局 · ' + dateKey.slice(5), chapter: '每日一关',
      story: '今日禁兵：' + ({ infantry:'步兵', spear:'枪兵', cavalry:'骑兵', archer:'弓兵', strategist:'策士' }[banned]) + '。地形：' +
        ({ plain:'平原', forest:'林地', mountain:'山地', river:'河谷' }[pick(terrains)]) + '。',
      newThing: '每日挑战',
      unlock: { units:null, formations:null, flags:null, feature:'all', label:'每日一关' },
      player: { counts, formation: pick(forms), flags:['commander'], reserve:0.1 },
      enemy: { counts:{ infantry:18, spear:5, archer:7, cavalry:4, strategist:1 },
        formation: pick(forms), flags:['commander'], reserve:0.1 },
      difficulty: pick(['captain','strategist']), personality: pick(['steady','assault','trickster']),
      terrain: pick(terrains), mode:'auto', isDaily:true,
      coach: ['每日阵局每天不同，只用本地记录，不联网。','今日禁兵有限制，注意调整配比。'],
      hint: '看今日禁兵与地形再布阵。',
      stars: { two:{ aliveRatio:0.5 }, three:{ aliveRatio:0.65 } },
      failTip: '明天再试，每日阵局每天都会变。'
    };
  }

  global.GameLevels = { LEVELS, UNLOCK_ORDER, unlockedFeatures, levelById, makeConfig, evaluateStars, dailyLevel };
})(window);
