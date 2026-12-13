# Chart reference

A chart takes a `label` and a `kind`. Use the specific measurement as the label, such as “Queue wait by week.” The default kind is `bar`. Pith defines the series colors, legends, axis typography, focus indicators, corner geometry, and hover and focus readouts. The chart can stand alone or take values from controls elsewhere in the fragment.

## Pick a chart type

| `kind` | Use it for | Required data |
| --- | --- | --- |
| `bar` | Ranking and comparison with longer category labels | Category and numeric value |
| `column` | Comparing ordered periods or short categories | Category and numeric value |
| `line` | Tracking a trend over evenly spaced categories | Ordered category and numeric value |
| `area` | Showing volumes over time, including composition with stacked series | Ordered category and numeric value |
| `pie`, `donut` | Showing a few shares of one whole | Category and nonnegative value, with a positive total |
| `scatter` | Exploring the relationship between two numeric variables | Numeric `x` and numeric value |
| `bubble` | Adding magnitude to a scatter chart | Numeric `x`, numeric value, and nonnegative numeric `size` |
| `histogram` | Seeing the distribution of raw observations | One numeric value per observation. Pith chooses the bins. |
| `heatmap` | Comparing intensity across a pair of categories | `category`, `y-category`, and numeric value |
| `radar` | Comparing similarly scaled dimensions across profiles | 3–12 distinct categories and nonnegative values of a common scale |
| `funnel` | Comparing counts at successive stages | Ordered category and nonnegative value |
| `waterfall` | Showing how positive and negative changes build a running total from zero | Ordered category and signed numeric change |

Order rows by how the reader should read them. Line and area charts treat categories as equally spaced. Use a scatter chart when uneven spacing on a numeric x-axis matters. Keep pie and donut slices few enough to read and use a bar chart for fine comparisons. Use a table when an exact lookup is the primary task.

## Choose the data format

### One metric in a dataset

Name the dataset with `data-ref` and the numeric field with `value`. Name the category field with `category` wherever the kind needs it. Use `x` for the additional numeric field on a scatter or bubble chart. The category is optional on these charts and provides a point name. When omitted, the x-coordinate identifies the point. Use `size` for the additional magnitude field on a bubble chart. Heatmaps use `y-category` for the row field. Supply each heatmap row/column pair only once in the entire dataset. Histogram input is a list of raw values without category labels. Empty dataset selections use the app's empty state.

```html
<pith-chart label="Queue wait by week" kind="line" data-ref="weeks" category="week" value="wait" unit="ms"></pith-chart>
```

### Named metrics in a dataset

For `bar`, `column`, `line`, `area`, `scatter`, `bubble`, and `radar`, place one to six `pith-series` children in the chart and give each a short `label` and a numeric `field` found in every row. The children supply the metrics. Use one row per category for reliable comparisons between series. On bubble charts each series uses the chart's shared size field. Bar, column, and area charts accept `mode="stacked"` for parts of an additive quantity and require at least two series when stacked. The default mode is grouped. Stacks accumulate positive and negative values separately from zero. In an area chart each band changes sides at its interpolated zero crossing.

```html
<pith-chart label="Weekly tickets" kind="column" data-ref="weeks" category="week" mode="stacked">
  <pith-series label="Self-serve" field="selfServe"></pith-series>
  <pith-series label="Assisted" field="assisted"></pith-series>
</pith-chart>
```

### Values bound to state or calculations

Omit `data-ref` and add one to twelve `pith-series` children, each with a `label` for the category and a `value-ref` for its numeric state or calculation. This shape supplies a single metric across named categories. Use dataset form for scatter, bubble, histogram, and heatmap.

```html
<pith-chart label="Required and target batches" kind="bar">
  <pith-series label="Required" value-ref="batches"></pith-series>
  <pith-series label="Target" value-ref="target"></pith-series>
</pith-chart>
```

## Filters, labels, and scale

- For a dataset, use `filter-field` and `filter-ref` together to select rows. The reference names a string state key. The empty string selects all rows. Other choices match the field converted to a string. Put the matching `pith-select` beside or above the chart.
- Use `x-label` and `y-label` for the names of variables, especially for scatter plots. Give a shared measurement unit once through `unit`, such as `ms` or `人`. Pith formats caption units in parentheses and includes the unit in exact readouts. In a histogram the unit belongs to the measured sample, and the bin height counts observations. Use `size-label` to name the separate magnitude in bubble-chart readouts.
- The heatmap scale runs from the lowest displayed value on the left to the highest on the right, with the same colors as the cells.
- Source arrays may contain up to 40 rows per chart, or up to 120 for a histogram or heatmap. A heatmap uses up to 16 categories per axis. For longer histories, use aggregates or choose a representative range. For a histogram, provide the actual observations. For a waterfall, provide changes so each mark starts at the preceding cumulative value.
- Keep series names and category labels short. Give the chart a frame of reference in the reply, such as the sampling period or what observations are missing.
- Pointer hover and keyboard focus reveal exact values. Tab enters the plot, arrow keys move between marks, and Home and End go to the first and last mark. Keep the takeaway readable without interacting.
