# AGENTS.md — pi-app

Pith is an Electron coding-agent client: Pi SDK (`@earendil-works/pi-coding-agent`, 1.10.0) in main, React/beUI in renderer. Read [README.md](README.md) for setup and [docs/README.md](docs/README.md) for implementation details. Keep this file focused on development rules.

## Build and verification

```bash
npm run dev          # electron-vite with HMR
npm run typecheck    # main/preload and renderer
npm run build        # production output in out/
npm run preview      # run the built app
```

Always run `npm run typecheck && npm run build` after changes, then affected suites through `npm test -- --no-prepare --suite <id>`. `npm test` prepares and runs standard suites; `npm run test:list` lists the source-owned catalog. Checks use fixtures/Electron/CDP and Node assertions. Missing adapters are SKIP, not coverage. See [testing](docs/testing.md) for layers, reports and CI. For an unbuilt delivery, verify before removing output.

Keep electron-vite/Vite/React-plugin peer compatibility. Main/preload/workers remain ESM `.mjs`, with `out/main/index.mjs` as the explicit entry. Use `npm run preview` for the correct userData directory; if Electron installation was skipped, run `node node_modules/electron/install.js`. Preparation scripts patch the pinned SDK, restore the macOS PTY helper mode and generate file icons; review patches on SDK upgrades.

## Rules by task

Before editing, read every matching contributor guide, including adjacent boundaries. Their rules apply in full.

- [Architecture](docs/development/architecture.md) for main/renderer ownership, typed IPC, settings, sessions, startup and shutdown.
- [UI](docs/development/ui.md) for renderer changes, beUI, icons, motion, geometry, forms, composer and transcript.
- [Sessions](docs/development/sessions.md) for SDK events, branches, queues, tools, background work, subagents, scheduling and usage.
- [Safety](docs/development/safety.md) for permissions, Plan, Rewind, images, context budgets, recording and replay.
- [SDK and extensions](docs/development/extensions.md) for Pi, loader, prompts, tools, MCP, codemode, Jev and debug.
- [Files](docs/development/files.md) for file previews, browser and terminal.

## Cross-cutting constraints

- Main owns Node, Pi and permissions. Renderer uses typed `window.pi` only. Keep IPC DTOs in `src/shared/`, handlers in `src/main/ipc.ts`, bridge in `src/preload/index.ts` and settings in `src/main/settings.ts`.
- Use beUI, app icon adapters and theme tokens. Localize app text in en, zh-CN and Taiwan zh-TW.
- Trust installed SDK declarations. Preserve SDK callbacks. Only `agent_settled` or `pi_error` ends a run. Derive durable state from the complete selected branch. Context transformations affect request copies only.
- Recheck permissions at execution, including nested calls. Preserve Plan read-only restrictions, DSH confinement, child tool ceilings, Rewind leases and explicit successful write evidence. Never restore files via Git.

## Selecting checks

Use `scripts/tests/manifest.mjs` and `npm run test:list` for behavior, layer, area, platform and deadline; do not duplicate the catalog here. Read affected docs/scripts and include adjacent checks for shared boundaries. Required suites use `--strict-skips`; disclose optional adapter/platform gaps. `PI_*_SCREENSHOT_DIR` retains galleries; run performance checks alone. Add observable behavior tests, not redundant source-string or cosmetic-token assertions, and keep helpers out of the standalone catalog.

Do not commit generated `out/`, packaged `dist/`, caches, screenshots, logs or generated file-icon assets. Keep new technical documentation under `docs/`, update its index/links, and avoid duplicating source-owned shapes/token tables or historical handoff notes here.

<!-- proma:memory:start -->
## 记忆维护

- **个人层（常驻）**：[user_profile.md](</Users/jcy/.proma/memory/user_profile.md>)，跨项目共享，仅记录换个项目也成立的个人背景与稳定偏好。
- **项目护栏层（常驻）**：本文件（AGENTS.md，预算 ≤4000 非空白字符），仅保留不看就会在本项目犯错的子项目结构、常用命令与全局红线；具体模块细节、排障经过和某日状态快照一律下沉到项目 memory/。
- **专题手册层（按需）**：[MEMORY.md](</Users/jcy/.proma/agent-workspaces/pi-app/memory/MEMORY.md>) 仅维护一行一条的场景路由索引（预算 ≤3500 字符，不写长篇结论摘要），详细主题按索引按需读取；过期或已合并的存量文件（含历史 project-preferences.md）通过可恢复归档移出有效入口。读取不等于核验，不编造用户事实。
<!-- proma:memory:end -->
