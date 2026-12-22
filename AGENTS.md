## Agent skills

### Issue tracker

Issues and specs live as local Markdown files under `.scratch/<feature-slug>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Use the five default triage state names: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## 测试成本控制

本项目采用风险驱动验证，不以测试数量、覆盖率或测试文件数量为目标。

### 基本原则
- 按风险决定是否测试：测试不是每张 Ticket 的必选交付物。低风险、简单的 UI、CSS、静态文案和简单交互不要求新增测试，可以直接实现。
- 优先复用和修改现有测试，不重复建立相同覆盖；只有出现新的、值得验证的风险时才扩展测试。
- 测试规模应与本次改动的风险和复杂度相匹配；不要求每张 Ticket 建立完整测试矩阵。
- 禁止为了验证而验证：不为简单改动新增测试夹具、抽象层、测试文件或复杂验证流程。
- 保持修改边界：不得为了测试或验证重构业务代码、顺手重构无关代码或扩大 Ticket 范围；只修改交付所必需的文件。

### 测试选择
- 纯逻辑优先使用单元测试。
- 存在实质风险、值得端到端验证的 UI 交互，优先使用少量 Playwright 主流程验证。
- CSS、静态文案和简单属性不单独编写测试。
- 只覆盖正常路径、关键状态转换和高风险异常，不穷举所有组合。
- 新增测试前，先确认现有测试无法覆盖该风险。

### 验证范围约束
- 验证按需执行：不要求每次修改都执行 ESLint、Prettier、tsc、构建和 E2E 全套检查，只运行与本次改动风险直接相关的检查。
- 仅在必要时执行构建和更大范围回归；已通过且未受影响的测试不重复运行。
- 视觉改动约束：纯视觉微调不要求截图、启动浏览器或人工视觉巡检，除非用户明确要求。
- 其余视觉核对仅在存在自动化难以覆盖的布局或视觉风险时进行；截图核对不要求穷举主题、分辨率和交互状态。

### 执行约束
- 优先运行与本次修改直接相关的测试。
- 不因测试失败而盲目增加测试，应先判断失败原因。

### 完成报告
简要说明：
1. 修改内容。
2. 实际执行的验证及结果。
3. 尚未覆盖的风险。

禁止为了展示工作量输出冗长的测试总结。
