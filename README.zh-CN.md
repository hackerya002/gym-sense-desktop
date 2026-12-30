# 再投一个就走

[English](README.md) | **简体中文**

一款第一人称 3D 网页投篮游戏。在怀旧校园球场自由移动、瞄准，按住蓄力、松手投篮。累计投中十个三分球后，解锁设定在 2077 年的云端天台。

使用 **JavaScript、Three.js 和 Blender** 制作。仓库包含电脑版浏览器源码，同时保留电脑与手机共用的触控逻辑和素材。游戏界面和语音目前为中文。

## 功能

- 自由移动和瞄准、蓄力投篮、两分与三分计分。
- 篮球与篮圈、篮板、钢架和地面的碰撞，以及会随碰撞变化的篮网。
- 新手引导：累计投中三球后解锁三分线。
- 限时连击：起始窗口为 8 秒，每次连击缩短 0.25 秒，最低 5 秒。3、6、10、15 连击触发横幅和语音反馈。
- 累计投中十个三分球后，显示醒目的天台解锁动画，并可通过过场切换球场。
- 球场与篮球命名、本地成绩保存，以及上次球场选择恢复。
- PNG 分享战报，包含总分、投篮次数、命中次数、最高连击和最远得分距离。
- 渐进加载贴图，手机使用独立的贴图预算。

## 本地运行

需要 Node.js、npm、Python 3，以及支持 WebGL 2 的浏览器。只有编辑场景或重新烘焙时才需要 Blender。

```sh
npm ci
npm start
```

打开[电脑版游戏](http://127.0.0.1:5173/?m=0)。[默认入口](http://127.0.0.1:5173/)会自动选择布局；`?m=1` 可强制使用手机操作布局。

## 电脑操作

| 输入 | 操作 |
| --- | --- |
| WASD | 移动 |
| 拖动画面或按方向键 | 瞄准 |
| 按住 F 或投篮按钮，随后松开 | 蓄力投篮 |
| R | 回到起点 |
| 1 / 2 / 3 | 切换预设机位 |
| G | 切换校园球场的烘焙反弹光 |

清零与分享按钮位于计分板旁边。球场切换和命名位于右上角。进度保存在当前浏览器中，不会跨设备同步。

## 项目结构

| 文件 | 用途 |
| --- | --- |
| [index.html](index.html) | 页面入口、界面与 import map |
| [court.js](court.js) | 场景加载、输入、声音与游戏循环 |
| [ball.js](ball.js)、[net.js](net.js)、[net-physics.js](net-physics.js) | 篮球与篮网的渲染和物理 |
| [score.js](score.js)、[combo.js](combo.js)、[combo.css](combo.css) | 计分、记录保存与连击效果 |
| [rooftop.js](rooftop.js) | 天台场景与换场动画 |
| [report.js](report.js)、[wall-paint.js](wall-paint.js) | 分享战报与个性化贴图 |
| [assets/](assets/) | 运行所需的模型、贴图、字体和音频 |
| [Court.blend](Court.blend)、[source/](source/) | 可编辑场景与原始素材 |
| [bake-rooftop.js](bake-rooftop.js)、[bake.py](bake.py) | 光照烘焙工具 |

## 测试

```sh
npm test
```

浏览器检查需要保持 `npm start` 运行，并安装 Google Chrome。以下脚本通过 Playwright Core 调用本机 Chrome：

```sh
node preview.test.js
node mobile.test.js
node tutorial.test.js
node combo.test.js
node rooftop.test.js
```

浏览器检查会将截图写入 `renders/`。如果目录不存在，运行前请先创建。

## 仓库范围

这是网页游戏的源码快照，不包含生产部署配置、后端服务、本机 Agent 配置和早期 Git 历史。本地运行不依赖生产后端。
