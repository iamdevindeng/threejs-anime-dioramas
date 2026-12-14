# Three.js 日式三渲二微缩场景合集

两个 100% 纯程序化 **Three.js** 日式二次元三渲二（Cel-shaded）可交互微缩模型场景，使用 **DeepSeek Harness**（Agent Teams 多代理协作）生成。

- **不使用 Blender**，无任何外部 3D 模型或图片素材，几何、Canvas 贴图、自定义着色器与动效全部由代码生成
- **无 UI 界面元素**，仅保留自由拖拽旋转、缩放、平移与复位视角
- **开箱即看**：每个场景都提供**单文件离线 HTML 成品**（已内联 Three.js 与字体，双击直接用浏览器打开）以及完整的**模块化源代码**、设计规范与原始提示词

---

## 场景一览

| **雨夜便利店街角 · あまやどりマート** | **太阳雨小渔港堤岸 · 潮見港** |
| :---: | :---: |
| [![あまやどりマート 主视觉](amayadori-mart/shots/hero.jpg)](amayadori-mart/) | [![潮見港 主视觉](sunshower-harbor/shots/preview.jpg)](sunshower-harbor/) |
| **冷暖对比雨夜街角** · 暖光便利店室内与湿润倒影路面 | **高调青白太阳雨港湾** · 色块化水面反射与水下剖面 |
| [打开源码目录](amayadori-mart/) · [单文件 HTML](amayadori-mart/index.html) · [详细说明](amayadori-mart/README.md) · [原始 Prompt](amayadori-mart/PROMPT.md) | [打开源码目录](sunshower-harbor/) · [单文件 HTML](sunshower-harbor/dist/index.html) · [详细说明](sunshower-harbor/README.md) · [原始 Prompt](sunshower-harbor/PROMPT.md) |

---

### 1. [`amayadori-mart/`](amayadori-mart/) — あまやどりマート · 雨夜の街角

- **单文件离线成品**：[`amayadori-mart/index.html`](amayadori-mart/index.html)（约 1.2 MB）
- **核心特色**：
  - 完整正方形漆木底座（1:64 微缩感），中心为无顶剖面式日式便利店，透过大面积玻璃窗可看到 6 门冷饮柜、便当/饭团柜、约 1,300 件商品货架、收银台、关东煮、咖啡机、杂志架与后场区
  - 街角配备两台自动贩卖机、自行车、雨伞架、邮筒、鹅颈路灯、电线杆与弧垂电线、循环变化的交通信号灯、反光斑马线、公告栏，以及藏着空调外机、暖帘、灯串与睡猫的小巷
  - 三渲二四阶卡通着色 + 全屏深度边缘墨线 + 克制 Bloom + `Reflector` 自定义湿路镜面反射；支持持续降雨、檐滴、排水管溢流、玻璃滑落水珠、自动门开合与招牌微闪
- **操作**：左键拖拽旋转 · 滚轮缩放 · 右键平移 · 双击或按 `R` 复位

### 2. [`sunshower-harbor/`](sunshower-harbor/) — 潮見港 · 太阳雨中的小渔港堤岸

- **单文件离线成品**：[`sunshower-harbor/dist/index.html`](sunshower-harbor/dist/index.html)（约 1.1 MB）
- **核心特色**：
  - 完整正方形漆木底座，一半灰白混凝土码头、一半海玻璃青港湾水体；侧壁呈现分层砌筑岸壁（潮位线、藤壶、海藻、锈梯）与半透明水下剖面（碎石海床、旧轮胎、锚链、海草、气泡与 31 条游动小鱼）
  - L 形转角码头停靠四艘带完整驾驶舱内景的小船，岸边设有半卷帘门渔协仓库、三面落地玻璃候船室、自动贩卖机、鱼箱、晾网架、绞盘吊杆、滑道小艇、红白灯塔、消波块与山坡民家；前景留有两只乐器硬箱与斜靠台阶的透明雨伞
  - 高调水彩感三渲二 + 法线/深度青墨线 + 独立水面/水洼平面反射色块化（Posterized）倒影；支持暖金细雨、光柱尘埃、9 只盘旋/掠水/栖息海鸥，以及**偶发太阳雨彩虹与白天灯塔亮灯事件**
- **操作**：左键拖拽旋转 · 滚轮缩放 · 右键平移 · 双击复位

---

## 目录结构

```text
threejs-anime-dioramas/
├── README.md
├── amayadori-mart/                # 场景一：雨夜便利店街角
│   ├── index.html                 # 单文件离线成品（可直接浏览器打开）
│   ├── index.template.html
│   ├── package.json
│   ├── README.md                  # 详细技术说明与截图画廊
│   ├── PROMPT.md                  # 原始生成提示词
│   ├── SCENE_SPEC.md              # 场景与空间坐标设计规范
│   ├── src/                       # 模块化 Three.js 源码（10 个模块）
│   ├── scripts/                   # esbuild 打包、预览服务器、Playwright 截图与字体子集化
│   ├── assets/fonts/              # Zen Maru Gothic 字体与 OFL 1.1 许可
│   └── shots/                     # 精选截图、美术评审与 QA 报告
└── sunshower-harbor/              # 场景二：太阳雨小渔港堤岸
    ├── dist/index.html            # 单文件离线成品（可直接浏览器打开）
    ├── package.json
    ├── README.md                  # 详细技术说明与截图画廊
    ├── PROMPT.md                  # 原始生成提示词
    ├── TEAM_SPEC.md               # 多 Agent 协作分工与接口规范
    ├── src/                       # 模块化 Three.js 源码（15 个模块）
    ├── scripts/                   # esbuild 打包、预览服务器与自动化验证脚本
    └── shots/                     # 精选截图（主视角 / 彩虹 / 船队 / 剖面 / 前景）
```

---

## 本地观看与二次构建

### 方式一：直接用浏览器打开（无需 Node.js）

克隆或下载仓库后，直接双击打开对应单文件 HTML 即可（建议 Chrome / Edge / Safari 开启硬件加速）：

- `amayadori-mart/index.html`
- `sunshower-harbor/dist/index.html`

### 方式二：修改源码并重新打包

以任意一个场景为例（需要 Node.js 18+）：

```bash
# 场景一：雨夜便利店
cd amayadori-mart
npm install
npm run build      # 打包 src/main.js -> index.html
npm run preview    # 启动本地服务 http://127.0.0.1:4173/

# 场景二：太阳雨小渔港
cd sunshower-harbor
npm install
npm run build      # 打包 src/main.js -> dist/index.html
npm run preview    # 启动本地服务 http://127.0.0.1:4173/
```

> 字体许可：`amayadori-mart` 使用的 **Zen Maru Gothic** 遵循 SIL Open Font License 1.1，详见 [`amayadori-mart/assets/fonts/OFL.txt`](amayadori-mart/assets/fonts/OFL.txt)。
