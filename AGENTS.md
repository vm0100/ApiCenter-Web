# AGENTS.md

本文件是 `ApiCenter.Server/client` 的 Agent 入口规范，仅适用于当前前端子模块及其子目录。在主仓库中工作时，同时遵守主仓库 `AGENTS.md`；产品与接口契约仍以主仓库 `doc/` 为准。

## 1. 语言与输出契约

- 中文回答，首句直接给结论，不复述问题或输出过程思考。
- 排查、测试和问答默认只读；需要修改时按最小范围实施。
- 修改代码或配置后按「改了什么、为什么、验证、风险」四段交付；验证只报告实际执行的命令和结果。

## 2. 技术栈与快捷命令

- **核心栈**：React 19 + TypeScript（strict）+ Vite 6 + React Router 7 + Zustand 5 + Tailwind CSS 4；组件复用现有 Base UI / Lucide，代码编辑器使用 Monaco。
- **本地运行**：`pnpm dev` 启动 `server.ts`，由 Express 承载 Vite 和本地内存 API，默认端口 `3000`；`pnpm build` 执行类型检查并构建到 `dist/`。
- **依赖安装**：使用仓库现有 `pnpm-lock.yaml`；`package.json` 未指定 Node / pnpm 版本，也没有 `test` 脚本。

```bash
pnpm install --frozen-lockfile
pnpm dev
pnpm lint
pnpm build
pnpm preview
```

## 3. 架构与目录边界

前端启动链路：

```text
src/main.tsx -> src/app/App.tsx -> src/app/app.routes.ts -> src/app/modules/*/*.routes.ts
```

- `src/app/modules/`：页面、模块路由及模块内组件；路由由模块定义，`app.routes.ts` 负责装配。
- `src/app/core/http/client.ts`：控制面请求（`credentials: 'same-origin'`）、`If-Match` 与 `401`/`403` 错误处理的统一入口（零密钥缓存）。
- `src/app/shared/`：共用 UI、代码编辑器、`types/apicenter.ts` 契约类型及 `lib/flowUtils.ts` DSL 树操作。
- `src/app/stores/`：`flowEditorStore.ts` 维护画布编辑态，`authStore.ts` 维护当前登录用户、会话状态与过期重登弹窗。
- `src/environments/`、`src/app/app.config.ts`：环境参数与应用配置；`src/app/styles/tailwind.css`：全局样式和主题变量。
- `server.ts -> server/apiRouter.ts -> server/store.ts`：本地 Express API 与内存数据，用于本地交互，不代表主仓库 ASP.NET Core 后端。

## 4. 按任务查阅契约

- **接口、鉴权、分页**：先看 `src/app/core/http/client.ts`，再核对主仓库 `doc/12-控制面REST接口契约设计.md` 与对应后端 Controller。
- **节点、DSL、参数映射、回放**：先看 `src/app/shared/types/apicenter.ts`、`src/app/shared/lib/flowUtils.ts` 和相关模块，再核对主仓库 `doc/13-前端程序设计规范.md` 与 `src/core/ApiCenter.Domain.Shared/Enums/NodeType.cs`。
- **组件、路由、状态**：从目标页面向上查模块路由与调用方，向下查实际使用的共享组件和 Store，不凭文档中的旧目录示例创建新结构。
- 文档与当前实现冲突且影响行为时，列出具体差异并先确认。已知 `doc/13` 中的 `../wwwroot/` 输出、开发代理和“不依赖 Monaco”描述与当前 `vite.config.ts` / `LightCodeEditor.tsx` 不一致。

## 5. 编码硬边界

1. **接口走统一入口**：控制面请求复用 `apiRequest`，不要在页面另写管理密钥、并发版本或错误处理流程；不得硬编码、打印或提交密钥。
2. **保持模块所有权**：页面及其路由放在对应模块，跨模块复用才进入 `shared/`；修改 DSL 字段或节点行为时同步检查类型、编辑、校验、保存与回放。
3. **保留既有布局规范**：
   - 工作区与详情页撑满可用视口（如 `h-screen` / `min-h-0 flex-1`）；主体或代码/JSON 预览优先弹性填满剩余空间，多卡片列表交由外层自然滚动，避免大面积空白、固定 `max-h-*` 小滚动框和无必要的嵌套滚动。
   - **表单严格单列纵向排布**：禁止在表单填写区域采用左右并排的多列布局（如 `grid-cols-2` / `grid-cols-3` 并排输入框），所有表单项一律按自上而下顺序单列竖排，确保操作动线线性聚焦。
   - **禁止硬限定组件与内容区宽度**：禁止在页面主内容区、侧滑抽屉内容区或表单容器上使用固定 `max-w-*` 或定宽类（如 `max-w-lg`、`w-40`、`w-64`）导致右侧或两侧产生大面积留白；所有容器与表单控件优先采用 `w-full` / `flex-1 min-w-0` 等响应式弹性布局铺满可用宽度。
   - **右侧侧滑面板统一支持左边框拖拽调宽**：所有从右侧滑出或固定在右侧的面板/抽屉，均须在左侧边框线垂直居中位置提供可视拖拽手柄（`LeftResizeHandle`），支持用户自由拖拽调整宽度。
   - **最小宽度防变形约束**：整体页面需保持不小于 `1024px` 的最小宽度（外层容器使用 `w-full min-w-[1024px]`，避免视口缩窄时挤压变形）；所有支持拖拽调整宽度的侧滑面板与抽屉必须声明与内容匹配的 `minWidth`（确保顶部步骤条、标题栏与表格在拖至最窄时仍完整展示不截断）。
4. **区分本地与真实链路**：`server/` 的内存数据与测试只能证明本地行为；接口契约或持久化改动须核对真实后端，不添加假返回值凑通页面。
5. **最小改动**：沿用已有类型、组件和 `@/` 别名；不顺手重构或加新依赖。保留已有未提交改动；未经明确要求不提交、推送或更新主仓库子模块指针。

## 6. 验证与交付

- 开发时运行相关单点测试，例如 `pnpm exec tsx --test src/app/shared/lib/flowUtils.test.ts`。当前三个测试文件位于 `server/apiRouter.test.ts`、`src/app/shared/lib/flowUtils.test.ts`、`src/app/shared/components/editor/scriptExports.test.ts`。
- 代码改完运行 `pnpm lint`、`pnpm build` 和现有测试；UI 改动另查窄视口、长内容、弹窗/抽屉与交互反馈。真实后端验证与本地 Express 测试分别报告。
- 从主仓库交付时按主仓库要求运行 `bash harness/verify.sh` 并确认 `GATE_PASS`；若运行会干扰现有环境，则注明未验证及原因。最后分别检查子模块和主仓库的 Git 差异，避免混入原有改动或构建产物。
