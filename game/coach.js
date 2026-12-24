/* 千古阵决胜 - AI 助教 */
(function (global) {
  'use strict';
  const D = global.GameData;
  const L = global.GameLevels;

  const Coach = {
    // 隐形托底：连败越多，敌方伤害越低，但不改表面兵力/属性
    assistFor(failStreak) {
      if (failStreak >= 3) return 0.72;
      if (failStreak >= 2) return 0.85;
      return 1;
    },

    // 战中一键提示：根据实时局势给一句可执行建议
    advice(level, engine) {
      if (!engine) return level ? level.hint : '先布阵，再开战。';
      const team = 0;
      const integrity = engine.integrity[team];
      const enemyInt = engine.integrity[1];
      const mainFlag = engine.flags.find(f => f.team === team && f.type === 'commander');
      const eMain = engine.flags.find(f => f.team === 1 && f.type === 'commander');
      const myCav = engine.units.some(u => u.alive && u.team === team && u.type === 'cavalry');
      const mySpear = engine.units.some(u => u.alive && u.team === team && u.type === 'spear');
      const eCav = engine.units.some(u => u.alive && u.team === 1 && u.type === 'cavalry');
      const weak = level ? level.newThing : '';

      if (mainFlag && mainFlag.hp < mainFlag.maxHp * 0.5) return '主将旗快倒了！把附近部队拖回护旗，或用「固守」将令。';
      if (eMain && eMain.hp < eMain.maxHp * 0.35) return '敌方主旗垂危！集中骑兵冲过去斩旗。';
      if (integrity < 30) return '阵型快崩了。别硬拼，用「固守」拖时间，等预备队。';
      if (enemyInt < 30) return '敌军阵脚已乱，用「急袭」扩大战果！';
      if (eCav && !mySpear) return '敌方有骑兵而我方无枪兵。若关卡允许，换枪兵阵型反制。';
      if (myCav && level && level.id >= 4) return '骑兵会自动找敌方弓兵。让它绕后，别正面顶枪兵。';
      if (level && level.id === 1) return '你兵力占优，静观其变就能赢。';
      if (weak) return level.hint;
      return '保持阵型，注意红色弱点区域，等敌人露出破绽再突破。';
    },

    // 自动布阵建议：返回推荐阵法与配比（App 据此重建布阵）
    autoDeploy(level) {
      const c = JSON.parse(JSON.stringify(level.player.counts));
      let form = level.player.formation;
      const enemyHasCav = (level.enemy.counts.cavalry || 0) > 0;
      const allowed = level.unlock.formations;
      const can = f => !allowed || allowed.includes(f);
      if (enemyHasCav && can('sancai')) form = 'sancai';
      else if ((level.enemy.counts.archer || 0) > 6 && can('zhui')) form = 'zhui';
      return { counts:c, formation:form, flags:level.player.flags.slice() };
    },

    // 赛后教练点评
    review(level, result, stars) {
      const lines = [];
      if (stars === 3) lines.push('完美！你几乎看穿了这一关的所有机关。');
      else if (stars === 2) lines.push('打得不错，再省一点兵力就能拿三星。');
      else lines.push('赢了就好。先记住这一关的「' + level.newThing + '」。');

      const ratio = result.initial[0] ? result.alive[0] / result.initial[0] : 0;
      if (ratio < 0.4) lines.push('伤亡偏重。护旗与站位比拼人数更重要。');
      if (result.flagLostPlayer) lines.push('主将旗倒下让全军混乱——下次把它放靠后。');
      if (result.weakFound[0]) lines.push('你找到了敌方弱点，这是破阵的正道。');
      else lines.push('注意红色弱点圈，集中打那里完整度下降加倍。');
      if (level.id <= 3) lines.push('新手提示：关卡会自动保留你的布阵，失败可直接微调再战。');
      return lines;
    },

    // 失败诱导：给一个可执行的换阵建议
    failAdvice(level, attempt) {
      const base = level.failTip || '换个阵法再试试。';
      if (attempt >= 2) return base + ' 助教已悄悄降低敌方攻势，这次应该更容易。';
      return base;
    }
  };

  global.GameCoach = Coach;
})(window);
