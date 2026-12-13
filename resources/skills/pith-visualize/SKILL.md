---
name: pith-visualize
description: Embed charts, adjustable function plots, geometry, and diagrams in Pith when they clarify a comparison, mechanism, or what-if. Includes reusable templates.
---

# Visualizations in Pith

## Decide whether to use a view

Use `visualize` without waiting for an explicit request when the reader can see a useful pattern, follow a mechanism, or test a meaningful choice more easily. Ask what the reader will be able to discover or understand from the view. A static diagram or chart is enough if there is no meaningful input to change. Give a direct answer for a single fact, a routine edit, an exact lookup, or a short derivation that already reads clearly as Markdown or LaTeX. Honor the requested format.

## Start from a template or compose a custom view

| Scenario | Starting points |
| --- | --- |
| Office work | [Office templates](references/office-templates.md) for actuals against targets, budget variance, trade-offs, and schedules |
| Software development | [Development templates](references/development-templates.md) for tracing execution, comparing paths, and assessing release risk |
| Math tutoring | [Math templates](references/math-templates.md) for LaTeX derivations, [function plots](references/function-plots.md) for live curves, and [coordinate geometry](references/geometry.md) for moving constructions |
| Writing and editing | [Writing templates](references/writing-templates.md) for comparing variants against one brief and placing drafts in an editorial schedule |

A template is a complete example tool input. Use the closest structure, replace its illustrative labels and values, and update the takeaway and initial state. If no template fits, build the smallest fragment that answers the question using the component table below. Combine labeled charts, diagrams, tables, formulas, and beUI controls with `pith-stack`, `pith-row`, `pith-tabs`, or `pith-steps`. Use only supported tags and attributes. The tool accepts component data; the model supplies any preprocessing, sample points, or derived values the supported calculations cannot express.

Base factual views on the user's data or observed evidence. Identify illustrative data in the view and retain the distinction between observations, estimates, and assumptions. If the required data or component is unavailable, give the explanation in the requested format using what is known.

## Choose a component

| Reader's task | Component |
| --- | --- |
| Compare named categories | `pith-chart` with `bar` for longer labels or `column` for short, ordered labels |
| Follow changes over time | `line` or `area` |
| Read shares of one total | `pie` or `donut` |
| Inspect a distribution or relationship | `histogram`, `scatter`, `bubble`, or `heatmap` |
| Trace a continuous function or vary its coefficients | `pith-function-plot` on numeric axes, with sliders for the coefficients or probe position |
| Explore how a geometric construction changes | `pith-geometry` with points, segments, polygons, and circles on equal-scale axes |
| Compare distributions or monitor a compact trend | `pith-box-plot` or `pith-sparkline` |
| Rank categories or trace quantities through stages | `pith-ranking` or `pith-sankey` |
| See a daily activity pattern across weeks | `pith-calendar` |
| Compare profiles, follow stages, or explain a running total | `radar`, `funnel`, or `waterfall` |
| Trace an algorithm, system, or tree | `pith-diagram` with nodes, matrices, and connectors |
| Show a formula inline or a displayed step in a derivation | `pith-math` using LaTeX |
| Walk through an algorithm or process in order | `pith-steps` to show each stage with its own text, chart, or diagram |
| Inspect latency, nested calls, or failure evidence | `pith-timing`, `pith-flame-chart`, or `pith-stack-trace` |
| See where observations occurred | `pith-map` with known latitude and longitude |
| Explore a window over an input grid | `pith-grid` with optional row and column bindings |
| Find an exact value or assess progress | `pith-table` for records, `pith-number` for a result, or `pith-meter` for a value in a range |

Read the relevant reference alongside this file when you need the complete attributes or a starting point. Resolve these paths from the directory containing this `SKILL.md`.

- [Chart reference](references/charts.md) covers chart selection, datasets, series, axes, filters, and data constraints.
- [Specialized chart reference](references/advanced-charts.md) covers box plots, sparklines, rankings, and Sankey flows.
- [Diagram reference](references/diagrams.md) covers labelled shapes, operators, matrices, connections, and a convolution diagram.
- [Diagnostics reference](references/diagnostics.md) covers timing spans, flame charts, and stack traces with context.
- [Map reference](references/maps.md) covers offline world maps with point markers.
- [Ready-to-call examples](references/examples.md) covers static shares, filtered comparisons, numeric scatter data, calendar activity, and linked controls.

## Deliver the view

1. Call `visualize` with the component fragment, initial state, and any calculations or data it needs. Write the title, summary, labels, and units in the reply's language. Make the summary a short, standalone takeaway.
2. Put each returned `[pith-view:ID]` in the final answer, on its own unindented line just after the paragraph it illustrates. Leave a blank line above and below the reference so Pith can show the view as soon as the final answer is confirmed. Continue the explanation below it when needed.
3. If validation fails, correct the reported issue before resubmitting. Use one view when it answers the question. A turn can commit up to two views.

## Design for the transcript

- Lead with the relevant control or graphic. Use a short label stating what is being measured and add a unit where it matters. Use nearby prose for interpretation and a title only where it helps the reader identify the view.
- Give the reader a useful initial state. Put shared sliders and filters above the chart, and keep them in place as values change. Use `pith-row` for a few controls that can wrap and `pith-stack` for full-width sections. Use two to four short tab names for peer views with comparable dimensions.
- Plan for a narrow chat pane and larger interface text. Pair visuals in a row when their labels and axes can stay readable side by side. Use a stack for comparisons that need the full width. Keep axis labels, legends, tab names, and diagram text short. Leave open space beside labeled connectors, and use nearby Markdown for a longer explanation. Give a table when exact lookup matters.
- Make the story readable before hovering. Distinguish series with their names, explain diagram colors with text, and state the important numbers or conclusion nearby. Chart marks show exact values on pointer hover and keyboard focus. Tab enters the plot and arrow keys move between marks.
- Give the reader the observation to look for, such as the slow stage in a trace or the point where a result crosses a threshold.
- Provide measurement units, names, and relationships as data. Where a chart or time plot accepts `unit`, supply it once in that attribute and keep its `label` descriptive. Pith formats shared caption units in parentheses as part of the heading. Pith owns typography, theme, connector-label placement, and left alignment for table headers and cells. Choose semantic tones where they help explain grouping or emphasis.

## Tool input

| Field | Value |
| --- | --- |
| `version` | `1` |
| `title` and `summary` | Plain text. Limits are 140 and 800 characters respectively. |
| `html` | A component fragment with an explicit closing tag on every element. Escape text and attribute values such as `&amp;` and `&quot;`. |
| `state` | Optional object of initial string or numeric values. Give each control its own binding. Omit this field or use `{}` for a static view with no constants. |
| `derived` | Optional object of ordered numeric calculations. |
| `data` | Optional object of named row arrays. Row values are strings or finite numbers. |

The input must contain a visual component or a control and fit within 24 KiB as JSON. Field names start with a letter and contain up to 48 letters, digits, underscores, or hyphens. Use up to 24 initial state fields, 24 calculations, 8 coordinate views, and 8 datasets of at most 120 rows and 12 fields per row. Use the listed component tags and attributes. The fragment is parsed as component data.

## Component reference

| Element | Attributes and contents |
| --- | --- |
| `pith-stack`, `pith-row` | Group components vertically or in a responsive row. No attributes. |
| `p`, `strong`, `em`, `code` | Short text and inline emphasis. No attributes. |
| `pith-math` | LaTeX text without delimiters, up to 1024 characters. Use inside a paragraph for inline math or on its own for displayed math. No attributes. |
| `pith-slider` | `label`, `bind`, `min`, `max`, `step`. Set an initial value on a step from `min` or at `max`. Pith displays the current value. |
| `pith-select` | `label`, `bind`, and up to 12 `pith-option` children. Each option has a `label` and a distinct string `value`. Pith opens the list above the transcript. |
| `pith-toggle` | `label` and `bind`. The labelled checkbox changes its string state between `off` and `on`. Use it for an independent yes/no option. |
| `pith-tabs` | `label`, `bind`, and up to 12 `pith-tab` children. Each tab has a `label`, a distinct string `value`, and its own fragment. |
| `pith-steps` | `label`, `bind`, and 2–12 `pith-step` children. Each step has a `label`, distinct string `value`, and its own fragment. Pith displays one panel with Previous and Next navigation. |
| `pith-number` | `label` and `value-ref` naming numeric state or a calculation. |
| `pith-meter` | `label` and numeric `value-ref`. Optional `min`, `max`, and `unit`. The default range is 0–100. The readout shows the actual value, including values outside the filled range. |
| `pith-chart` | See [Chart reference](references/charts.md) for the available kinds and series formats. |
| `pith-function-plot`, `pith-geometry` | Both need a `label` and explicit `x-min`, `x-max`, `y-min`, `y-max`. See the math references above for the curve expressions and geometry primitives. |
| `pith-box-plot`, `pith-sparkline`, `pith-ranking`, `pith-sankey` | See [Specialized chart reference](references/advanced-charts.md) for field mappings and constraints. |
| `pith-calendar` | `label`, `data-ref`, `date`, and `value`. Optionally specify `unit`, `weeks` from 1 to 18, and paired filter attributes. Each row has a unique ISO date (`YYYY-MM-DD`) and a nonnegative integer value. See the [calendar example](references/examples.md). |
| `pith-diagram` | See [Diagram reference](references/diagrams.md) for the canvas, shapes, matrices, and edges. |
| `pith-map` | See [Map reference](references/maps.md) for numeric latitude, longitude and point size. |
| `pith-timing`, `pith-flame-chart`, `pith-stack-trace` | See [Diagnostics reference](references/diagnostics.md) for timed spans, call trees, and source excerpts. |
| `pith-grid` | `label`, `rows`, `columns`, `window-rows`, `window-columns`, and optional numeric `row-ref` and `column-ref`. Grid dimensions range from 1 to 20. The window fits within the grid and clips at the edges. Its center is one-based and starts in the middle when unbound. |
| `pith-table` | `label`, `data-ref`, and up to 8 `pith-column` children. Each column has a `label` and a `field` present on every row. |

Select, tab, and step bindings must start at an existing choice, and a toggle starts at `off` or `on`. Slider, toggle, number, meter, grid, calendar, map, option, and column elements use empty bodies. Dataset-based charts, calendars, maps, and tables accept the paired `filter-field` and `filter-ref` attributes. Name a field on every data row and a string state key such as a select or toggle binding. The empty string includes every row. Other values match the field's string form exactly.

Calculations use `{"op":"…","args":[…]}`. Binary operations are `add`, `sub`, `mul`, and `div`. Unary operations are `round`, `floor`, and `ceil`. Arguments are numeric literals or references like `{"ref":"batchSize"}` to numeric state or an earlier calculation. Check the initial value and slider endpoints, including division denominators.

## Calculator example

```json
{
  "version": 1,
  "title": "Batch size and work batches",
  "summary": "At the initial size of 4, 60 jobs need 15 batches. Increasing the size to 6 meets the 10-batch target.",
  "html": "<pith-stack><pith-slider label=\"Jobs per batch\" bind=\"batchSize\" min=\"1\" max=\"12\" step=\"1\"></pith-slider><pith-chart label=\"Batches\" kind=\"bar\"><pith-series label=\"Current\" value-ref=\"batches\"></pith-series><pith-series label=\"Target\" value-ref=\"target\"></pith-series></pith-chart></pith-stack>",
  "state": { "batchSize": 4, "jobs": 60, "target": 10 },
  "derived": {
    "ratio": { "op": "div", "args": [{ "ref": "jobs" }, { "ref": "batchSize" }] },
    "batches": { "op": "ceil", "args": [{ "ref": "ratio" }] }
  }
}
```
