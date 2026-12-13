# Ready-to-call examples

Each JSON block is a complete `visualize` input. Replace the data and labels with the user's subject and language. For a larger diagram with repeated color-coded matrices and an operator, see the [convolution example](diagrams.md).

## Static share of a total

A donut presents the observed shares. The summary states the comparison in text. An empty `state` indicates that the view has no controls.

```json
{
  "version": 1,
  "title": "Support tickets by channel",
  "summary": "Email accounted for 60 of the 100 tickets.",
  "html": "<pith-chart label=\"Tickets by channel\" kind=\"donut\" data-ref=\"tickets\" category=\"channel\" value=\"count\"></pith-chart>",
  "state": {},
  "data": {
    "tickets": [
      { "channel": "Email", "count": 60 },
      { "channel": "Chat", "count": 25 },
      { "channel": "Phone", "count": 15 }
    ]
  }
}
```

## Filter a comparison between periods

A select filters the dataset by site. Each period uses two stacked columns of the same unit. Since each site has its own row for each week, the initial filter selects one site.

```json
{
  "version": 1,
  "title": "Completed orders by site and week",
  "summary": "At the North site, the second week completed more orders and a larger share went through self-service.",
  "html": "<pith-stack><pith-select label=\"Site\" bind=\"site\"><pith-option label=\"North\" value=\"north\"></pith-option><pith-option label=\"South\" value=\"south\"></pith-option></pith-select><pith-chart label=\"Weekly orders\" kind=\"column\" mode=\"stacked\" data-ref=\"orders\" category=\"week\" filter-field=\"site\" filter-ref=\"site\"><pith-series label=\"Self-serve\" field=\"selfServe\"></pith-series><pith-series label=\"Assisted\" field=\"assisted\"></pith-series></pith-chart></pith-stack>",
  "state": { "site": "north" },
  "data": {
    "orders": [
      { "site": "north", "week": "Week 1", "selfServe": 14, "assisted": 9 },
      { "site": "north", "week": "Week 2", "selfServe": 22, "assisted": 8 },
      { "site": "south", "week": "Week 1", "selfServe": 11, "assisted": 14 },
      { "site": "south", "week": "Week 2", "selfServe": 15, "assisted": 12 }
    ]
  }
}
```

## Relate two measurements

A scatter uses exact numeric x-coordinates. Use short names to identify the points in the readout.

```json
{
  "version": 1,
  "title": "Build time against worker count",
  "summary": "Build time drops sharply when adding the first few workers and improves more slowly after four.",
  "html": "<pith-chart label=\"Build measurements\" kind=\"scatter\" data-ref=\"builds\" category=\"run\" x=\"workers\" value=\"seconds\" x-label=\"Workers\" y-label=\"Build time\" unit=\"s\"></pith-chart>",
  "state": {},
  "data": {
    "builds": [
      { "run": "A", "workers": 1, "seconds": 95 },
      { "run": "B", "workers": 2, "seconds": 55 },
      { "run": "C", "workers": 4, "seconds": 32 },
      { "run": "D", "workers": 8, "seconds": 27 }
    ]
  }
}
```

## Connect an explanation to a live value

The slider controls a value printed inside the diagram. The initial diagram is already readable with no interaction.

```json
{
  "version": 1,
  "title": "Scale an input",
  "summary": "The output is twice the input. The default input 3 produces 6.",
  "html": "<pith-stack><pith-slider label=\"Input\" bind=\"input\" min=\"1\" max=\"6\" step=\"1\"></pith-slider><pith-diagram label=\"Input passes through multiplication by two to produce the output\" width=\"480\" height=\"110\"><pith-node id=\"input\" x=\"8\" y=\"26\" width=\"116\" height=\"56\" label=\"Input\" value-ref=\"input\" tone=\"blue\"></pith-node><pith-node id=\"double\" x=\"200\" y=\"26\" width=\"72\" height=\"56\" shape=\"operator\" label=\"×2\"></pith-node><pith-node id=\"output\" x=\"352\" y=\"26\" width=\"120\" height=\"56\" label=\"Output\" value-ref=\"result\" tone=\"accent\"></pith-node><pith-edge from=\"input\" to=\"double\" kind=\"arrow\"></pith-edge><pith-edge from=\"double\" to=\"output\" kind=\"arrow\"></pith-edge></pith-diagram></pith-stack>",
  "state": { "input": 3 },
  "derived": { "result": { "op": "mul", "args": [{ "ref": "input" }, 2] } }
}
```

## Show daily activity on a calendar

Supply one row per date. The beUI calendar groups UTC dates into Monday-to-Sunday weeks ending with the week of the latest date in the unfiltered data. It uses as many weeks as the source's date span needs, up to 18 by default. Pass `weeks` to choose a window. Missing dates within the observed period display as zero. Filters keep the date span stable. Hover or focus a day to read the formatted date and count.

```json
{
  "version": 1,
  "title": "Jobs completed by day",
  "summary": "The team completed six jobs on January 7 and four on January 13.",
  "html": "<pith-calendar label=\"Daily jobs\" data-ref=\"activity\" date=\"day\" value=\"count\" unit=\"jobs\" weeks=\"2\"></pith-calendar>",
  "data": {
    "activity": [
      { "day": "2026-01-05", "count": 3 },
      { "day": "2026-01-07", "count": 6 },
      { "day": "2026-01-13", "count": 4 }
    ]
  }
}
```

## Compare the source data after a binary choice

Use a toggle when one yes/no assumption changes the displayed dataset. The two string values in the filter field correspond to the unchecked and checked states.

```json
{
  "version": 1,
  "title": "Capacity with an evening shift",
  "summary": "The evening shift raises packing capacity from 48 to 64 orders.",
  "html": "<pith-stack><pith-toggle label=\"Include the evening shift\" bind=\"evening\"></pith-toggle><pith-chart label=\"Order capacity by stage\" kind=\"bar\" data-ref=\"capacity\" category=\"stage\" value=\"orders\" unit=\"orders\" filter-field=\"evening\" filter-ref=\"evening\"></pith-chart></pith-stack>",
  "state": { "evening": "off" },
  "data": {
    "capacity": [
      { "evening": "off", "stage": "Picking", "orders": 70 },
      { "evening": "off", "stage": "Packing", "orders": 48 },
      { "evening": "on", "stage": "Picking", "orders": 92 },
      { "evening": "on", "stage": "Packing", "orders": 64 }
    ]
  }
}
```

## Show a value against a capacity

A meter compares the current scalar with an explicit range. Here the slider models demand above and below a 100-request capacity.

```json
{
  "version": 1,
  "title": "Request capacity",
  "summary": "The initial demand of 80 requests per second uses 80% of the 100-request capacity.",
  "html": "<pith-stack><pith-slider label=\"Incoming requests per second\" bind=\"demand\" min=\"0\" max=\"120\" step=\"5\"></pith-slider><pith-meter label=\"Request load\" value-ref=\"demand\" min=\"0\" max=\"100\" unit=\"req/s\"></pith-meter></pith-stack>",
  "state": { "demand": 80 }
}
```

## Walk through an algorithm in order

Keep the step sequence short and give each panel its own task. This view first locates the input window and then explains the result.

```json
{
  "version": 1,
  "title": "From an input window to a result",
  "summary": "The highlighted 3×3 patch provides the values used for one output.",
  "html": "<pith-steps label=\"Convolution window\" bind=\"stage\"><pith-step label=\"Locate the patch\" value=\"locate\"><pith-grid label=\"3×3 receptive field\" rows=\"5\" columns=\"5\" window-rows=\"3\" window-columns=\"3\"></pith-grid></pith-step><pith-step label=\"Compute the output\" value=\"compute\"><p>Multiply each highlighted input by its corresponding weight, add the nine products, then add the bias.</p></pith-step></pith-steps>",
  "state": { "stage": "locate" }
}
```
