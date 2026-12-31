# 英雄攻击吧！（W100+ 全新重构版）

这是一个保留原有全部游戏功能的 ES Modules 单机与多人合作版。新版本把敌人仇恨目标选择拆入独立模拟系统，并使用锁定期短路避免每帧对全部敌人重复扫描；多人继续采用房主权威模拟、客机输入与插值快照，移动输入加入序号过滤，避免不可靠通道乱序造成的倒退。

## 目录结构与单向依赖

```text
index.html                 仅挂载 #game-container 画布容器
src/
  main.ts                  引擎初始化与全局配置（Phaser 4 wildcard import）
  scenes/
    BootScene.ts           启动与切屏 visibilitychange 保护
    MenuScene.ts           主菜单与科技天才角色展示
    GameScene.ts           核心战斗、波次循环、商店/升级结算与虚拟摇杆
    GameOverScene.ts       胜利 / 失败结算与无尽模式入口
  objects/
    Player.ts              玩家角色实体类（护盾再生、受击闪烁、形变）
    Enemy.ts               奥创风机器人小兵与 Boss 实体类
    Pickup.ts              齿轮、回血电池与可破坏能量信标
    WeaponSystem.ts        6 槽浮游武器、弹体、爆炸、闪电链、粒子与飘字
  utils/
    constants.ts           全部配置、武器、道具、SHAKE_CONFIG 与 FEEL_CONFIG
    audio.ts               原生 Web Audio 合成音效器
  types/
    game.ts                全局 TypeScript 类型与接口定义
```

依赖严格单向流动：`main.ts -> scenes/ -> objects/ + utils/ -> types/`。

## 启动方式

1. 安装 **Node.js**（推荐 LTS 版本）：<https://nodejs.org/>
2. 在本文件夹打开终端运行：

```bash
npm install
npm run dev
```

浏览器会自动打开开发预览地址。如需打包发布：

```bash
npm run build
```

打包产物位于 `dist/` 目录。
