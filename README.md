# SeekChat 增强版

基于 [suifeng2026/SeekChat](https://github.com/suifeng2026/SeekChat) 7.19.1（`ce4b9aa`）。保留原版 NodeSeek 四栏群聊工作台，并直接集成三项改动：

- 随窗口加宽帖子栏，中间聊天区相应缩窄。
- 「等级」显示原版的等级、发帖、评论、签到和免费投喂进度，沿用工作台主题。
- 全站搜索结果显示在左侧，回复数和时间与普通帖子列表一样右对齐。点结果用 SeekChat 自己的聊天区载入帖子，无需跳到原版搜索页或刷新整页。

## 安装

在 Tampermonkey 里停用原版 SeekChat 和已安装的旧补丁（包括之前的增强补丁），然后打开 [安装 SeekChat 增强版](https://raw.githubusercontent.com/DD89527/SeekChat/enhanced/dist/nodeseek-chat-ui.user.js)。如果浏览器没有弹出安装页，把同一链接粘贴到「管理面板 → 实用工具 → URL」中安装。刷新 NodeSeek，只需启用「SeekChat 增强版」。

此版本从本 fork 检查更新，不会被上游版本覆盖。若曾授权 NodeImage 图床，可能需要在增强版中重新授权。

## 构建

使用 Node.js 22 或更新版本，不需要安装依赖：

```sh
npm run build
npm run check
```

安装文件和更新元数据在 `dist/`，源代码在 `src/`。本 fork 的 `enhanced` 分支是发布分支；`main` 保留创建 fork 时的上游版本。
