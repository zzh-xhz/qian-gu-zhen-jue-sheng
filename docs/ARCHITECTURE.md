# 架构地图（代码导航）

给接手的 AI 快速定位：改什么东西去哪个文件，数据怎么流动。

---

## 1. 分层

```
index.html  ── DOM 骨架（8 个 .screen + #modal + #tutorial-bubble）
     │
     ├─ style.css ── 全部样式（CSS 变量定义主题色）
     │
     ├─ data.js ── 只读静态数据（window.GameData）
     │
     ├─ engine.js ── 纯逻辑模拟（window.BattleEngine）
     │        ↑ hooks.onEvent
     ├─ renderer.js ── 只读状态绘制（window.Renderer）
     │
     └─ app.js ── 编排层（IIFE，状态 state，RAF 循环，localStorage）
```

**关键原则：Engine 不碰 DOM，Renderer 不改逻辑，App 负责连接。**

---

## 2. 各文件关键入口

### `data.js`
- `UNIT_TYPES` / `UNIT_KEYS`：兵种属性，`shape` 决定渲染形状
- `COUNTERS`：克制倍率表（attacker → defender）
- `FORMATIONS[k].layout(n, team)`：**返回归一化坐标数组**，是阵法真实改变站位的入口。新增阵法必须提供此函数
- `FLAGS`：8 类阵旗定义，`radius` 为光环格数
- `THEMES`：5 套配色，`COLOR_LABELS` 驱动外观面板
- `DIFFICULTIES` / `PERSONALITIES`：AI 参数

### `engine.js`
- `new BattleEngine(config, { onEvent })`：构造即 `_init()` 生成单位与旗
- `update(dt)`：主循环。阶段 `drum` → `battle` → `ended`；回合模式为 `turn`
- `_spawnArmy` / `_spawnFlags`：把布阵数据变成粒子
- `_rebuildSpatial`：2 格单位的网格空间哈希，寻敌用
- `_findTarget(u)`：兵种差异化寻敌（骑优先旗/软目标、枪优先骑、步优先弓、策找密集）
- `_attack`：克制、冲锋、反冲、旗伤上限、克制提示事件
- `_calcIntegrity`：完整度 = 存活率×60 + 旗存活率×20 +  cohesion×20
- `_updateAI`：每 1~2.5 秒评估护旗/斩旗/收缩/预备队
- `useOrder` / `command` / `endTurn` / `tickTurn`：将令与回合指令
- `_snapshot`：每 0.5 秒保存一次（最多 240 帧）供回放

**config 结构**（由 app.js 的 `makeConfig` / `buildSide` 产出）：
```js
{
  mode: 'auto'|'turn'|'sandbox',
  player: { counts:{...}, formation:'sancai', flags:['commander',...],
            squads:[{type,count,x,y}], flags:[{type,x,y}], reserve:0 },
  enemy:  { 同上 },
  terrain, difficulty, personality, card, defaultSpeed
}
```
注意：`player.flags` 在 config 里先是字符串数组，进入布阵后被 `buildSide` 替换为对象数组 `{type,x,y}` —— 这是历史约定，改动时要兼容。

### `renderer.js`
- `setView(zoom, panX, panY)` → `resize()` 计算 `scale` 和 `offset`
- `toScreen(x,y)` / `toWorld(sx,sy)`：网格 ↔ 像素
- `render(engine, opts)`：`opts.deploy` 时走 `drawDeploy`，否则画战斗
- `lowPerf`：关拖尾与法环；逻辑不变
- `renderSnapshot(snap)`：回放专用

### `app.js`（IIFE 内的 `state` 是全局 UI 状态）
- `init()` → `bindHome/bindSetup/bindDeploy/bindBattle/bindResult/bindCodex/bindAppearance`
- `makeDeploy` → `buildSide`：按阵法模板把兵力聚成小队簇并放置阵旗
- `deployLoop()` / `battleLoop(t)`：两个独立 RAF 循环，靠 `state.screen` 切换
- `handleBattleEvent(ev)`：把引擎事件翻译成解说气泡、克制飘字、结算
- `LS.get/set`：localStorage 封装，前缀 `qz_`

---

## 3. 数据流（一次完整对局）

```
首页点击 → makeConfig + generateEnemy
   → makeDeploy（buildSide 布局）
   → enterDeploy（部署沙盘，拖放修改 state.deploy）
   → startBattle（把 deploy 写回 config，new BattleEngine）
   → battleLoop 每帧 engine.update(dt)
        ├─ emit(event) → 解说气泡
        ├─ emit(counter) → 克制飘字
        └─ emit(result) → showResult（曲线/复盘/回放/存战绩）
```

---

## 4. 关键约定与坑

1. **阵旗识别**：engine 中用 `target.radius !== undefined` 判断是旗而非士兵。旗对象没有 `team` 之外的 `type` 冲突要注意。
2. **主旗同时倒**：已特判按完整度判定，避免先判敌方导致偏袒。
3. **规模伤害缩放**：`damageScale = sqrt(120 / 总人数)`，钳制 0.15~1，避免 500v500 几秒结束。
4. **阵旗每秒伤害上限**：`frameDamage` 每帧清零，主旗 180/s、普通旗 120/s。
5. **幻影**：`phantomLife=12s` 自动消失，`hp=1`，不参与完整度统计。
6. **回合模式**：`endTurn()` 设 `turnPhase='resolve'`，`tickTurn` 模拟 3 秒后进入下一回合；`update` 开头有 `if (phase==='turn' && turnPhase!=='resolve') return;` 守卫。
7. **localStorage 前缀 `qz_`**：新增存储项务必沿用。
8. **Canvas DPI**：`dpr = min(devicePixelRatio, 2)`，屏幕坐标用 CSS 像素，绘制时 setTransform。

---

## 5. 验收清单（改动后自检）

- [ ] 10、100、500 人都能开局并结束
- [ ] 空兵提示、预算超限警告
- [ ] 五兵种均可攻击/移动/死亡，克制标签出现
- [ ] 八阵各有队形与弱点圈；八旗可放置/受击/摧毁
- [ ] 幻影不残留；预备队不双倍
- [ ] 自动战合理时间分胜负；回合战 10 回合必结算
- [ ] 主旗倒不瞬间灭全军；颜色即时生效且可恢复
- [ ] 暂停/倍速/回放正常；刷新后设置与战绩保留
- [ ] 控制台无 error
