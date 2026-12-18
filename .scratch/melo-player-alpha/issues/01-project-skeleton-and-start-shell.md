# 01: 工程骨架与可运行空壳

**What to build:** 建立一个可长期维护的本地优先单页应用工程：TypeScript 严格模式、React、Vite、npm、代码质量与测试工具链、最小无界面会话边界，以及能启动的应用空壳。这是后续所有 tracer bullet 的 prefactor，不交付完整产品功能。

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [x] npm install 后可用一条命令启动桌面浏览器开发页，页面显示 Melo Player 的可识别空壳；生产构建成功
- [x] TypeScript 严格模式生效，ESLint 与 Prettier 已配置且有对应脚本
- [x] `MeloPlayerSession` 以无界面、强类型形式存在并初始处于启动状态；有至少一个通过公共会话边界断言初始状态的 Vitest 测试
- [x] 一条命令可运行单元测试；Playwright 骨架可运行且在真实浏览器打开构建页面
- [x] README 记录安装、开发、构建、测试命令与高层模块边界
- [x] 本地 Git 仓库已初始化，存在合理的忽略规则，不创建远端、不推送
- [x] 不引入任何运行时 CDN、后端或网络服务依赖
