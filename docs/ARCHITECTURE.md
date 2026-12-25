# Workspace 架构
桌面主进程持有剪贴板、文件、通知和系统权限。沙箱渲染进程使用受限 IPC 发送用户操作并订阅状态。仅加载本地构建的界面。剪贴板沿用 clipboard-v1.bin，工作台使用独立文件，避免旧版读取未知格式。

工作台状态见 `main/workspace/model.ts`。变更进入串行队列，复制状态、重新加密、临时文件写入并替换成功后才发布新状态。提醒的触发时间和收件箱项目在同一次写入中保存。调度器每秒检查，恢复运行后立即重新扫描。临时文件路径、媒体状态和 AI 会话只驻留内存。

窗口收起后不下发工作台正文、剪贴板历史或会话列表。待办与 AI 数量、活动提醒和用户偏好供紧凑态展示。第三方服务请求由主进程执行，网页链接仅允许 HTTP(S)，本地启动路径仅通过系统选择器添加。恢复时清除备份中的本地启动路径，保留当前设备已有的本地启动项。

## beta.2 展示与点击

`main/workspace/view.ts` 按当前页面选择数据，首页只加载可见卡片的前几条预览。完整剪贴板在切入该页后传送，复制仍按原条目 ID 取完整内容。首页和紧凑态共用 `main/workspace/summary.ts` 的数量与时间统计。倒计时在界面端按结束时间计算，避免每秒为计时发送整个工作台。

窗口展开时，主进程结合鼠标位置、当前轮廓与按键变化判断是否点击岛外。Mac 通过 [Core Graphics 事件计数](https://developer.apple.com/documentation/coregraphics/cgeventsource/counterforeventtype%28_%3Aeventtype%3A%29) 比较鼠标按下次数。Windows 使用 [GetAsyncKeyState](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getasynckeystate) 的按下位检测变化，短于采样间隔的点击可能漏检。失焦和透明区域内的指针事件提供额外收起路径。固定或打开原生对话框时跳过自动收起。紧凑窗口恢复后停止采样。应用不记录鼠标位置历史，不拦截或重放按键。

## 2.0.0-beta.3 · 桌面交互

main/safeArea.ts 在启动和屏幕变化时读取 AppKit 屏幕几何。main/workspace/summary.ts 聚合当前待办和有效额度，按设置选择 Codex 窗口。ui/App.tsx 处理主题与可打断切页，ui/components/ui 为 shadcn 组件，ui/components/shared 为工作台通用控件。日历按需加载。保持数据版本 1，旧配置读取时补齐新增键。
