# Inline visualizations

In an ordinary chat, use `visualize` to compare data, explain a mechanism, or show how a result changes as the reader adjusts an input. The model places the returned reference on its own line beside the prose it illustrates. A completed reference paragraph can display as the final answer streams when the provider identifies that phase. For a provider that streams unmarked text, the view appears once the turn completes and Pith can identify the final answer. Sliders, filters and tabs update the view locally.

## Built-in components

| Use | Components |
| --- | --- |
| Compare or track change | Horizontal bars, columns, lines and areas. Bars, columns and areas support stacked series. |
| Show composition, distribution or relationships | Pie, doughnut, scatter, bubble, histogram, heatmap, radar, funnel and waterfall charts. |
| Summarize trends, rankings and flow | Box plots, sparklines, rankings and Sankey diagrams. |
| Explain a mechanism | Composable diagrams with labeled shapes, operators, matrices and connections. A grid with a movable highlight can illustrate how a window moves across a matrix. |
| Inspect technical traces | Timing spans for request waterfalls or schedules, flame charts for profiles and structured stack traces. |
| Read locations or exact values | World point maps, tables, numeric readouts, meters and a daily activity calendar. The calendar composes the same beUI HeatCalendar grid and tooltip used in Settings → Usage. |
| Let the reader explore | beUI sliders, checkboxes, tab strips, select filters and step-by-step walkthroughs, plus numeric calculations evaluated from local state. |
| Explain a calculation | Inline and displayed LaTeX with `pith-math`. Formulas use the same offline Temml renderer as chat Markdown. |
| Explore coordinate relationships | Continuous curves on fixed numeric axes, adjustable coefficients and live probes. Equal-scale geometry renders bound points, segments, polygons, and circles. |

Chart series use the app accent and a shared light/dark palette. Shared caption units use the same typography as the rest of the heading. Chinese, Japanese and Korean titles use full-width parentheses without a space, as in `每周付费人数（人）`. Other titles use a space followed by half-width parentheses, as in `Request latency (ms)`. Cartesian charts reserve space for numeric ticks independently of their current values. Filtered data uses a shared numeric scale across selectable states. Categorical row labels, including nested timing spans, have a common leading edge. Sankey stage headings and node labels share a column edge. The beUI tooltip anchors to the visible mark and stays centered when it fits. Keyboard navigation shows the focused value and a touch tap shows its value until focus moves or pointer hover takes over. Rows give visual panels enough width for their labels and wrap them as the chat narrows.

Diagrams use the app's interface typography and continuous corners. A fitting canvas centers in its region. Connectors use open line arrowheads. Outgoing arrows on the same side share one departure point. Inline labels clear the paths, heads, nodes, and other labels. Relationships with insufficient space appear in a readable list below the canvas. Dense diagrams preserve label legibility with horizontal scrolling. The transcript remains the vertical scroll surface. World point maps ship with a schematic equirectangular land outline derived from Natural Earth's public-domain vector data. [Basemap attribution](../src/renderer/public/licenses/natural-earth.txt)

## Authoring contract

The tool declaration asks the model to read the `pith-visualize` skill before use. On startup, development and packaged builds install it and its reference pages under `<Pi agent directory>/skills/pith-visualize/` and register the skill with the session's native Pi resource loader. The installer preserves local edits and the model-invocation preference across upgrades. If the Pi profile cannot be written, the tool points to the bundled location. [Bundled skill and component references](../resources/skills/pith-visualize/SKILL.md)

The active tool contributes a short SDK system-prompt guideline. It asks the model to use a view when it makes a pattern, mechanism, or what-if clearer, even without an explicit request. The guideline also identifies cases where text, equations, or a table suffice. The skill routes the model to complete tool-input templates for office work, development, math tutoring, and writing. To create a custom view, compose supported nodes and supply data or ordered local calculations. TeX source is plain text and renders with Temml's trust disabled. Use a value readout for dynamic calculations next to a formula.

The [validator](../src/main/pi/visualization-document.ts) parses the fragment into typed nodes and checks bindings, datasets, calculations and size. A document can contain standalone graphics and controls are optional. The runtime maps those nodes to beUI controls, semantic markup and charts. The model supplies values and calculations as data. Continuous curves use bounded parsed expressions. Geometry coordinates can be fixed or bound to numeric state or calculations. Both share the same coordinate axes and theme tokens. Each submission is limited to 24 KiB, and an ordinary user turn can commit at most two views. The tool uses the selected model's normal Pi tool pipeline. Its top-level receipt requirement keeps it out of codemode. Plan, child, scheduled and read-only review sessions have no generation grant.

## Conversation and guest lifetime

The committed `toolResult` stores the bounded source. Main projects its reference from the selected SDK branch for both live and restored messages. The final answer resolves top-level reference paragraphs belonging to the current turn. The pinned Responses adapter preserves provider phase metadata from the start of each text item, so adjacent commentary and final text carry separate eligibility. Blank lines delimit each streaming reference, and the end of the completed reply can close its last reference. Partial references, duplicate occurrences, and markers in process text stay hidden. A mounted view retains its guest and controls as the reply grows and completes. Older views without references appear within the settled final answer before delivery and completion controls. The renderer requests a view by session identity and tool-result entry. Main checks that the committed result remains on the selected branch. Compaction can shorten model context while the view stays visible in history. Fork copies the view with the selected branch and starts with default control values. Rewind and Undo reconcile visibility with the restored branch. The bounded local state store keys values by session and receipt and never sends them to the model.

The [visualization host](../src/main/visualization-host.ts) leases a guest in its own memory-only Electron partition. A fixed shell passes validated data to a sandboxed iframe with an opaque origin. The guest has no preload or app bridge. Its private protocol serves bundled assets, while browser requests, navigation, popups, downloads and permissions are constrained in the guest partition. The transcript starts guests as they approach the viewport, with a limit on concurrent starts. The shell fetches the validated data while the iframe loads. The first layout measurement at a usable width reveals the view. Once started, the guest retains its measured height and live control state across scrolling. Removing an entry or leaving the chat releases its guest. Temporary shell or iframe navigation failures retry with a fresh lease, and a failed initial height report is retried within the same guest. The existing HTML file preview uses its own partition and policy.

The measured content height determines the guest height. Table headers and cells use a shared left edge in each column, and numeric values stay on one line. A diagonal wheel gesture over a wide table or diagram moves each scrollport on its own axis. Tabs use the compact beUI underline style used by the desktop. Cartesian charts scale axis captions and label spacing with the app's interface font. A select reports its trigger position and binding through the guest's typed channel. Main resolves the matching options from the committed document, and the app portals a beUI listbox over the transcript without changing the measured height. Replies apply only to the matching open control on the active mount.

## Verification

```sh
npm run typecheck && npm run build
npm test -- --no-prepare --suite visualization,visualization-ui,html-preview,session-persistence,usage-heatmap,tooltip,wheel-gesture,markdown-math,system-prompt --strict-skips
npm test -- --no-prepare --suite visualization-live --strict-skips
PITH_VISUALIZATION_LIVE_SCENARIO=coordinate npm test -- --no-prepare --suite visualization-live --strict-skips
```

The first two visualization suites run offline using the SDK and a local test provider. Set `PI_VISUALIZATION_SCREENSHOT_DIR` to keep the Electron gallery in light and dark themes at wide and narrow layouts. The UI suite also compares geometric positions across scenario changes and verifies label alignment and tooltip anchoring. To check installed resources and guest assets in the distributed layout, run `npm run pack` and point the same UI suite at the unpacked app executable (macOS or Linux).

```sh
PITH_TEST_VISUALIZATION_PACKAGED_EXECUTABLE=/path/to/PithExecutable npm test -- --no-prepare --suite visualization-ui --strict-skips
```

This mode launches the packaged binary with a temporary profile instead of injecting development startup faults. The live suite makes a real provider request with an isolated copy of the configured Pi credentials and model settings. Its coordinate scenario describes the math without naming the tool or tags, then verifies that the model discovers the components and both controls update locally. Set `PITH_VISUALIZATION_PROVIDER` and `PITH_VISUALIZATION_MODEL` to choose a different configured model for that check.
