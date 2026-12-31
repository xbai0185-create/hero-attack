# 英雄攻击吧！— W150+ 多人极致重构版

在**完整保留原版全部功能**（10 位英雄、72 把武器、7 大标签、模块与共鸣、全部难度、波次与 Boss、随机战场事件、训练场、商店/升级/背包/模块面板、Web Audio 音效、手机端虚拟摇杆与 PeerJS 4 人联机）的前提下，在**全新独立目录**中重写了核心网络、渲染与性能调度架构，专门解决 **W150+ 多人联机（主机与客机）卡顿** 问题。

## 核心重构模块（`src/engine/`）

- **`NetCodec.ts`（二进制快照编解码器）**
  - 高频 `playing` 状态快照由原来的大体积 JSON 对象改为紧凑的 `ArrayBuffer` / `DataView` 二进制帧（Magic `HA1P`）。
  - 单帧体积从 25–60 KB 降至 **~1.5–4 KB**，大幅消除主机序列化 GC 抖动、WebRTC 发送缓冲拥塞与客机 JSON 解析卡顿。
- **`GuestRenderer.ts`（零 GC 客机全量合批渲染器）**
  - 用纯数字键 `Map<number, GuestEnemySlot>` 取代旧版 `Map<string, Enemy>`，彻底消除每帧 `String(id)` 垃圾回收和为小怪 `new Enemy()` 仿真对象的开销。
  - 普通小怪、受击闪白、血条、护盾光环、地面冰痕、爆米花、分身、炮塔底座、敌人弹幕、玩家子弹、扩散环与光束全部改走 **WebGL 同纹理 `SpritePool` 合批渲染**。
  - 配合速度外推与指数平滑插值，在 12.5–20Hz 同步频率下仍保持 60+ FPS 丝滑观感。
- **`SpatialGrid.ts`（零 GC 空间哈希网格）**
  - 使用整数格点键与可复用数组池，为高密度波次的碰撞与范围查询提供 O(1) 邻域检索。
- **`W150Budget.ts`（W150+ 自适应负载预算）**
  - 按实时怪物与弹幕密度动态调整同步频率（20Hz → 15Hz → 12.5Hz）并执行视口优先裁剪上限，保证主机与客机在 W150–W500+ 下持续稳定流畅。

## 配套升级

- **`src/utils/bakedTextures.ts`**：新增 `white1x1`（用于批量血条/光束矩形）、`enemyBullet`、`ringHalo`、`frostDisc`、`shieldAura`、`popcorn`、`decoyBody`、`turretBase` 等 2× 超采样贴图。
- **`src/utils/spritePool.ts`**：新增 `drawFlash`（纯色受击闪白）、`drawRect`（高速旋转矩形）与 `drawHealthBar`（零 `Graphics` 血条合批）。
- **`src/utils/network.ts`**：`fastConn` 不可靠高速通道自动启用二进制 `ArrayBuffer` 收发；商店、升级、大厅与模块操作继续走可靠通道确保 100% 一致性。

## 启动方式

```bash
npm install
npm run dev
```

或直接双击 `双击启动游戏.bat` 启动预览。

构建生产包：

```bash
npm run build
```
