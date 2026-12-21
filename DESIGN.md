---
version: alpha
name: ApiCenter
description: Design language, visual tokens, layout architecture, and component specifications for ApiCenter — a visual dynamic API & Cron orchestration workbench built with React 19 and Tailwind CSS v4.
---

# ApiCenter Design Language

## Overview

ApiCenter 是面向研发与运维工程师的**动态 API 与定时任务可视化编排工作台**，覆盖服务编排画布、连接中心、共享脚本库、运行回放与系统控制面。本文遵循 [Google DESIGN.md 规范](https://github.com/google-labs-code/design.md/blob/main/docs/spec.md)，定义全站统一的设计令牌（Design Tokens）、排版层级、布局骨架、组件契约与审查红线，供设计师、前端工程师及 AI 编程助手在新增或重构任何页面时共同遵循。

四项核心设计原则贯穿所有界面决策：

- **克制聚焦（Restrained Focus）**：以浅色中性画布与 1px 细线构建安静的工程工作台，视觉重心留给流程节点、代码、JSON 载荷与执行状态，拒绝装饰性渐变、霓虹光晕与无意义徽章。
- **信息高密但有呼吸（Structured Density）**：常规阅读与表单正文以 14px 为基准，表格与次级元数据可使用 12px；配合 `tabular-nums` 等宽数字、清晰的列对齐与统一的 4px 间距阶梯，让密集技术信息一眼可扫。
- **视口撑满与按区域滚动（Viewport-First & Pane Scrolling）**：延续 [AGENTS.md](AGENTS.md) 的全高工作区约束，主内容区与代码/JSON 预览优先弹性占满剩余高度（`flex-1 min-h-0`）；画布、表格和抽屉各自在所属区域滚动，不把内容压缩进固定高度的小盒子。
- **状态可辨且可操作（Certain & Actionable）**：成功、失败、降级、未发布、编辑中、只读与禁用状态必须同时通过色彩 + 文本/图标/纹理表达，不依赖单一色相传递关键语义。

本文采用 **浅色工程工作台（Light Precision Workbench）** 作为默认且唯一正式基准主题。产品功能、节点和交互规则以主仓库 `doc/13-前端程序设计规范.md` 为准；本文规定视觉与可用性目标，YAML 块提供可移植的令牌投影与组件视觉参考；实际前端的颜色、字体和圆角由 Tailwind CSS v4 与 [`src/app/styles/tailwind.css`](src/app/styles/tailwind.css) 承载。新增页面优先复用现有语义类，视觉规范与现有实现不一致时应一并核对调用处。

---

## Colors

以冷调石板灰（Slate）构成主画布与结构表面，将品牌蓝 `#2563EB` 集中用于主要操作按钮、当前导航激活项、画布选中态与焦点反馈。状态色用于语义反馈与运行态；现有类型图标虽可能使用相近色相，类型始终由名称和图标识别，不得凭图标底色推断运行状态。

```yaml
colors:
  primary: '#2563EB'
  primary-hover: '#1D4ED8'
  primary-active: '#1E40AF'
  primary-focus: '#3B82F6'
  primary-container: '#EFF6FF'
  primary-border: '#93C5FD'
  success: '#059669'
  success-text: '#047857'
  success-container: '#ECFDF5'
  success-border: '#A7F3D0'
  warning: '#D97706'
  warning-text: '#B45309'
  warning-container: '#FFFBEB'
  warning-border: '#FDE68A'
  error: '#E11D48'
  error-text: '#BE123C'
  error-container: '#FFF1F2'
  error-border: '#FECDD3'
  surface: '#FFFFFF'
  surface-subtle: '#FBFCFE'
  surface-code: '#FCFDFF'
  surface-gutter: '#F6F8FB'
  surface-layout: '#F8FAFC'
  surface-hover: '#F8FBFF'
  surface-elevated: '#FFFFFF'
  on-surface: '#0F172A'
  on-surface-body: '#1E293B'
  on-surface-secondary: '#475569'
  on-surface-muted: '#64748B'
  on-surface-disabled: '#94A3B8'
  on-primary: '#FFFFFF'
  outline: '#E2E8F0'
  outline-subtle: '#F1F5F9'
  outline-strong: '#CBD5E1'
  canvas-dot: '#D8E0EA'
  mask: '#0F172A59'
```

### 语义角色与 Tailwind 映射

| 文档语义 | 色值 | Tailwind CSS 类名 | 典型消费场景 |
| --- | --- | --- | --- |
| `primary` | `#2563EB` | `bg-primary` / `text-primary` / `border-primary` | 主按钮背景、侧边栏/标签页激活文字、画布节点选中描边 |
| `primary-hover` | `#1D4ED8` | `hover:bg-blue-700` | 主按钮悬停态 |
| `primary-focus` | `#3B82F6` | `focus-visible:border-ring` | 输入框、代码编辑器聚焦边框 |
| `primary-container` | `#EFF6FF` | `bg-sidebar-accent` / `bg-blue-50` | 导航选中底色、分组选中底色、图标柔和容器 |
| `primary-border` | `#93C5FD` | `hover:border-blue-300` | 卡片悬停边框、焦点外环（配合 `ring-blue-100`） |
| `success-text` / `success-container` / `success-border` | `#047857` / `#ECFDF5` / `#A7F3D0` | `text-emerald-700` / `bg-emerald-50` / `border-emerald-200` | 已发布、已连接、执行成功、顶部成功提示条的文字与容器 |
| `warning-text` / `warning-container` / `warning-border` | `#B45309` / `#FFFBEB` / `#FDE68A` | `text-amber-700` / `bg-amber-50` / `border-amber-200` | 未保存、编辑中、降级、撤回下线的文字与容器 |
| `error-text` / `error-container` / `error-border` | `#BE123C` / `#FFF1F2` / `#FECDD3` | `text-rose-700` / `bg-rose-50` / `border-rose-200` | 执行失败、校验错误、危险操作的文字与容器 |
| `surface-layout` | `#F8FAFC` | `bg-background` | 全局底板、卡片网格页背景、表头背景、画布点阵底色 |
| `surface` | `#FFFFFF` | `bg-white` | 侧边栏、顶栏、数据表主区域、卡片、抽屉、弹窗表面 |
| `surface-subtle` | `#FBFCFE` | `bg-[#fbfcfe]` | 二级筛选条、右侧诊断面板头部 |
| `surface-code` / `surface-gutter` | `#FCFDFF` / `#F6F8FB` | `bg-[#fcfdff]` / `bg-[#f6f8fb]` | `LightCodeEditor` / `LightCodeBlock` 代码内容区与行号槽 |
| `surface-hover` | `#F8FBFF` | `hover:bg-[#f8fbff]` | 表格行悬停高亮 |
| 五级文字色 | `#0F172A` / `#1E293B` / `#475569` / `#64748B` / `#94A3B8` | `text-slate-900` / `800` / `600` / `500` / `400` | 标题 → 正文 → 次级标签 → 表头/说明 → 占位/装饰/禁用 |
| 三级边框色 | `#E2E8F0` / `#F1F5F9` / `#CBD5E1` | `border-slate-200` / `border-slate-100` / `border-slate-300` | 结构分割线 → 卡片底部分割/表格行线 → 虚线空态/滚动条 |

### 业务域分类色板（仅用于类型识别图标与画布容器）

分类色沿用现有类型图标的视觉映射，用于快速区分触发器、连接器与步骤类别，**不得挪用为页面大面积装饰背景或单独表达运行结果**：

| 业务域 | 分类 | 图标底色 / 样式 | 源码位置 |
| --- | --- | --- | --- |
| 触发器 | HTTP 接口 (`api`) | `bg-primary text-primary-foreground`（柔和态 `bg-blue-50 text-blue-600`） | `src/app/modules/flows/pages/FlowListPage.tsx` |
| 触发器 | Cron 定时 (`cron`) | `bg-amber-600 text-white`（柔和态 `bg-amber-50 text-amber-600`） | `src/app/modules/flows/pages/FlowListPage.tsx` |
| 连接器 | HTTP / REST | `bg-[#3b82f6] text-white` | `src/app/shared/lib/connectionVisuals.ts` |
| 连接器 | MySQL | `bg-[#5c7ea8] text-white` | `src/app/shared/lib/connectionVisuals.ts` |
| 连接器 | PostgreSQL | `bg-[#4f46e5] text-white` | `src/app/shared/lib/connectionVisuals.ts` |
| 连接器 | SQL Server | `bg-[#10b981] text-white` | `src/app/shared/lib/connectionVisuals.ts` |
| 连接器 | Redis | `bg-[#e11d48] text-white` | `src/app/shared/lib/connectionVisuals.ts` |
| 画布步骤 | 入口 / 响应 (`api_*`, `cron_*`) | 蓝 `#3b82f6` / 琥珀 `amber-500` | `src/app/modules/flows/components/canvas/nodeVisuals.ts` |
| 画布步骤 | 变量与数据 (`var_*`, `list_op`, `json_transform`) | 天蓝 `sky-500` / 青 `cyan-500` / 靛蓝 `indigo-500` | `src/app/modules/flows/components/canvas/nodeVisuals.ts` |
| 画布步骤 | 流程控制 (`condition`, `foreach`, `while`, `parallel`, `try_catch`, `throw_error`, `early_return`) | 紫罗兰 `violet-500` / 青绿 `teal-500` / 紫 `purple-500` / 橙 `orange-500` / 玫红 `rose-500` | `src/app/modules/flows/components/canvas/nodeVisuals.ts` |
| 画布步骤 | 外部与事务 (`connector_invoke`, `db_transaction`) | 翡翠绿 `emerald-500/600` / 琥珀 `amber-600` | `src/app/modules/flows/components/canvas/nodeVisuals.ts` |

### 色彩与无障碍约束

- **对比度基准**：正文与交互控件文字在实际背景上满足 WCAG AA（≥ 4.5:1）；状态文字在对应浅色容器上使用 `success-text`、`warning-text`、`error-text`（约 5.21:1、4.84:1、5.72:1），原有 `success`、`warning`、`error` 保留给非文字色块与图标。`slate-500`（`#64748B`）在白底约 4.76:1；`slate-400`（`#94A3B8`）仅用于占位符、装饰图标与分隔符，不承载类型、计数、状态或可点击文字。
- **禁止单靠色相表达状态**：成功/失败/降级/禁用必须搭配显式中文状态词（如“已发布”“执行失败”“未执行”）或状态图标，禁用节点同时叠加 `.striped-disabled` 45° 斜纹纹理。
- **60-30-10 纪律**：单屏禁止同时出现两个以上高饱和色块按钮；品牌蓝 `#2563EB` 只给当前页面最核心的主操作。

---

## Typography

采用**双字体架构（1 界面无衬线 + 1 技术等宽）**：`Plus Jakarta Sans` 负责英文、数字与界面骨架，中文自然回退至 `PingFang SC` 与系统无衬线字体；`JetBrains Mono` 专用于代码、JSON、路由路径、Cron 表达式、变量路径、CIDR、Trace ID 与行号。字体通过 `index.html` 加载并在 `src/app/styles/tailwind.css` 全局声明。

```yaml
typography:
  page-title: { fontFamily: &ui-font 'Plus Jakarta Sans, PingFang SC, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif', fontSize: 16px, fontWeight: 600, lineHeight: 24px }
  card-title: { fontFamily: *ui-font, fontSize: 14px, fontWeight: 600, lineHeight: 20px }
  section-title: { fontFamily: *ui-font, fontSize: 14px, fontWeight: 600, lineHeight: 20px }
  body-md: { fontFamily: *ui-font, fontSize: 14px, fontWeight: 400, lineHeight: 20px }
  body-md-medium: { fontFamily: *ui-font, fontSize: 14px, fontWeight: 500, lineHeight: 20px }
  body-compact: { fontFamily: *ui-font, fontSize: 12px, fontWeight: 400, lineHeight: 18px }
  caption: { fontFamily: *ui-font, fontSize: 12px, fontWeight: 400, lineHeight: 18px }
  micro-tag: { fontFamily: *ui-font, fontSize: 9px, fontWeight: 600, lineHeight: 12px }
  code-md: { fontFamily: &mono-font 'JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace', fontSize: 12px, fontWeight: 400, lineHeight: 20px }
  code-sm: { fontFamily: *mono-font, fontSize: 11.5px, fontWeight: 400, lineHeight: 20px }
```

### 排版角色与使用规则

| 角色 | Tailwind 写法 | 使用场景 |
| --- | --- | --- |
| `page-title` | `text-base font-semibold text-slate-900` | 顶栏 `<h1>` 页面标题、弹窗标题 `<h2>` |
| `card-title` | `text-sm font-semibold text-slate-900` | 卡片主标题（服务编排、连接器、脚本）、画布步骤节点标题 |
| `section-title` | `text-sm font-semibold text-slate-900` | 抽屉/面板分区标题、诊断面板节点名称 |
| `body-md` / `body-md-medium` | `text-sm` / `text-sm font-medium` | 阅读正文、表单字段与标签、错误与确认提示、主要操作文案 |
| `body-compact` | `text-xs` | 表格单元格、紧凑导航、画布摘要、短技术元数据 |
| `caption` | `text-xs text-slate-500` | 卡片副标题/状态栏、计数提示、辅助说明 |
| `micro-tag` | `text-[9px] font-semibold leading-none` | 图标方块内与旁边类型文字重复的装饰性短缩写；不可作为唯一类型名称 |
| `code-md` / `code-sm` | `font-mono text-xs leading-5` / `font-mono text-[11.5px] leading-5` | 代码编辑器、JSON 预览、API 路由、Cron、变量路径、`traceId` |

### 排版强约束

- **等宽数字（`tabular-nums`）**：所有计数、耗时（`ms`）、版本号、分页统计、代码行号与时间戳必须添加 `tabular-nums`，保证列对齐且数值变化时不抖动。
- **单行控制与完整内容可达**：空间允许时顶栏标题、导航链接、按钮与标签页可保持单行；容器不足时先收起次要操作，再让标题可截断。卡片标题、路径、Trace ID 与树节点文案使用 `truncate` 时配合父级 `min-w-0`，完整值还须能通过键盘聚焦或详情视图获取，不能只依赖 `title` 悬浮提示。
- **字重克制**：全站正文 400、交互控件/表头 500、标题/强状态 600，不滥用 700/800 重黑字重，也不使用全大写微标签（All-Caps Shouting）。
- **禁止伪技术前缀**：标题与分组名使用自然中文或清晰名词，禁止出现 `// 01_CORE`、`>_ DISCOVER` 等代码注释风装饰前缀。

---

## Layout

以 **4px** 为基础空间单位，桌面端以 **1440×900** 为设计基准（支持 1280px+ 流畅使用），遵循“紧凑、对齐、撑满视口、按区域滚动”原则。

```yaml
spacing:
  unit: 4px
  xs: 4px
  sm: 8px
  md: 12px
  base: 16px
  lg: 20px
  xl: 24px
  topbar-height: 48px
  workspace-topbar-height: 52px
  sidebar-width: 208px
  sidebar-collapsed-width: 56px
  group-aside-width: 208px
  drawer-width: 440px
  node-card-width: 256px
  control-height-sm: 26px
  control-height: 32px
  control-height-lg: 36px
```

### 视口与滚动铁律（继承 `AGENTS.md`）

1. **视口占满**：桌面工作区根容器使用 `h-screen w-screen overflow-hidden`（经 `AppShell` 包装的子页面使用 `flex h-full w-full flex-col`），禁止页面下方留出大片空白却把内容区压缩在固定 `max-h-*` 盒子中；窄视口与页面放大后，主要操作不得被根容器裁切。
2. **弹性滚动传递**：主内容区、画布区、表格区与右侧诊断面板的 flex 祖先使用 `min-h-0`；每个独立区域由自身的滚动容器承载溢出，避免同一区域叠加无意义的小滚动框。画布与数据表可保留必要的双向滚动，抽屉内容独立滚动。
3. **代码与 JSON 预览铺满**：`LightCodeEditor` 与 `LightCodeBlock` 作为面板主体时优先传 `fillHeight`，避免硬编码 `max-h-64` 造成局促滚动条。
4. **表格吸顶与横向溢出**：数据表放在 `min-h-0 flex-1 overflow-auto` 容器内，表头使用 `sticky top-0 z-10 border-b border-slate-200 bg-[#f8fafc]`，`<table>` 使用 `min-w-max w-full`，单元格使用 `whitespace-nowrap`。

### 两套全局外壳（Shell Architecture）

| 外壳类型 | 适用路由 | 结构特征 |
| --- | --- | --- |
| **控制台外壳 (`AppShell`)** | `/flows`、`/connections*`、`/scripts*`、`/executions`、`/variables`、`/api-keys`、`/settings*` | 左侧可折叠导航栏（展开 `w-52` / 收起 `w-14`，顶部 48px 品牌区）+ 右侧全高主区（`min-w-0 flex-1 flex-col overflow-hidden`） |
| **全屏工作台外壳** | `/flows/new`、`/flows/:id/editor|runs|versions`、`/executions/:executionId` | 隐藏全局侧栏以最大化画布与诊断视野；顶部为 `FlowWorkspaceHeader`（52px 三栏居中分段视图切换）或回放顶栏（48px） |

### 五类标准页面模式

#### 1. 分组树 + 卡片网格页（参考：`FlowListPage`、`ScriptsPage`）

用于需要按业务分组筛选的资产目录页。顶栏 `h-12` 放页面标题、筛选器、搜索框与唯一主操作；主体左树 `w-52`（白底 + 右边框），右区 `bg-[#f8fafc]` 承载自适应卡片网格（`grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4`）。

```tsx
<div className="flex h-full w-full flex-col bg-[#f8fafc]">
  <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4">
    <h1 className="whitespace-nowrap text-base font-semibold text-slate-900">页面标题</h1>
    <div className="flex shrink-0 items-center gap-2">
      {/* 搜索框 + 唯一主按钮 */}
    </div>
  </header>

  <div className="flex min-h-0 flex-1 overflow-hidden">
    <aside className="flex w-52 shrink-0 flex-col border-r border-slate-200 bg-white p-2.5">
      {/* 分组树列表 */}
    </aside>
    <section className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[#f8fafc]">
      <div className="min-h-0 flex-1 overflow-auto p-4">
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {/* 卡片列表 */}
        </div>
      </div>
    </section>
  </div>
</div>
```

#### 2. 纯卡片网格目录页（参考：`ConnectionsPage`）

无左侧分组树时，直接以 `h-12` 白底顶栏 + `bg-[#f8fafc]` 弹性滚动卡片区组成（最大 5 列 `2xl:grid-cols-5`），空态采用全高虚线白底容器（`rounded-lg border border-dashed border-slate-200 bg-white`）并附带主引导按钮。

#### 3. 工具栏 + 吸顶数据表页（参考：`ExecutionsPage`、`VariablesPage`、`ApiKeysPage`、`AuditLogsPage`）

全页白底（`bg-white`），顶栏 `h-12` 放置标题、条目计数与筛选/新建操作（若筛选项较多可增设一层 `bg-[#fbfcfe]` 二级筛选条），表格占满全部剩余高度。

```tsx
<div className="flex h-full w-full flex-col bg-white">
  <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-4">
    <div className="flex items-center gap-2.5">
      <h1 className="whitespace-nowrap text-base font-semibold text-slate-900">列表名称</h1>
      <span className="font-mono text-xs text-slate-500 tabular-nums">12 条</span>
    </div>
    <div className="flex shrink-0 items-center gap-2">{/* 筛选与主操作 */}</div>
  </header>

  <div className="min-h-0 flex-1 overflow-auto">
    <table className="min-w-max w-full text-left text-xs">
      <thead className="sticky top-0 z-10 border-b border-slate-200 bg-[#f8fafc] text-slate-500">
        <tr>
          <th className="whitespace-nowrap px-4 py-2.5 font-medium">列名</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        <tr className="hover:bg-[#f8fbff]">
          <td className="whitespace-nowrap px-4 py-2.5 text-slate-800">单元格内容</td>
        </tr>
      </tbody>
    </table>
  </div>
</div>
```

#### 4. 标签页表单与配置详情页（参考：`SettingsPage`、`ConnectionDetailPage`、`ScriptDetailPage`）

顶栏 `h-12` 左侧放置标题（或返回按钮 + 对象身份）与底边线导航标签（`border-b-2 border-[#2563eb]`），右侧放上下文保存/探活按钮；正文区采用 `min-h-0 flex-1 overflow-y-auto p-6`，水平表单使用 `max-w-3xl space-y-5` 与定宽标签 `w-36 shrink-0` 保证视觉基线对齐。

#### 5. 全屏编排画布与回放工作台（参考：`FlowEditorPage`、`ExecutionReplayPage`）

顶栏在足够宽的桌面视口使用三栏 Grid（`grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]`）：左区返回 + 图标 + 名称与两级纯文本状态元数据；中区居中分段视图切换（编排画布 / 运行轨迹 / 发布记录）；右区上下文动作。主工作区由 `.canvas-dot-bg`（20px 点阵）画布 + 按需展开的右侧面板（节点面板 / 属性配置抽屉 / 桌面宽度 440px 的回放诊断抽屉）组成；可用宽度不足时抽屉宽度不得超过视口，保留可访问的关闭入口。

### 页面验收规则

- 桌面宽度足够时顶栏保持单行（`h-12` 或 `h-13`），**同一决策区域仅保留 1 个品牌蓝主按钮**；窄视口或放大后折叠侧栏、将次要操作收进“更多”，主要操作和导航仍可到达。
- 所有外层与内层卡片间距满足「容器外边距 ≥ 子元素内间距」（如卡片内 `p-4`，图标与正文 `gap-3`，标题与副标题 `mt-0.5`）。
- 加载中、空数据、请求报错三种状态必须完整覆盖；错误提示使用顶栏下方通栏横幅，不遮挡表单既有输入。
- 窄视口、长文案与浏览器 200% 放大下，表格与画布可在所属区域横向滚动；按钮/Tab 保持完整可达，截断的标题/路径能通过键盘或详情获取完整内容。

---

## Elevation & Depth

ApiCenter 主体采用**扁平 1px 细线分层**，拒绝多层堆叠阴影与毛玻璃泛滥。阴影仅用于表达悬停反馈、浮层菜单、画布悬浮操作与模态对话框。

| 层级 | Tailwind 阴影与边框 | Z-Index 区间 | 使用场景 |
| --- | --- | --- | --- |
| Level 0（底板） | 无阴影，`bg-[#f8fafc]` 或 `.canvas-dot-bg` | `z-0` | 卡片网格底板、编排画布背景 |
| Level 1（结构面） | 无阴影，`border border-slate-200 bg-white` | `z-0` / `z-10`（吸顶表头） | 侧边栏、顶栏、卡片静默态、代码面板、右侧抽屉 |
| Level 2（交互浮起） | `shadow-xs` / `shadow-sm` + `border-blue-300` | `z-10` | 卡片悬停、画布选中节点、分段 Tab 激活项、节点快捷浮动条 |
| Level 3（菜单与弹层） | `shadow-lg` + `border border-slate-200 bg-white` | `z-20` – `z-40` | 卡片 `···` 更多菜单、下拉选择器、画布定位器 |
| Level 4（模态对话框） | `shadow-lg` / `shadow-2xl` + 遮罩 `bg-slate-900/35 backdrop-blur-[2px]` | `z-50`（业务弹窗）/ `z-[100]`（全局解锁弹窗） | 新建分组/变量/凭证弹窗、连接创建向导、`AdminUnlockModal` |

### 动效与响应预算

- **常规交互 ≤ 150ms–200ms**：颜色、边框与显隐切换使用 `transition-colors` / `transition-all` / `duration-150`；仅对 `color`、`background-color`、`border-color`、`opacity`、`transform`、`box-shadow` 做过渡，禁止对大区域表格或画布树做昂贵几何动画。
- **零延迟内容可用**：所有页面主内容、按钮与数据不依赖滚动入场动画，挂载即立即可交互。
- **关闭动画兼容**：遵守用户 `prefers-reduced-motion` 偏好，禁用状态或状态切换不依赖动画回调驱动逻辑。

---

## Shapes

整体采用清晰、克制的工程圆角体系，严格遵循嵌套圆角几何关系（$r_{\text{inner}} \le r_{\text{outer}} - \text{padding}$）。

```yaml
rounded:
  none: 0px
  xs: 4px
  sm: 6px
  md: 8px
  lg: 12px
  full: 9999px
```

| 令牌 | 数值 | Tailwind 类名 | 适用组件 |
| --- | --- | --- | --- |
| `xs` | `4px` | `rounded` | 图标微按钮（折叠、复制、更多、删除）、紧凑下拉框 |
| `sm` | `6px` | `rounded-md` | 标准按钮、输入框、选择器、侧边栏导航项、分组树项、分段 Tab 内部项、内联错误提示 |
| `md` | `8px` | `rounded-lg` | 目录卡片、代码编辑器/预览块、连接器/触发器图标方块、下拉菜单、分段 Tab 外轨道、抽屉输入框 |
| `lg` | `12px` | `rounded-xl` | 画布步骤节点卡片、条件/循环/异常嵌套容器、模态弹窗外壳 |
| `full` | `9999px` | `rounded-full` | 6px 运行状态圆点（仅用于实时/执行状态）、细滚动条滑块 |

---

## Components

组件令牌以 YAML 表达核心视觉契约，所有引用均来自上文 `colors`、`typography`、`spacing` 与 `rounded` 定义。

```yaml
components:
  button-primary: { backgroundColor: '{colors.primary}', textColor: '{colors.on-primary}', typography: '{typography.body-md-medium}', rounded: '{rounded.sm}', height: '{spacing.control-height}', padding: '6px 12px' }
  button-primary-hover: { backgroundColor: '{colors.primary-hover}', textColor: '{colors.on-primary}' }
  button-secondary: { backgroundColor: '{colors.surface}', borderColor: '{colors.outline}', borderWidth: 1px, textColor: '{colors.on-surface-secondary}', typography: '{typography.body-md-medium}', rounded: '{rounded.sm}', height: '{spacing.control-height}', padding: '6px 12px' }
  button-secondary-hover: { backgroundColor: '{colors.surface-layout}', textColor: '{colors.on-surface}' }
  button-ghost: { backgroundColor: 'transparent', textColor: '{colors.on-surface-secondary}', typography: '{typography.body-md-medium}', rounded: '{rounded.sm}', padding: '6px 8px' }
  button-danger-ghost: { backgroundColor: 'transparent', textColor: '{colors.error-text}', typography: '{typography.body-md-medium}', rounded: '{rounded.sm}', padding: '6px 8px' }
  input: { backgroundColor: '{colors.surface}', borderColor: '{colors.outline}', borderWidth: 1px, textColor: '{colors.on-surface-body}', typography: '{typography.body-md}', rounded: '{rounded.sm}', height: '{spacing.control-height}', padding: '6px 12px' }
  input-focus: { borderColor: '{colors.primary-focus}' }
  input-disabled: { backgroundColor: '{colors.surface-layout}', textColor: '{colors.on-surface-muted}' }
  nav-item-active: { backgroundColor: '{colors.primary-container}', textColor: '{colors.primary}', typography: '{typography.body-md-medium}', rounded: '{rounded.sm}', padding: '8px 10px' }
  segmented-track: { backgroundColor: '{colors.outline-subtle}', borderColor: '{colors.outline}', borderWidth: 1px, rounded: '{rounded.md}', padding: 2px }
  segmented-item-active: { backgroundColor: '{colors.surface}', textColor: '{colors.primary}', typography: '{typography.section-title}', rounded: '{rounded.sm}', padding: '4px 12px' }
  card: { backgroundColor: '{colors.surface}', borderColor: '{colors.outline}', borderWidth: 1px, textColor: '{colors.on-surface}', rounded: '{rounded.md}', padding: '{spacing.base}' }
  card-hover: { borderColor: '{colors.primary-border}' }
  canvas-node: { backgroundColor: '{colors.surface}', borderColor: '{colors.outline}', borderWidth: 1px, textColor: '{colors.on-surface-body}', rounded: '{rounded.lg}', width: '{spacing.node-card-width}', padding: '10px 12px' }
  canvas-node-selected: { borderColor: '{colors.primary}', boxShadow: '0 0 0 2px #DBEAFE' }
  table-header: { backgroundColor: '{colors.surface-layout}', borderColor: '{colors.outline}', textColor: '{colors.on-surface-muted}', typography: '{typography.body-md-medium}', padding: '10px 16px' }
  code-panel: { backgroundColor: '{colors.surface-code}', borderColor: '{colors.outline}', borderWidth: 1px, textColor: '{colors.on-surface-body}', typography: '{typography.code-sm}', rounded: '{rounded.md}' }
  code-panel-header: { backgroundColor: '{colors.surface-layout}', borderColor: '{colors.outline}', textColor: '{colors.on-surface-muted}', typography: '{typography.caption}', height: 32px, padding: '0px 12px' }
  banner-success: { backgroundColor: '{colors.success-container}', borderColor: '{colors.success-border}', textColor: '{colors.success-text}', typography: '{typography.body-md}', padding: '8px 16px' }
  banner-error: { backgroundColor: '{colors.error-container}', borderColor: '{colors.error-border}', textColor: '{colors.error-text}', typography: '{typography.body-md}', padding: '8px 16px' }
  modal: { backgroundColor: '{colors.surface-elevated}', borderColor: '{colors.outline}', borderWidth: 1px, textColor: '{colors.on-surface-body}', rounded: '{rounded.lg}', padding: '{spacing.lg}' }
```

### 交互状态规范

| 控件 | Default | Hover | Focus / Active | Disabled / Error |
| --- | --- | --- | --- | --- |
| Primary Button | `bg-primary text-primary-foreground` | `hover:bg-blue-700` | `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary` | `disabled:opacity-50` |
| Secondary Button | `border-slate-200 bg-white text-slate-600` | `hover:bg-slate-50 hover:text-slate-900` | `focus-visible:border-[#3b82f6]` | `disabled:opacity-50` |
| Text Input / Select | `border-slate-200 bg-white text-slate-800` | `hover:border-slate-300` | `focus:border-[#3b82f6] focus:outline-none` | 禁用 `disabled:bg-slate-50 disabled:text-slate-500`；错误 `border-rose-300` |
| Grid Card | `border-slate-200/90 bg-white` | `hover:border-blue-300 hover:shadow-sm` + 标题高亮 | 主链接可键盘聚焦并显示 `focus-visible`；更多菜单为独立按钮 | 状态词明确标注 |
| Canvas Node Card | `border-slate-200/90 bg-white` | `hover:border-blue-300` + 快捷操作条浮现 | 节点可键盘聚焦/选择；快捷操作条在 `focus-within` 时同样可见 | 禁用 `.striped-disabled opacity-60`；失败须有文字诊断 |
| Table Row | `bg-white divide-slate-100` | `hover:bg-[#f8fbff]` | 可点击内容由单元格中的链接或按钮承载，显示键盘焦点 | 操作列按钮有可读名称与焦点态 |

### 核心控件标准用法

#### 按钮与顶栏操作组

按钮内图标统一 `h-3.5 w-3.5`，与文案间距 `gap-1` 或 `gap-1.5`；图标尺寸不等于可点击热区。仅图标按钮需要可读名称和清晰焦点态，次要顶栏操作在窄视口进入可键盘访问的“更多”菜单。

```tsx
<div className="flex shrink-0 items-center gap-2">
  <button
    type="button"
    className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-white px-3 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
  >
    取消
  </button>
  <button
    type="button"
    className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50"
  >
    保存配置
  </button>
</div>
```

#### 目录卡片（零胶囊元数据纪律）

卡片采用「主体区（图标方块 + 标题/等宽副标题）+ 1px 细线底栏（状态 + 类型或更多菜单）」结构。**避免在卡片顶部或底部堆叠彩色圆角胶囊标签（Pill Badges）**，多项静态元数据优先以 `·` 分隔，关键状态可使用语义 Badge：

```tsx
<article className="group flex flex-col rounded-lg border border-slate-200/90 bg-white transition-colors hover:border-blue-300 focus-within:border-primary">
  <a href="/flows/example/editor" className="flex items-center gap-3 rounded-t-lg p-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
    <div className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-lg bg-primary text-primary-foreground" aria-hidden="true">
      <Globe className="h-4 w-4" />
      <span className="mt-0.5 text-[9px] font-semibold leading-none opacity-95">HTTP</span>
    </div>
    <div className="min-w-0 flex-1">
      <div className="truncate text-sm font-semibold text-slate-900 group-hover:text-primary">
        订单查询聚合接口
      </div>
      <div className="mt-0.5 truncate font-mono text-xs text-slate-500">
        GET /api/v1/orders/detail
      </div>
    </div>
  </a>
  <div className="mt-auto flex items-center justify-between border-t border-slate-100 px-4 py-2 text-xs">
    <div className="flex items-center gap-1.5 whitespace-nowrap">
      <span className="font-medium text-emerald-700">已发布</span>
      <span className="text-slate-300">·</span>
      <span className="text-amber-700">编辑中</span>
    </div>
    <span className="text-slate-500">HTTP / REST</span>
  </div>
</article>
```

若卡片含“更多”菜单，菜单按钮放在主链接之外，并为按钮提供对象名称；卡片自身不使用点击 `div` 冒充链接。

#### 画布节点与键盘路径

画布节点须能通过键盘聚焦和选择；插入、复制、删除、展开与诊断入口都要有可读名称与可见焦点。悬停才出现的快捷操作在 `focus-within` 时同样显示，截断内容与诊断信息不能只放在 `title` 中。移动节点的交互以主仓库 `doc/13-前端程序设计规范.md` §3.3 为准，提供同级上移/下移的路径；若保留拖动，也不得让拖动成为唯一移动方式。

#### 浅色代码编辑器与只读预览（`LightCodeEditor` / `LightCodeBlock`）

全站所有 JavaScript、SQL、JSON、错误栈与请求载荷均统一复用 `src/app/shared/components/editor/LightCodeEditor.tsx`，**不在浅色工作台中硬插黑色终端块**。

- 编辑器 / 只读块统一由 `h-8` 标题栏（语言/标题 + `·` + 行数 + 一键复制）与 `#fcfdff` 正文区 + `#f6f8fb` 行号槽组成。
- `LightCodeBlock` 通过 `tone="neutral" | "success" | "error"` 表达语义边界。
- 放在独立面板或抽屉主体时，优先传入 `fillHeight` 自动撑满剩余高度。

#### 浮层与反馈选型

| 交互场景 | 选型与边界 |
| --- | --- |
| 简短表单创建 / 危险确认 / 密钥解锁 | 居中 Modal（`max-w-md` 或 `max-w-lg`，`rounded-xl border-slate-200 p-5 shadow-lg`） |
| 保持画布上下文同时编辑节点参数或查看回放载荷 | 右侧固定抽屉（`w-[440px]`，`border-l border-slate-200 bg-white`） |
| 卡片内低频操作（克隆、撤回、删除、跳转） | 局部 Popover 菜单（`w-36 rounded-lg border-slate-200 shadow-lg`，危险项置于底部分割线下方） |
| 页面级操作结果或请求错误 | 顶栏正下方通栏 Banner（`border-b border-emerald-200 bg-emerald-50 text-emerald-700` 或 `border-rose-200 bg-rose-50 text-rose-700`，`px-4 py-2 text-sm`） |
| 画布全屏短时反馈 | 右上/中上轻提示 Toast，2.5–3s 自动消失；字段校验错误须贴近字段展示，不用 Toast 替代 |

### 关键任务状态与下一步动作

| 任务 | 进行中 | 成功 | 失败与恢复 |
| --- | --- | --- | --- |
| 保存草稿 | 操作显示“保存中”并阻止重复提交，保留画布内容 | 显示“已保存”及版本/时间，不把成功 Toast 当作唯一反馈 | 保留“未保存”状态和编辑内容，显示可持续阅读的错误与重试入口 |
| 校验与发布 | 分别显示“校验中”与“发布中”，发布前的诊断可定位节点 | 明示“校验通过”或“已发布”及当前版本 | 标明失败阶段；校验错误贴近字段/节点并可跳转定位，发布失败保留草稿 |
| 调试与运行回放 | 显示进度或加载状态，避免空白被误认为无记录 | 展示运行结果与所选节点状态 | 区分无记录、请求失败与执行失败，提供重试或查看诊断的入口 |

结果消息消失后，持久的状态文字仍须可见；抽屉、弹窗关闭后焦点返回触发控件，失败时焦点可到达错误摘要和对应字段。

---

## Do's and Don'ts

- **Do** 保持全高工作区与按区域滚动：`h-full flex flex-col` + 主区 `flex-1 min-h-0 overflow-auto`，代码/JSON 面板作为主体时启用 `fillHeight`。
- **Don't** 在页面仍有大片空白时给列表、表格或代码预览强加固定 `max-h-60` / `max-h-96` 制造局促的内嵌滚动条。
- **Do** 用纯文本 + `·` 分隔符展示多数静态元数据；关键状态可复用现有语义 `Badge`，同时保留明确状态词，不让类型图标色代替结果。
- **Don't** 在卡片标题上方或顶栏品牌旁堆叠多个装饰性彩色胶囊标签（Pill Badge Sandwich），也不要给每一行静态数据都加装饰性图标或脉冲圆点（`animate-pulse`）。
- **Do** 用留白和 1px 细线（`border-slate-200` / `border-slate-100`）划分层次，单屏保持至多一层卡片边界。
- **Don't** 制作“卡片套卡片套卡片”的嵌套圆角边框，也禁止使用 Bootstrap/AI 风格的粗彩色左边框（`border-l-4`）。
- **Do** 所有数字、耗时、计数、行号与时间戳使用 `tabular-nums`，技术标识符与路径使用 `font-mono`。
- **Don't** 在浅色页面中突然嵌入黑底终端代码块、紫色渐变横幅、半透明玻璃拟态或未绑定的装饰性图标按钮。
- **Do** 按钮文案使用直白、克制的工程动词（“新建编排”“保存配置”“探活”“撤回下线”），危险操作在菜单底部以 `text-rose-700 hover:bg-rose-50` 明确区分。
- **Don't** 在同一页面顶栏堆放多个品牌蓝主按钮，或在主按钮上使用冗长换行文案。

---

## Extension & Maintenance

### 新增页面与模块的接入清单

1. **选择外壳与页面模式**：常规管理页接入 `AppShell` 并对照上文 5 类标准模式选型；全屏画布/诊断页使用独立全高顶栏布局。
2. **复用视觉映射表**：新增流程节点类型时统一在 `src/app/modules/flows/components/canvas/nodeVisuals.ts` 注册图标与色板；新增连接器类型时统一在 `src/app/shared/lib/connectionVisuals.ts` 注册，不在业务组件内散落硬编码色值。
3. **复用代码与文本组件**：凡涉及脚本、SQL、JSON、报错体展示或编辑，直接复用 `LightCodeEditor` / `LightCodeBlock`。
4. **保持图标库一致**：全站统一使用 `lucide-react`，尺寸按层级固定为导航/卡片主图标 `h-4 w-4`、按钮/输入框内嵌图标 `h-3.5 w-3.5`、微操作图标 `h-3 w-3`。
5. **如未来引入暗色主题**：`src/app/styles/tailwind.css` 已声明 `@custom-variant dark`；须增加成对语义表面变量和组件暗色态，禁止使用全局 `!important` 反色覆盖。

### 真源索引（Sources）

文档核对日期：**2026-12-10**；`version: alpha` 表示 Google DESIGN.md 格式版本。产品交互与节点行为以主仓库 `doc/` 为准；以下文件为当前视觉实现的核对入口，调整全局样式、布局骨架或基础视觉映射时应同步更新本文件：

| 规范内容 | 仓库真源 |
| --- | --- |
| 布局与视口铁律 | [AGENTS.md](AGENTS.md) |
| 前端节点、画布交互与回放契约 | 主仓库 `doc/13-前端程序设计规范.md`（独立前端仓库检出不包含此文件） |
| 字体引入与页面元信息 | [index.html](index.html) |
| 全局基础样式、点阵背景、禁用斜纹与滚动条 | [src/app/styles/tailwind.css](src/app/styles/tailwind.css) |
| 全局控制台侧栏外壳 | [src/app/core/layout/AppShell.tsx](src/app/core/layout/AppShell.tsx) |
| 全屏编排三栏顶栏与分段视图切换 | [src/app/modules/flows/components/header/FlowWorkspaceHeader.tsx](src/app/modules/flows/components/header/FlowWorkspaceHeader.tsx) |
| 浅色代码编辑器与 JSON 预览块 | [src/app/shared/components/editor/LightCodeEditor.tsx](src/app/shared/components/editor/LightCodeEditor.tsx) |
| 模态弹窗标准范式 | [src/app/core/layout/AdminUnlockModal.tsx](src/app/core/layout/AdminUnlockModal.tsx) |
| 画布节点卡片与执行回放态样式 | [src/app/modules/flows/components/canvas/FlowCanvas.tsx](src/app/modules/flows/components/canvas/FlowCanvas.tsx)、[src/app/modules/flows/components/canvas/nodeVisuals.ts](src/app/modules/flows/components/canvas/nodeVisuals.ts) |
| 连接器视觉识别映射 | [src/app/shared/lib/connectionVisuals.ts](src/app/shared/lib/connectionVisuals.ts) |
| 五类页面参考实现 | [FlowListPage.tsx](src/app/modules/flows/pages/FlowListPage.tsx)、[ConnectionsPage.tsx](src/app/modules/connections/pages/ConnectionsPage.tsx)、[ExecutionsPage.tsx](src/app/modules/executions/pages/ExecutionsPage.tsx)、[SettingsPage.tsx](src/app/modules/settings/pages/SettingsPage.tsx)、[ExecutionReplayPage.tsx](src/app/modules/executions/pages/ExecutionReplayPage.tsx) |
