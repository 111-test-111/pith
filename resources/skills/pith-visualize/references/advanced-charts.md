# Distribution, trend, ranking, and flow

Use these components with the ordinary `visualize` tool. Each takes `label`, `data-ref`, and an optional `unit` suffix. Add `filter-field` and `filter-ref` together when a nearby selection filters the dataset. Every dataset has at most 120 rows. A chart can stand on its own with `"state": {}`.

## Box plot

Use `pith-box-plot` to compare distributions across categories. Give it `category` and either `value` for raw samples or all five field attributes `min`, `q1`, `median`, `q3`, and `max`. Supply at most 20 categories.

- Raw data has one row per observation. Pith calculates quartiles using linear interpolation. The default `whiskers="tukey"` uses the observations within 1.5 interquartile ranges of the box and renders the observations beyond the whiskers as individual points. Use `whiskers="min-max"` to extend the whiskers to both extremes.
- Summaries have one row per category. Supply five numeric values in ascending order and omit the whisker option. Name the statistic and its unit, and mention the sample size in the nearby explanation if it affects the comparison.
- Use an unaggregated histogram instead when the shape or grouping of values matters more than the five-number summary.

```json
{
  "version": 1,
  "title": "Request timing spread",
  "summary": "The existing route is usually close to the fast route, with one 210 ms outlier.",
  "html": "<pith-box-plot label=\"Request time by route\" data-ref=\"requests\" category=\"route\" value=\"time\" unit=\"ms\"></pith-box-plot>",
  "state": {},
  "data": { "requests": [
    { "route": "Fast", "time": 40 }, { "route": "Fast", "time": 43 }, { "route": "Fast", "time": 46 },
    { "route": "Existing", "time": 42 }, { "route": "Existing", "time": 44 }, { "route": "Existing", "time": 45 },
    { "route": "Existing", "time": 48 }, { "route": "Existing", "time": 51 }, { "route": "Existing", "time": 210 }
  ] }
}
```

For a reviewed summary, use this component fragment with rows containing `route`, `low`, `q1`, `mid`, `q3`, and `high`.

```html
<pith-box-plot label="Request time by route" data-ref="summary" category="route" min="low" q1="q1" median="mid" q3="q3" max="high" unit="ms"></pith-box-plot>
```

## Sparkline

Use `pith-sparkline` when an ordered trend needs little space. Specify a numeric `value` field and optionally supply a `category` field for each observation's readout. Order the rows from oldest to newest. Omit the value field on a row to leave a gap. Zero is an observation. Pith displays the latest measured value next to the plot. Use a full line chart where axes, several series, or a visible absolute baseline matter.

```json
{
  "version": 1,
  "title": "Latest queue depth",
  "summary": "The measured queue depth fell from 12 to 4 between Monday and Friday.",
  "html": "<pith-sparkline label=\"Queue depth this week\" data-ref=\"week\" category=\"day\" value=\"depth\"></pith-sparkline>",
  "state": {},
  "data": { "week": [
    { "day": "Monday", "depth": 12 }, { "day": "Tuesday", "depth": 10 }, { "day": "Wednesday" },
    { "day": "Thursday", "depth": 6 }, { "day": "Friday", "depth": 4 }
  ] }
}
```

## Ranking

Use `pith-ranking` to order items by one nonnegative measure. The rows have distinct categories. Set `category` and `value`. Use `sort="ascending"` for lowest first, or omit it for highest first. Exact values remain visible. The first six items appear initially and the reader can expand the list in place. Use a bar chart for signed quantities.

```json
{
  "version": 1,
  "title": "Support topics",
  "summary": "Accounts and exports account for most of the requests in this sample.",
  "html": "<pith-ranking label=\"Requests by topic\" data-ref=\"topics\" category=\"topic\" value=\"requests\"></pith-ranking>",
  "state": {},
  "data": { "topics": [
    { "topic": "Accounts", "requests": 31 }, { "topic": "Exports", "requests": 22 },
    { "topic": "Billing", "requests": 9 }, { "topic": "Sharing", "requests": 8 },
    { "topic": "Notifications", "requests": 5 }, { "topic": "Reports", "requests": 3 },
    { "topic": "Shortcuts", "requests": 2 }
  ] }
}
```

## Sankey

Use `pith-sankey` when an additive quantity follows paths through two to four ordered stages. Give the diagram its weight field in `value`. Put a `pith-stage` child for each stage in reading order, with its `field` and a short `label`.

- Each row represents one complete, distinct path. Use nonblank text at every stage and a positive weight. Where a path ends early, name the outcome at the remaining stage, for example “Did not continue.” Review and aggregate duplicate paths in the data before calling the tool.
- Pith combines common adjacent steps into links. The widths represent the same additive measure across the whole diagram. Hovering or focusing a node highlights links that share one of its paths. Link and node readouts give exact values and their shares of the total.
- Limit each stage to 20 nodes and the chart to 96 distinct adjacent links. When detail would obscure the main routes, split the question into smaller groups or provide a table of complete paths. Keep small terminal outcomes visible when they matter.

```json
{
  "version": 1,
  "title": "Traffic through onboarding",
  "summary": "Search supplied the largest number of visitors who reached activation.",
  "html": "<pith-sankey label=\"Visitors through onboarding\" data-ref=\"paths\" value=\"visitors\"><pith-stage field=\"channel\" label=\"Channel\"></pith-stage><pith-stage field=\"signup\" label=\"Signup\"></pith-stage><pith-stage field=\"outcome\" label=\"Outcome\"></pith-stage></pith-sankey>",
  "state": {},
  "data": { "paths": [
    { "channel": "Search", "signup": "Registered", "outcome": "Activated", "visitors": 67 },
    { "channel": "Search", "signup": "Registered", "outcome": "Inactive", "visitors": 18 },
    { "channel": "Search", "signup": "Left", "outcome": "Did not continue", "visitors": 12 },
    { "channel": "Referral", "signup": "Registered", "outcome": "Activated", "visitors": 36 },
    { "channel": "Referral", "signup": "Registered", "outcome": "Inactive", "visitors": 9 }
  ] }
}
```
