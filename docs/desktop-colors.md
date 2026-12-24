# Desktop colors

Pith uses the DeepSeek Harness desktop color system in both light and dark
mode. It is the regular interface, not a separate theme. Settings → Appearance
still controls light, dark or system mode and the twelve accent presets.

## Choosing a color

The imports at the top of `styles.css` are ordered: `theme/palette.css` defines the
ramps, `semantic.css` assigns their roles, `accents.css` defines the paired presets,
and `components.css` maps those roles to beUI and Tailwind. Use roles in app code:

- Confirmations, checked controls and navigation use neutral surfaces. Regular
  actions use colored text; send, queue and stop share a filled icon button.
- For accent text use `action-text` on the canvas, `action-selected` on `action-soft`,
  and `on-action` on `action-fill` for icons. The fill also drives focus. The legacy
  `accent` utility is the neutral selection surface, not the user's chosen hue.
- Status indicators, Git changes, chart categories, terminal ANSI colors and
  [code highlighting](code-highlighting.md) have independent palettes. The
  visualization guest receives action colors through the existing theme bridge.
- Use menu glass for choices and an opaque panel for information or dialogs.
  [Sidebar material](session-sidebar.md#appearance) depends on native window
  state and accessibility preferences. Keep conversation content opaque.

## Edges and shadows

The OS draws the native window shadow. The workspace keeps a one-pixel layout
slot for each divider; `theme/edges.css` paints a single hairline in it without
moving the resize target. Inside a toolbar use `app-divider` with `border-t` or
`border-b`, not a translucent variant of another translucent border.

Ordinary fields and settings cards use a single stroke and no shadow. The chat
composer pairs its outer border with a soft shadow. Elevated panels, menus and
dialogs include their stroke in the shadow; don’t draw a second border. The
session panel uses the stronger shadow only when it covers chat content.

## Preferences and checks

`lib/accent.ts` reads `pi-app:accent` before mounting React and propagates changes
between windows. Missing, unknown or legacy custom values fall back to blue;
explicit presets, including indigo, are preserved. Light message bubbles use
the selected wash; dark bubbles stay neutral.

The `accent` suite samples actual controls and Markdown links in both modes.
Use `sidebar-glass` and `window-chrome` for the native surface, and `visualization-ui`
for updates crossing the guest boundary. See [testing](testing.md).
