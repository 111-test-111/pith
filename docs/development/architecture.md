# Ownership and process boundaries

| Area | Owner |
| --- | --- |
| IPC data | `src/shared/types.ts` and dedicated `src/shared/` protocols |
| SDK sessions, events, snapshots, admission | `src/main/pi/manager.ts` |
| App settings | `src/main/settings.ts` (`AppSettings` is the single source of truth) |
| IPC handlers / bridge | `src/main/ipc.ts` / `src/preload/index.ts` |
| Renderer state | `src/renderer/src/state/pi-store.ts` |
| App compositions / Settings registry | `src/renderer/src/components/app/` / `settings/SettingsPage.tsx` |
| Vendored beUI | `components/motion/`, `components/agents/`, `components/charts/` and their helpers |
| Theme, geometry, transcript rhythm | `src/renderer/src/styles.css` and the corresponding `lib/` token modules |

Paths below use renderer/main-relative shorthand where clear.

- Renderer uses only typed `window.pi`, never Electron/Pi imports. New IPC needs shared DTOs, main handlers and preload methods. Main owns Node/process work and sends data; renderer composes UI prose.
- `AppSettings` lives at `<userData>/app-settings.json`; do not duplicate its shape. Active cwd drives sessions, file indexing and commands; known folders are presentation state. Projectless chats use `main/pi/default-workspace.ts` to allocate a separate working directory under the current Pi profile's `workspaces/`. Directory selection leaves sandbox permissions unchanged. A fork receives an empty directory. Reopen, the pending draft and subagents retain the owning task's directory. Unbound rooms have one directory per room. Keep private paths out of project lists and group these chats together in search before pagination.
- Legacy `<userData>/workspace` headers resolve through Pi's cwd override. Derive the directory from the owning session ID and preserve the original JSONL and shared files. Child recovery must check the original session store because historical header paths can differ from the runtime cwd.
- Startup uses the saved active session and configured preference, with deterministic folder fallback; never select the boot session from incidental file mtimes.
- Publish restored sessions before extension startup finishes; `lifecyclePromise` gates prompts/catalog/reload, and `initializing`/`session_initialized` release send without losing drafts. Every session owns its mutable loader/runtime; dispose with `session_shutdown` before invalidation.
- Quit is bounded and idempotent (`main/shutdown.ts`); stop admission before cleanup, stop the scheduler before sessions, and never let repeated Quit bypass cleanup or task wakes restart work.
