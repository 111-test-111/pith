# Pith

[English](README.md) | 简体中文

Pith 是 pi-agent 的桌面客户端，把代码对话、文件、终端和任务管理放在同一个窗口中。它使用 Electron 承载 Pi SDK，界面由 beUI、React 和 Tailwind CSS 构建。

## 产品功能

- **项目与对话**：按文件夹管理会话，也可直接开始无项目对话；支持搜索历史、流式回复、思考与工具过程、追加指令、停止、继续、重试和分叉。
- **回复内可视化**：在回复里查看图表和讲解图、调整计算参数或筛选表格。内置组件在离线沙箱内运行，视图随所选对话分支显示。
- **文件与变更**：引用文件、添加附件，预览代码、Markdown、数学公式、Notebook、图片和 PDF；查看本轮变更与 diff，接收代理交付的文件。
- **Git 工作台**：在右侧面板查看仓库变更与提交历史、暂存和撤销暂存、确认丢弃、提交、切换分支，以及获取、拉取和推送。
- **计划与回退**：先提交计划，再明确批准执行；在用户消息前保存检查点，支持文件、对话或组合回退，以及最近一次回退的撤销和重做。
- **并行工作**：任务清单、受管理的后台命令、独立子代理及定时任务。可查看子代理进度、引导或继续其工作；定时任务在应用运行且电脑唤醒时执行。
- **工作面板**：交互式终端、内嵌浏览器和 DAP 调试器。浏览器代理工具需在设置中启用并取得首次使用授权；调试器需启用并安装对应的调试适配器。
- **远程工作**：模型可使用持久 SSH 终端，通过密码文件、密钥或 SSH Agent 登录，支持保活与断线重连，过程显示在侧栏。远程 tmux 保留断线期间的任务和 shell 状态，详见 [SSH 使用说明](docs/ssh-implementation.md)。
- **模型与扩展**：API Key / OAuth 登录，自定义模型与供应商，思考级别、MCP、Skills 和 Pi 扩展管理。
- **运行记录**：查看模型请求、工具执行轨迹、上下文估算、Token 用量和费用，导出执行记录。
- **外观与语言**：中文 / English、浅色 / 深色 / 跟随系统和强调色。

## 从源码运行

需要 **Node.js 22.19 或更高版本**、npm 和 Git。安装会下载依赖及 Electron；若原生依赖无法使用预编译包，还需要对应平台的 C/C++ 编译工具链。模型请求需要已配置的供应商账号或 API Key。

```bash
npm ci
npm run dev
```

Pith 使用 Pi SDK 1.10.0。首次启动时会迁移当前 Pi 配置中的旧 Azure 供应商标识和 Kimi Coding 接口地址。Azure 凭据和已选模型改用 `azure`，Responses 接口协议沿用 `azure-openai-responses`。OpenRouter 对话模型、上下文上限和价格随当前账号更新。

Pi 会迁移已缓存的 OpenRouter 图片模型目录。自定义模型中，`/chat/completions` 对应 `openrouter-chat-images`，`/images` 对应 `openrouter-images`。Pith 会保留用户显式填写的 API 名称。

模型选择器支持按名称、ID、标签和供应商搜索。模型排序、标签和思考档位来自 Pi，供应商设置支持 Google AI Ultra 登录。

两个图片端点共用 Pi 的 `openrouter` 供应商。脚本若显式指定了旧镜像 `openrouter-native`，请改用 `openrouter`。保存文件用 [Pith 图片工具](docs/image-generation.md)，脚本内联展示可用 Pi 的 codemode 图片接口。两者都调用会生成两次。

安装脚本会应用当前 Pi SDK 版本的兼容补丁、准备终端原生辅助程序，并生成文件类型图标。不要使用 `--ignore-scripts` 跳过这些步骤。

启动后，在「设置 → 供应商」登录或配置模型；打开项目文件夹，或直接创建无项目对话，再从输入框选择模型和权限模式开始工作。终端、文件预览及执行轨迹位于右侧面板。

每个无项目会话都有独立的工作目录，默认在 `~/.pi/agent/workspaces/` 下。自定义 Pi 配置目录时，使用其中的 `workspaces/`。重新打开会话会沿用原目录，分叉会话从空目录开始。文件权限保持不变，完全访问模式下仍可通过指定路径访问其他目录。旧版 `pi-app/workspace/` 里的共享文件无法确定归属，因此保留在原处。删除会话时也会保留工作文件。

Pith 复用 Pi 的本地配置：会话位于 `~/.pi/agent/sessions/`，认证位于 `~/.pi/agent/auth.json`，自定义供应商与模型位于 `~/.pi/agent/models.json`。应用偏好、浏览器数据和本地索引保存在系统应用数据目录中的 `pi-app/`；重命名为 Pith 后继续沿用该目录。

权限模式主要约束应用自带工具的本地文件操作；网络、任意扩展 / MCP、用户终端和调试目标有各自的边界。Plan Mode 也不是整机或网络隔离。具体行为见[开发文档](docs/README.md)。

## 开发

Windows 及 Parallels 虚拟机的环境准备和启动步骤见 [Windows 开发指南](docs/windows-development.md)。

```bash
npm run dev          # 开发模式，支持 HMR
npm run typecheck    # 检查主进程、preload 和 renderer 类型
npm run build        # 生产构建，输出到 out/
npm run preview      # 启动已构建的应用
npm run clean        # 清理构建、打包、缓存及生成资源，保留依赖
```

运行 `npm test` 执行统一回归测试，或用 `npm run test:core` / `npm run test:ui` 选择测试层级。运行器统一准备构建、隔离测试环境，并将 JSON/JUnit 报告与日志写入 `.test-results/`。性能与真实模型测试需要单独选择。运行依赖、CI 与覆盖边界见[测试指南](docs/testing.md)。

验证完成后可运行 `npm run clean` 回到未构建状态；下次开发或构建会自动重新生成所需的文件类型图标。

| 目录 | 用途 |
| --- | --- |
| `src/main/` | Electron 生命周期、Pi SDK、工具与后台服务 |
| `src/preload/` | 通过 `window.pi` 暴露类型化 IPC |
| `src/shared/` | 跨进程 DTO 和公共协议 |
| `src/renderer/src/` | React 界面、状态、主题及中英双语文本 |
| `scripts/` | 资源生成、兼容准备与验证脚本 |
| `resources/` | 品牌 SVG 和打包所需的原生图标 |
| `docs/` | 保留的架构、功能边界及验证说明 |

界面组件使用 beUI，应用组合放在 `components/app/`；所有新增用户可见文字同时加入英文与简体中文词典。主进程负责 SDK 和系统能力，renderer 仅通过 preload 的 IPC API 访问它们。完整约束见 [AGENTS.md](AGENTS.md)。

界面默认使用 deepseek-harness 的圆角刻度与 superellipse(1.5) 超椭圆圆角，可在「设置 → 外观 → 圆角风格」中切换为普通圆角。默认图标集为 Pith Facet（切面）。图标采用平切线端和微小圆角，文件和便签保留折角。画布宽度为 16 px 或更小时，细节较多的图标自动使用紧凑版。开发或构建时可用 `VITE_PITH_UI_ICON_FAMILY=facet` 指定 Pith Facet，设置 `dsh` 可使用 DSH Icon（DeepSeek Harness），设置 `contour` 可使用 Pith Contour，设置 `minimal` 可使用 Pith Minimal，设置 `tabler` 可使用 Tabler Outline，设置 `lucide` 可恢复 Lucide，设置 `remix` 可使用 Remix，设置 `legacy` 可使用 Hugeicons。UI 图标许可证随应用打包在 `src/renderer/public/licenses/`。macOS 快捷键使用 Unicode 字符，SVG 键帽资源位于 `src/renderer/public/lucide-keycaps/`。品牌与供应商标记各自使用专属 SVG。

文件树、标签页、附件和文件链接共用图标映射。DSH Icon 默认搭配 DeepSeek Harness 原版彩色文件图标。Facet 默认搭配细线版 Minimal，在 16 px 文件树中使用 1 px 线宽。Minimal 界面使用标准版 Minimal 文件图标。Contour 和其余界面默认使用 Pith 柔和几何图标。Pith 系列文件图标随应用切换深浅配色。构建或开发时可以通过 `VITE_PITH_FILE_ICON_FAMILY` 单独指定 `dsh`（DeepSeek Harness）、`minimal`（标准版）、`minimal-contour`（Contour 版）、`minimal-dsh`（细线版）、`pith`（柔和几何）、`untitled-ui`（Material 和 Untitled UI 组合）、`tabler`、`unfancy` 或 `pierre`。安装、开发和构建会在 `src/renderer/public/file-icons/` 离线准备 SVG 和许可证。[文件图标资源与维护说明](docs/file-icons.md)

## 打包

```bash
npm run pack         # 当前平台的未安装应用
npm run dist:mac     # DMG + ZIP
npm run dist:win     # NSIS 安装包
npm run dist:linux   # AppImage + deb
```

打包脚本会先构建，产物写入 `dist/`。配置覆盖 macOS、Windows 和 Linux；发布前在目标平台验证原生依赖、终端及沙箱行为。代码签名和 macOS 公证凭据由发布者提供。

`resources/icons/1024x1024.png` 从 OMP GUI 正式版的 `OMPAppIcon.icon` 导出，采用默认外观。运行 `npm run icons` 可用它重新生成较小尺寸的 PNG，以及 ICO 和 ICNS。日常构建直接使用已纳入版本控制的图标。

## 文档与许可

[docs/README.md](docs/README.md) 提供开发文档入口；[AGENTS.md](AGENTS.md) 是仓库协作规范。项目采用 [MIT License](LICENSE)，第三方依赖与资源遵循各自许可证。
