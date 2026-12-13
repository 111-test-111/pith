# Continuous function plots

Use `pith-function-plot` when a formula determines a value across a continuous numeric domain. Add a slider when changing a parameter helps explain the curve. Fixed axis bounds make changes comparable. Keep the title, axis labels, and curve names short enough for a narrow transcript.

| Element | Attributes and contents |
| --- | --- |
| `pith-function-plot` | `label`, `x-min`, `x-max`, `y-min`, `y-max`, and one to four `pith-curve` children. Optionally add `x-label`, `y-label`, or `probe-ref`. Each minimum must be smaller than its maximum. |
| `pith-curve` | `label` and `expr` containing a JSON expression. Optionally give `breaks`, a comma-separated list of up to 12 distinct decimal x-values strictly inside the domain. Use an empty element body with an explicit closing tag. |

An expression is a finite number from −1 billion to 1 billion, the string `"x"` for the independent variable, a named numeric state or derived value, or an array starting with an operation name. For example, `["mul","a",["pow","x",2]]` is a times x squared. Each expression can have up to 2,048 characters, 64 terms, and 12 nesting levels. A term is an operation array or one of its operands.

| Arguments | Operations |
| --- | --- |
| Two | `add`, `sub`, `mul`, `div`, `pow`, `min`, `max` |
| One | `neg`, `abs`, `sqrt`, `exp`, `log` (natural logarithm), `sin`, `cos`, `tan` (radians) |

The plot uses bounded sampling and clips each curve to the axis limits. Undefined samples and unresolved large jumps interrupt a curve. Declare known discontinuities with `breaks`, and use an x range narrow enough to show rapidly oscillating functions. For instance, `expr='["div",1,"x"]'` with `breaks="0"` separates the reciprocal curve at zero.

`probe-ref` uses a numeric state or derived value as the x coordinate. The legend shows the current x and evaluates each curve at that x directly. A probe outside the axes keeps its readout. The marker appears when both coordinates are in view. An undefined calculation displays the app's missing-value mark.

## Compare two parabolas

The first slider changes the curvature without changing the axes. The second slider follows both functions at a particular x. The fixed reference makes the change visible.

```json
{
  "version": 1,
  "title": "How curvature changes a parabola",
  "summary": "At x = 2, the adjustable parabola starts at y = 1 while the reference reaches y = 4.",
  "html": "<pith-stack><pith-row><pith-slider label=\"Curvature a\" bind=\"a\" min=\"-1.5\" max=\"1.5\" step=\"0.25\"></pith-slider><pith-slider label=\"Probe x\" bind=\"probe\" min=\"-4\" max=\"4\" step=\"0.25\"></pith-slider></pith-row><pith-function-plot label=\"Quadratic and reference\" x-min=\"-4\" x-max=\"4\" y-min=\"-12\" y-max=\"16\" x-label=\"x\" y-label=\"y\" probe-ref=\"probe\"><pith-curve label=\"Adjustable y = ax² − 1\" expr='[\"sub\",[\"mul\",\"a\",[\"pow\",\"x\",2]],1]'></pith-curve><pith-curve label=\"Reference y = x²\" expr='[\"pow\",\"x\",2]'></pith-curve></pith-function-plot></pith-stack>",
  "state": { "a": 0.5, "probe": 2 }
}
```
