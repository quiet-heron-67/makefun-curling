# 冰壶大作战 · Curling Clash

浏览器冰壶游戏，为 make.fun $100 冰壶赏金准备。本地完成，未提交。

## 运行
直接打开 `index.html` 即可（`file://`、无网络、无构建、无外部资源）。
入口为仓库根目录 `index.html`，引用相对路径 `style.css` / `logic.js` / `game.js`。

## 测试
```sh
npm test   # node --test --test-reporter=tap，12 项逻辑测试
```

## 玩法
- 8 局决胜，每队每局 8 只壶，轮流投壶；玩家首局先投，AI 握后手（Hammer）。
- 瞄准 / 力度 / 旋向三滑杆或拖动赛道瞄准，虚线为含旋弯的预测轨迹。
- 自己的壶滑行时按住扫冰（按钮或 S 键）：摩擦减小、滑更远、弯更少。
- 真实碰撞与摩擦物理；Hog 线、后线、边线出局；大本营 House / Button 计分。
- 自由防守区（Free Guard Zone）：前 4 只壶期间击出对方守卫壶将复位守卫并移除投壶。
- 得分方下一局失去后手，空白局后手不变；8 局打平进入加时局。
- 对手 AI 三档难度（投营 / 守卫 / 击打策略），暂停、重开本局、新比赛。
- WebAudio 生成音效（可静音）、键盘操作、ARIA 标签、减动效开关与系统偏好。
- `window.__MAKEFUN_STATE__` 暴露 phase / turn / score / end / hammer 等状态。
- CSP `connect-src 'none'`，无 fetch/XHR/WebSocket/eval/内联事件/外部 CDN。

## 结构
- `index.html` 页面与控件
- `style.css` 视觉样式（移动/桌面响应式）
- `logic.js` 纯逻辑：物理、计分、规则、AI（浏览器与 Node 共用）
- `game.js` Canvas 渲染、动画、音效、输入
- `test/logic.test.js` Node 内置测试
