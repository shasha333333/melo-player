# 内部路由与入口

Status: ready-for-agent
Resolution: implemented

## 验收条件

通过设置图标、可重绑快捷键和直接网址进入 /config。浏览器前进后退、关闭面板均可用。站内切换保留歌曲、进度和队列，未选歌也能进入并选歌。

- [x] 已实现并通过相关验证。

## Comments

站内切换保留播放，直接打开可选歌，默认 K 开关。 浏览器用例见 e2e/config.spec.ts。
