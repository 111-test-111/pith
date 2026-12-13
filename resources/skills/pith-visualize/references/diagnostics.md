# Timing and diagnostic views

Use these widgets when relative timing, nested execution, or the original failure location helps the reader understand a performance result or error report. Copy observed times, frames, and source excerpts from the available evidence. For a teaching example, say that the numbers are illustrative in the title or summary.

| Reader's task | Component |
| --- | --- |
| Compare request spans, overlapping jobs, waits, or project phases on one clock | `pith-timing` |
| Inspect the chronological call hierarchy of one thread or profile | `pith-flame-chart` |
| Inspect reported error frames and switch between source excerpts | `pith-stack-trace` |

## Spans and call hierarchy

Both `pith-timing` and `pith-flame-chart` take a `label`, an optional `unit` (default `ms`), and an optional positive `total` covering the latest span end. Times are relative to zero. Supply the time unit once. The timing view displays one row per span in supplied order with a shared left edge. The flame chart uses rows for call depth. Hover or use Tab and arrow keys for the parent, time range, and duration. The separate [`pith-chart` waterfall](charts.md) illustrates cumulative changes to a total.

Use explicit closing tags and write each span as `pith-span` with an empty body.

| Attribute | Value |
| --- | --- |
| `id` | A unique ID starting with a letter, followed by up to 47 letters, digits, underscores or hyphens. |
| `label` | The operation, task, or function name (up to 140 characters). |
| `start`, `duration` | Nonnegative decimals with up to six fractional digits. Spans must end by 1,000,000,000. A timing span can have zero duration, which displays a milestone. Flame chart durations are positive. |
| `parent` | Optional ID of the containing operation or call. Declare a hierarchy up to 12 levels deep. Use timing for concurrent spans. In a flame chart, each child fits its parent interval and siblings, including roots, occupy disjoint intervals. |
| `group` | Optional shared service, resource, or function category (up to 60 characters). Pith gives grouped spans a shared color and includes the group in the readout. |
| `tone` | Optional `neutral`, `accent`, `red`, `green`, `blue`, `amber`, `violet`, or `cyan` to highlight a span or override its group color. |
| `detail` | Optional evidence or context for the readout (up to 240 characters). |

Use up to 32 timing spans or 96 flame chart spans. For sampled CPU profiles, convert consecutive samples with a shared stack prefix into intervals for that prefix. Omit idle intervals from the bars and keep their time in `start` and `total`. Use chronological order and identify the data as sampled. For asynchronous traces with overlapping sibling spans, use `pith-timing`.

### Request timing

```json
{
  "version": 1,
  "title": "Orders request timing",
  "summary": "Database work occupies 80 ms of the 120 ms request, with the cache lookup running in parallel.",
  "html": "<pith-timing label=\"Orders request timing\" unit=\"ms\"><pith-span id=\"request\" label=\"GET /orders\" group=\"API\" start=\"0\" duration=\"120\"></pith-span><pith-span id=\"database\" parent=\"request\" label=\"Query orders\" group=\"Database\" start=\"10\" duration=\"80\"></pith-span><pith-span id=\"cache\" parent=\"request\" label=\"Get customer\" group=\"Cache\" start=\"20\" duration=\"15\"></pith-span></pith-timing>"
}
```

### Main-thread profile

```json
{
  "version": 1,
  "title": "Sampled main-thread profile",
  "summary": "Rendering is the active root for the first 4 ms. Layout accounts for the first 2 ms, painting for 1 ms, and the final millisecond is idle.",
  "html": "<pith-flame-chart label=\"Sampled main-thread profile\" total=\"5\"><pith-span id=\"render\" label=\"renderOrder\" start=\"0\" duration=\"4\" group=\"JavaScript\"></pith-span><pith-span id=\"layout\" parent=\"render\" label=\"layoutRows\" start=\"0\" duration=\"2\" group=\"Layout\"></pith-span><pith-span id=\"paint\" parent=\"render\" label=\"paintRows\" start=\"3\" duration=\"1\" group=\"Paint\"></pith-span></pith-flame-chart>"
}
```

## Stack traces

Use `pith-stack-trace` with `label`, `name` (up to 100 characters), and `message` (up to 600). Include 1–32 `pith-frame` children, starting at the frame nearest the failure. Pith selects the first frame initially. Select a different frame to see its full location and any supplied source excerpt.

Each `pith-frame` requires `label` (up to 140 characters). Optional `file` (up to 240 characters) is a plain-text path or module identifier. A location accepts one-based `line` and `column` numbers up to 10,000,000. Specify `file` with `line`, and `line` with `column`. The default `kind` is `app`. Mark library and framework frames with `kind="runtime"` to reduce their emphasis.

For source code you have already obtained, put up to 12 `pith-source-line` children in that frame. Each has `line` and `text` (one source line, up to 300 characters, including leading spaces). Use a separate child for each consecutive source line. Include the frame's location in the excerpt so Pith can highlight the right line. Escape attribute values such as double quotes and less-than signs. File paths are displayed as text, and the supplied excerpt is the source shown in the view.

### A missing field

```json
{
  "version": 1,
  "title": "Missing order total",
  "summary": "The error originates in order_total, where the record is indexed by a missing total key.",
  "html": "<pith-stack-trace label=\"Failure location\" name=\"KeyError\" message=\"'total'\"><pith-frame label=\"order_total\" file=\"orders.py\" line=\"2\" column=\"12\"><pith-source-line line=\"1\" text=\"def order_total(order):\"></pith-source-line><pith-source-line line=\"2\" text=\"    return order['total']\"></pith-source-line></pith-frame><pith-frame label=\"show_order\" file=\"orders.py\" line=\"5\" column=\"12\"></pith-frame><pith-frame label=\"handle_request\" file=\"framework.py\" line=\"64\" kind=\"runtime\"></pith-frame></pith-stack-trace>"
}
```
