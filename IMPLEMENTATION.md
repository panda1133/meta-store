# 擂初味擂椒拌饭 VR 全景项目 — 实现方案

## 项目概述

1:1 复制 https://vr.justeasy.cn/view/160221k2hr30m1n7.html 的 VR 全景看店效果。
原站使用 Next.js + React + Ant Design + krpano，本项目使用 **Three.js + Vite + 原生 JS** 实现同等功能。

---

## 技术栈

| 层级 | 技术 |
|------|------|
| 构建 | Vite |
| 3D 渲染 | Three.js (SphereGeometry + equirectangular 贴图) |
| 交互 | 原生 DOM 事件 + Three.js Raycaster |
| 全景图生成 | Node.js canvas (cube face → equirectangular 投影) |

---

## 目录结构

```
meta-store/
├── index.html                    # 主页面，包含所有 UI 元素
├── src/
│   ├── main.js                   # 应用入口，场景配置 + UI 交互
│   ├── core/
│   │   ├── PanoramaViewer.js     # Three.js 全景渲染器（核心）
│   │   ├── HotspotManager.js     # 热点管理系统
│   │   └── SceneLoader.js        # 场景加载与切换
│   └── styles/
│       └── viewer.css            # 全部样式
├── public/
│   └── textures/                 # 全景贴图资源
│       ├── pano-dining.jpg       # 堂食场景 equirectangular (2048x1024)
│       ├── pano-kitchen.jpg      # 后厨场景 equirectangular (4096x2048)
│       ├── l1_*.jpg              # 堂食 krpano 原始 cube face tiles (6张)
│       └── l2_*.jpg              # 后厨 krpano 原始 cube face tiles (24张)
├── stitch-panorama.js            # cube face tiles → equirectangular 转换脚本
└── generate-panorama.js          # cube strip preview → equirectangular 转换脚本
```

---

## 核心模块

### 1. PanoramaViewer.js — 3D 全景渲染器

**职责：** Three.js 场景管理、相机控制、全景球渲染

**关键实现：**
- **全景球体：** `SphereGeometry` + `MeshBasicMaterial`，`scale.x = -1` 实现内翻转
- **贴图加载：** `TextureLoader` 加载 equirectangular 全景图，支持加载进度回调
- **交互控制：**
  - 鼠标拖拽旋转（经纬度 lon/lat）
  - 滚轮缩放（FOV 30°~100°）
  - 触摸手势（单指拖拽 + 双指缩放）
  - 自动旋转（可调速）
- **陀螺仪：** `DeviceOrientationEvent`，iOS 13+ 权限请求处理
- **VR 模式：** 双相机（IPD 6.5cm）+ scissor test 分屏渲染
- **场景切换：** canvas 截图覆盖 + opacity 渐变（0.5s crossfade）

**ES2022 私有字段：** 全部使用 `#field` 语法

### 2. HotspotManager.js — 热点系统

**职责：** DOM 覆盖层热点渲染、点击处理、世界坐标→屏幕坐标投影

**支持的热点类型：**
| 类型 | 图标 | 行为 |
|------|------|------|
| `scene` | 地图标记 SVG | 切换到目标场景 |
| `image` | 图片 SVG | 弹出图片预览模态框 |
| `video` | 播放 SVG | 弹出视频播放器 |
| `audio` | 音符 SVG | 播放/暂停音频 |
| `link` | 链接 SVG | 跳转外部链接 |

**坐标投影：** `Vector3.project(camera)` → 归一化设备坐标 → CSS 像素位置

### 3. SceneLoader.js — 场景管理

**职责：** 场景注册、加载、切换、事件通知

**场景配置格式：**
```js
{
  id: 'scene-dining',
  title: '堂食',
  imageUrl: '/textures/pano-dining.jpg',
  thumbUrl: 'https://...',
  initialView: { lon: 0, lat: 0 },
  hotspots: [
    {
      id: 'hs-to-kitchen',
      title: '前往后厨',
      type: 'scene',
      targetScene: 'scene-kitchen',
      position: { x: -350, y: 20, z: 300 },
    },
  ],
}
```

### 4. main.js — 应用入口

**职责：** 场景数据定义、UI 控件绑定、分享弹窗、背景音乐

**已实现的交互：**
- 场景切换导航栏（底部缩略图列表）
- 自动旋转 + 速度滑块
- 全屏切换
- 陀螺仪开关（iOS 权限处理）
- VR 分屏模式
- 缩放（+/- 按钮）
- 分享弹窗（QR 码 + 复制链接 + 微信/微博/QQ）
- 背景音乐播放/暂停
- 电话拨打按钮
- 指南针（随视角旋转）
- 加载进度条
- Toast 通知

---

## 全景图生成流程

### 原始数据来源

从 krpano tile 系统下载的 cube face tiles：

**Scene 1 堂食（l1_*）：** 6 个面 × 1 张 tile = 6 张 1024x1024
```
l1_r_1_1.jpg  (right/+X)
l1_l_1_1.jpg  (left/-X)
l1_u_1_1.jpg  (up/+Y)
l1_d_1_1.jpg  (down/-Y)
l1_f_1_1.jpg  (front/+Z)
l1_b_1_1.jpg  (back/-Z)
```

**Scene 2 后厨（l2_*）：** 6 个面 × 2×2 tiles = 24 张 1024x1024
```
每个面拼接为 2048x2048
l2_[f|b|l|r|u|d]_[row]_[col].jpg
```

### 转换脚本

**stitch-panorama.js** — 主转换工具

1. 加载每个 cube face 的 tiles
2. 2×2 tiles 拼接为完整 cube face（Scene 2 需要）
3. Cube face → equirectangular 投影转换：
   - 遍历输出图每个像素 (x, y)
   - 转换为球面坐标 (lon, lat)
   - 转换为 3D 方向向量 (dx, dy, dz)
   - 判断属于哪个 cube face
   - 计算 face 上的 UV 坐标
   - 采样像素值写入输出
4. 输出 JPEG（quality 0.92）

**生成结果：**
- `pano-dining.jpg` — 2048×1024, 647KB
- `pano-kitchen.jpg` — 4096×2048, 2.1MB

---

## UI 布局

```
┌─────────────────────────────────────────┐
│ [←] 擂初味擂椒拌饭效果图    [分享]      │  ← 顶部栏
├─────────────────────────────────────────┤
│                                 [旋转]   │
│                                 [全屏]   │  ← 右侧工具栏
│                                 [陀螺仪] │
│                                 [+][-]   │
│                                 [VR]     │
│                                         │
│         ◉ 热点 (DOM 覆盖层)              │  ← 全景画布
│                                         │
│                                         │
│                              ┌────┐     │  ← 指南针
│                              │ N  │     │
│                              └────┘     │
│                                         │
│ [堂食] [后厨]                            │  ← 底部场景导航
│                                         │
│                          [🎵] [📞]      │  ← 浮动按钮
└─────────────────────────────────────────┘
```

---

## 与原站对比

| 功能 | 原站 (krpano) | 本项目 (Three.js) |
|------|---------------|-------------------|
| 全景渲染 | krpano 引擎 | Three.js SphereGeometry |
| 瓦片系统 | 多分辨率加密 tiles | 预生成 equirectangular |
| 场景切换 | krpano 内置 | crossfade + TextureLoader |
| 热点 | krpano hotspot | DOM 覆盖层 + 世界坐标投影 |
| 陀螺仪 | krpano 插件 | DeviceOrientationEvent |
| VR | krpano WebVR | 双相机 scissor test |
| 分享 | 内置分享组件 | 自定义模态框 + QR 码 |
| 音乐 | 自动播放 | Audio API + 用户触发 |

---

## 运行方式

```bash
# 安装依赖
npm install

# 启动开发服务器
npm run dev          # http://localhost:3001

# 生成全景图（如需重新生成）
node stitch-panorama.js
```

---

## 当前状态

- [x] 全景球体渲染
- [x] 鼠标/触摸交互
- [x] 自动旋转 + 可调速
- [x] 陀螺仪支持（iOS 权限）
- [x] VR 分屏模式
- [x] 场景切换 + crossfade
- [x] 热点系统（多类型）
- [x] 分享弹窗
- [x] 背景音乐
- [x] 指南针
- [x] 加载进度条
- [x] 真实 krpano tiles → equirectangular 转换
- [x] 响应式布局
