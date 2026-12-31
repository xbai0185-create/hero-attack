# 英雄攻击吧！（终极合并版）

已将本地文件夹中的所有分支版本合并为**单一可维护的 Vite + TypeScript + Phaser 4 + PeerJS 工程**，并只保留各版本的核心优点。原始项目文件夹均完整保留、未做删除。

## 合并来源与保留的优点

- **基础框架（来自 `英雄攻击吧-v2-满血顺滑版`）**：10 位英雄、72 把武器、7 大标签、模块与共鸣、全部波次与 Boss、训练场、商店/升级/背包/模块面板、Web Audio 合成音效、手机虚拟摇杆与最新 `WeaponSystem.ts`。
- **W150 极致重构版优点**：
  - `src/engine/NetCodec.ts`（已升级至 `CODEC_VERSION = 2`）：高频 `playing` 快照使用紧凑二进制 `ArrayBuffer`（Magic `HA1P`）编解码，并同步携带 W500 的 9 项扩展英雄 HUD/技能字段。
  - `src/engine/GuestRenderer.ts`：数字键 `Map` + WebGL 同纹理 `SpritePool` 全量合批渲染与外推插值，消除客机 GC 抖动。
  - `src/engine/SpatialGrid.ts`：零 GC 空间哈希网格。
  - `src/engine/W150Budget.ts`：根据怪物与弹幕密度动态调节同步频率（`pickSyncInterval`）与视口优先裁剪上限。
  - `src/utils/bakedTextures.ts` 与 `src/utils/spritePool.ts`：新增 2× 超采样贴图、`drawFlash`、`drawRect` 与 `drawHealthBar`（并已修复 Phaser 4 中 `setTintFill()` 零参数 API 签名）。
- **W500 多人优化版优点**：
  - 快照打包将 `.filter()` / `.map()` 替换为零分配 `for` 循环，降低 W500+ 房主 GC 压力。
  - 房主倒地后，存活客机的炮塔、分身、爆米花、技能冷却与 DoT 继续正常运行并归属各自 `WeaponSystem` 与属性。
  - 补全 9 项英雄状态同步字段（`activeBuff`、`hammerSlam`、`staticCharge`、`turretActive`、`barrierReady`、`barrierCd`、`popcornCount`、`starStacks`、`decoyCount`）与技能修复（泡泡爆仓、磁暴吸尘器、雷神锤击特效、秘法屏障重置等）。
- **全新重构 W100 版优点**：
  - `src/systems/EnemyTargetDirector.ts`：独立敌人仇恨与目标锁定系统，带锁定期短路避免每帧全量扫描。
  - `src/utils/network.ts`：不可靠移动输入通道新增序号过滤（`seq` / `acceptInput` / `lastInputSeq`，协议版本升至 `3`），避免乱序导致的位移倒退。
  - 房主倒地时自动解除全局 `hitStopTimer`，防止客机模拟被冻住。

## 启动与打包

```bash
npm install
npm run dev
```

打包生产版本：

```bash
npm run build
```

或直接双击 `双击启动游戏.bat`。
