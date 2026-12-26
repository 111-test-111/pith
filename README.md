# Pith

English | [简体中文](README.zh-CN.md)

Pith is a desktop client for pi-agent, bringing coding conversations, files, terminals and task management into one window. Electron hosts the Pi SDK, with a beUI interface built on React and Tailwind CSS.

## Features

- **Projects and conversations**: organize sessions by folder or start a projectless chat; search history, stream responses, inspect thinking and tools, steer, stop, continue, retry and fork.
- **Inline visualizations**: explore charts, step through diagrams, adjust a calculator or filter a table directly in the reply. The built-in components run offline and follow the selected conversation branch.
- **Files and changes**: mention files, attach inputs and preview code, Markdown, math, notebooks, images and PDFs; review turn changes and diffs, and open files delivered by the agent.
- **Git workbench**: inspect repository changes and history, stage or unstage files, review discard confirmations, commit, switch branches and fetch/pull/push from the right panel.
- **Planning and Rewind**: review a submitted plan before explicitly approving execution; capture checkpoints before user messages, restore files, conversations or both, and undo or redo the latest restore.
- **Parallel work**: task lists, managed background commands, independent subagents and scheduled tasks. Inspect, guide or continue subagent work; schedules run while the app is running and the computer is awake.
- **Work panels**: interactive terminals, an embedded browser and a DAP debugger. Browser agent tools require enabling them in Settings and first-use consent; debugging requires enabling it and installing the relevant adapter.
- **Remote work**: model-controlled persistent SSH terminals with password/key/agent login, keepalives and reconnect, visible in the sidebar. Remote tmux preserves jobs and shell state across disconnects; see [SSH setup](docs/ssh-implementation.md).
- **Models and extensions**: API key / OAuth sign-in, custom providers and models, thinking levels, MCP, Skills and Pi extensions.
- **Run records**: inspect model requests, tool execution, context estimates, token usage and costs, and export execution records.
- **Appearance and language**: English / Simplified Chinese, light / dark / system themes, and accent colors.

## Run from source

You need **Node.js 22.19 or later**, npm and Git. Installation downloads dependencies and Electron. If native dependencies cannot use prebuilt binaries, install your platform's C/C++ build tools. Model requests require a configured provider account or API key.

```bash
npm ci
npm run dev
```

Pith pins Pi SDK 1.10.0. At startup it migrates legacy Azure provider IDs and Kimi Coding base URLs in the active Pi profile. Saved Azure credentials and model selections use `azure`. The Responses transport retains its `azure-openai-responses` name. OpenRouter chat model lists, limits and prices follow the active account.

Pi migrates saved OpenRouter image catalogs. In custom model definitions, use `openrouter-chat-images` for `/chat/completions` and `openrouter-images` for `/images`. Pith leaves explicit API names in user definitions unchanged.

The model picker supports search by name, ID, label or provider. Pi supplies model ranks, labels and thinking levels. Provider settings also support Google AI Ultra sign-in.

Both image routes now share Pi's `openrouter` provider. Update scripts that explicitly named the former `openrouter-native` mirror. Use [Pith's image tool](docs/image-generation.md) for saved files and Pi's codemode image API for inline results. Calling both generates twice.

Install scripts apply compatibility patches for the pinned Pi SDK, prepare the terminal's native helpers and generate file-type icons. Keep these scripts enabled; do not pass `--ignore-scripts`.

After launching, sign in or configure a model under **Settings → Providers**. Open a project folder or create a projectless chat, then select a model and permission mode in the composer. The right panel contains terminals, file previews and the execution trajectory.

Pith reuses Pi's local configuration: sessions live in `~/.pi/agent/sessions/`, authentication in `~/.pi/agent/auth.json`, and custom providers and models in `~/.pi/agent/models.json`. App preferences, browser data and local indexes live in `pi-app/` under the system application-data directory. The Pith rename preserves that directory.

Each projectless chat has its own folder under `~/.pi/agent/workspaces/` (or `workspaces/` in the configured Pi profile). Reopening a chat reuses its files. Forks start with an empty folder. File permissions are unchanged. Full access still permits explicit paths outside the chat folder. Pith leaves files from the former shared `pi-app/workspace/` in place because their owners are unknown. Deleting a chat keeps its working files.

Permission modes primarily constrain local file operations by the app's own tools. Networking, arbitrary extensions / MCP, user terminals and debug targets have separate boundaries. Plan Mode does not provide system-wide or network isolation. See the [development documentation](docs/README.md) for details.

## Development

For Windows and Parallels guests, see the [Windows development guide](docs/windows-development.md).

```bash
npm run dev          # Development mode with HMR
npm run typecheck    # Check main, preload and renderer types
npm run build        # Production build in out/
npm run preview      # Launch the built app
npm run clean        # Remove outputs, caches and generated assets; keep dependencies
```

Run `npm test` for the unified regression suite, or `npm run test:core` / `npm run test:ui` for a specific layer. The runner prepares once, isolates fixtures and writes JSON/JUnit reports and logs to `.test-results/`. Performance and real-provider tests are explicit separate groups. See the [testing guide](docs/testing.md) for selection, prerequisites, CI and coverage limits.

After verification, `npm run clean` returns the checkout to an unbuilt state. The next development or build run regenerates the required file-type icons.

| Directory | Purpose |
| --- | --- |
| `src/main/` | Electron lifecycle, Pi SDK, tools and background services |
| `src/preload/` | Typed IPC exposed through `window.pi` |
| `src/shared/` | Cross-process DTOs and shared protocols |
| `src/renderer/src/` | React UI, state, themes and English / Chinese messages |
| `scripts/` | Asset generation, compatibility preparation and checks |
| `resources/` | Brand SVGs and native packaging icons |
| `docs/` | Architecture, feature boundaries and verification guides |

Use beUI components and place app compositions in `components/app/`. Add every new user-visible string to both the English and Simplified Chinese dictionaries. The main process owns the SDK and system capabilities; the renderer accesses them only through preload IPC. See [AGENTS.md](AGENTS.md) for the full contribution rules.

The interface uses deepseek-harness's radius scale and superellipse(1.5) corners by default. Choose Rounded in Settings → Appearance → Corner style for regular circular arcs. The default icon set is Pith Facet. Facet pairs flat stroke ends with slightly rounded corners. Folded corners identify documents and notes. Detailed icons switch to compact drawings at 16 px and below. Set `VITE_PITH_UI_ICON_FAMILY=facet` for Pith Facet, `dsh` for DSH Icon (DeepSeek Harness), `contour` for Pith Contour, `minimal` for Pith Minimal, `tabler` for Tabler Outline, `lucide` for Lucide, `remix` for Remix, or `legacy` for Hugeicons. The UI pack licenses ship in `src/renderer/public/licenses/`. macOS shortcut symbols use Unicode text, and SVG keyboard artwork ships in `src/renderer/public/lucide-keycaps/`. Brand and provider marks use their own SVGs.

File trees, tabs, attachments and file links share the same artwork lookup. DSH Icon uses the full-color DeepSeek Harness file set. Pith Facet uses the lighter Minimal file icons with 1px strokes at 16px. Minimal uses standard Minimal file icons. Contour and all remaining UI packs use Pith Soft Geometry. The Pith packs follow the app theme. Override the pairing with `VITE_PITH_FILE_ICON_FAMILY=dsh`, `minimal`, `minimal-contour`, `minimal-dsh` or `pith`, or select `untitled-ui` (Material and Untitled UI), `tabler`, `unfancy` or `pierre`. Install, development and production builds generate offline SVGs and licenses in `src/renderer/public/file-icons/`. [File icon resources and maintenance](docs/file-icons.md)

## Packaging

```bash
npm run pack         # Unpacked app for the current platform
npm run dist:mac     # DMG + ZIP
npm run dist:win     # NSIS installer
npm run dist:linux   # AppImage + deb
```

Packaging scripts build first and write artifacts to `dist/`. Configuration covers macOS, Windows and Linux. Validate native dependencies, terminals and sandbox behavior on the target platform before release. The distributor supplies signing and macOS notarization credentials.

`resources/icons/1024x1024.png` is the default appearance exported from OMP GUI's release `OMPAppIcon.icon`. `npm run icons` uses it to regenerate the smaller PNGs and the ICO and ICNS assets. Routine builds use the checked-in icons.

## Documentation and license

[docs/README.md](docs/README.md) indexes the development documentation; [AGENTS.md](AGENTS.md) defines repository contribution rules. Pith uses the [MIT License](LICENSE). Third-party dependencies and assets retain their own licenses.
