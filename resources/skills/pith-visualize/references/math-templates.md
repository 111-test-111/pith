# Math tutoring templates

Use the reply's inline or display LaTeX for short derivations. A view helps when learners need to revisit distinct proof steps, see a spatial relationship, or vary a parameter. In a view, use `pith-math` with TeX text and no dollar delimiters. A formula inside a paragraph is inline. As a sibling component it is displayed. Escape HTML-special characters as entities and double backslashes inside a JSON string. The math is static notation. Use a number readout alongside the equation for live state.

Use the [function plot template](function-plots.md) to draw continuous curves with adjustable coefficients, or the [geometry template](geometry.md) for constructions with moving points. For sampled measurements or a function outside the supported expressions, use a scatter chart with numeric x-coordinates and explain the sampling.

## Reveal a derivation in steps

Give one mathematical move per step and make the reason visible. A concise final answer in the reply still states the solution.

```json
{
  "version": 1,
  "title": "Solving a quadratic by completing the square",
  "summary": "Matching the middle term gives a = 3, so adding 9 to both sides completes the square. The solutions are 1 and 5.",
  "html": "<pith-steps label=\"Complete the square\" bind=\"step\"><pith-step label=\"Find where 9 comes from\" value=\"match\"><p>Match the middle term. If <pith-math>-2a=-6</pith-math>, the square needs the constant <pith-math>a^2=9</pith-math>.</p><pith-math>(x-a)^2=x^2-2ax+a^2</pith-math></pith-step><pith-step label=\"Balance the equation\" value=\"square\"><p>Move 5 to the right, then add 9 to both sides.</p><pith-math>\\begin{aligned}x^2-6x+9 &amp;= -5+9 \\\\ (x-3)^2 &amp;= 4\\end{aligned}</pith-math></pith-step><pith-step label=\"Find both roots\" value=\"solve\"><p>Take both square roots and add 3.</p><pith-math>x-3=\\pm 2 \\implies x\\in\\{1,5\\}</pith-math></pith-step></pith-steps>",
  "state": {
    "step": "match"
  }
}
```

## Explore a parameter under a constraint

Keep the equation visible and update the consequence nearby. State the continuous domain in the explanation if the control explores a discrete subset.

```json
{
  "version": 1,
  "title": "Rectangle area for a fixed perimeter",
  "summary": "A rectangle with perimeter 24 has maximum area 36 at width 6. At the initial width of 4 its area is 32.",
  "html": "<pith-stack><p>With perimeter 24, the sides sum to 12. Try changing the width.</p><pith-math>A(w)=w(12-w)=36-(w-6)^2,\\quad 0&lt;w&lt;12</pith-math><pith-slider label=\"Width w\" bind=\"width\" min=\"1\" max=\"11\" step=\"1\"></pith-slider><pith-chart kind=\"bar\" label=\"Rectangle area\" unit=\"square units\"><pith-series label=\"Current area\" value-ref=\"area\"></pith-series><pith-series label=\"Maximum area\" value-ref=\"best\"></pith-series></pith-chart></pith-stack>",
  "state": {
    "width": 4,
    "best": 36
  },
  "derived": {
    "length": {
      "op": "sub",
      "args": [
        12,
        {
          "ref": "width"
        }
      ]
    },
    "area": {
      "op": "mul",
      "args": [
        {
          "ref": "width"
        },
        {
          "ref": "length"
        }
      ]
    }
  }
}
```

## Explore a moving window

Use two linked sliders when position changes the output. In this sample the input and weights are all ones, the stride is 1, and padding is zero. The output equals the number of covered image cells. The floor expressions flag the boundary of this specific grid. For arbitrary weights, precompute the comparisons or use a diagram that explains one output. Without padding, constrain the center to positions where the window fits.

```json
{
  "version": 1,
  "title": "Illustrative 3×3 filter on a 5×5 image",
  "summary": "The all-ones sum filter gives 9 inside the image, 6 along an edge, and 4 at a corner because the padding contributes zero.",
  "html": "<pith-stack><p>Every image pixel and filter weight is 1. Positions outside the image contribute 0.</p><pith-row><pith-slider label=\"Center row\" bind=\"row\" min=\"1\" max=\"5\" step=\"1\"></pith-slider><pith-slider label=\"Center column\" bind=\"column\" min=\"1\" max=\"5\" step=\"1\"></pith-slider></pith-row><pith-grid label=\"Image pixels under the 3×3 filter\" rows=\"5\" columns=\"5\" window-rows=\"3\" window-columns=\"3\" row-ref=\"row\" column-ref=\"column\"></pith-grid><pith-number label=\"Output at this position\" value-ref=\"output\"></pith-number></pith-stack>",
  "state": { "row": 3, "column": 3 },
  "derived": {
    "rowLowRatio": {"op": "div", "args": [1,{"ref":"row"}]},
    "rowLowEdge": {"op": "floor", "args": [{"ref":"rowLowRatio"}]},
    "rowHighRatio": {"op": "div", "args": [{"ref":"row"},5]},
    "rowHighEdge": {"op": "floor", "args": [{"ref":"rowHighRatio"}]},
    "rowOutside": {"op": "add", "args": [{"ref":"rowLowEdge"},{"ref":"rowHighEdge"}]},
    "rowInside": {"op": "sub", "args": [3,{"ref":"rowOutside"}]},
    "columnLowRatio": {"op": "div", "args": [1,{"ref":"column"}]},
    "columnLowEdge": {"op": "floor", "args": [{"ref":"columnLowRatio"}]},
    "columnHighRatio": {"op": "div", "args": [{"ref":"column"},5]},
    "columnHighEdge": {"op": "floor", "args": [{"ref":"columnHighRatio"}]},
    "columnOutside": {"op": "add", "args": [{"ref":"columnLowEdge"},{"ref":"columnHighEdge"}]},
    "columnInside": {"op": "sub", "args": [3,{"ref":"columnOutside"}]},
    "output": {"op": "mul", "args": [{"ref":"rowInside"},{"ref":"columnInside"}]}
  }
}
```

