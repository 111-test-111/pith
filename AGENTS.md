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
- [SDK and extensions](docs/development/extensions.md) for Pi, loader, prompts, tools, MCP, codemode and debug.
- [Files](docs/development/files.md) for file previews, browser and terminal.

## Cross-cutting constraints

- Main owns Node, Pi and permissions. Renderer uses typed `window.pi` only. Keep IPC DTOs in `src/shared/`, handlers in `src/main/ipc.ts`, bridge in `src/preload/index.ts` and settings in `src/main/settings.ts`.
- Use beUI, app icon adapters and theme tokens. Localize app text in en, zh-CN and Taiwan zh-TW.
- Trust installed SDK declarations. Preserve SDK callbacks. Only `agent_settled` or `pi_error` ends a run. Derive durable state from the complete selected branch. Context transformations affect request copies only.
- Recheck permissions at execution, including nested calls. Preserve Plan read-only restrictions, DSH confinement, child tool ceilings, Rewind leases and explicit successful write evidence. Never restore files via Git.

## Selecting checks

Use `scripts/tests/manifest.mjs` and `npm run test:list` for behavior, layer, area, platform and deadline; do not duplicate the catalog here. Read affected docs/scripts and include adjacent checks for shared boundaries. Required suites use `--strict-skips`; disclose optional adapter/platform gaps. `PI_*_SCREENSHOT_DIR` retains galleries; run performance checks alone. Add observable behavior tests, not redundant source-string or cosmetic-token assertions, and keep helpers out of the standalone catalog.

Do not commit generated `out/`, packaged `dist/`, caches, screenshots, logs or generated file-icon assets. Keep new technical documentation under `docs/`, update its index/links, and avoid duplicating source-owned shapes/token tables or historical handoff notes here.

