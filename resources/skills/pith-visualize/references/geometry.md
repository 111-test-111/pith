# Interactive coordinate geometry

Use `pith-geometry` to explain a construction, distance, transformation, or relationship between points on an x–y plane. Both axes use the same scale, so circles stay round and angles retain their shape. Use short point labels, choose bounds that cover meaningful slider positions, and leave room near the edges for labels. Hover a point or use Tab and the arrow keys to read its coordinates.

| Element | Attributes |
| --- | --- |
| `pith-geometry` | `label`, `x-min`, `x-max`, `y-min`, `y-max`, and optional `x-label` and `y-label`. Each maximum exceeds its minimum. |
| `pith-point` | Unique `id`, short `label`, one of `x` or `x-ref`, and one of `y` or `y-ref`. Use a decimal literal or an existing numeric state/calculation for each axis. |
| `pith-segment` | `from` and `to` name two distinct points. |
| `pith-polygon` | `points` lists 3–12 distinct point IDs in perimeter order, separated by spaces. The polygon closes automatically. |
| `pith-circle` | `center` names the center point. `through` names a distinct point on its circumference. |

Include 1–24 points and up to 24 shapes. All shape references name points in the same plane. Each point or shape can choose a `tone` from `neutral`, `accent`, `red`, `green`, `blue`, `amber`, `violet`, and `cyan`. Shape paths are clipped to the plane. Points with coordinates outside the plane can still define paths that cross it. If a calculation has no finite result, the point and any dependent shapes are temporarily hidden.

## Right triangle and its circumcircle

Moving B changes the triangle's base and area. Its angle at A stays at 90°. The midpoint O of the hypotenuse BC stays the center of the circle through all three vertices. At the starting base of 4 units, the area is 6 square units.

```json
{
  "version": 1,
  "title": "Right triangle and its circumcircle",
  "summary": "As B moves, the midpoint of hypotenuse BC remains the center of the circle through A, B, and C.",
  "state": { "base": 4 },
  "derived": {
    "midpointX": { "op": "div", "args": [{ "ref": "base" }, 2] },
    "area": { "op": "mul", "args": [{ "ref": "base" }, 1.5] }
  },
  "html": "<pith-stack><pith-slider label=\"Base AB\" bind=\"base\" min=\"2\" max=\"6\" step=\"0.5\"></pith-slider><pith-geometry label=\"Triangle ABC and circle centered at O\" x-min=\"-1\" x-max=\"7\" y-min=\"-2\" y-max=\"5\" x-label=\"x\" y-label=\"y\"><pith-point id=\"a\" label=\"A\" x=\"0\" y=\"0\"></pith-point><pith-point id=\"b\" label=\"B\" x-ref=\"base\" y=\"0\"></pith-point><pith-point id=\"c\" label=\"C\" x=\"0\" y=\"3\"></pith-point><pith-point id=\"o\" label=\"O\" x-ref=\"midpointX\" y=\"1.5\" tone=\"cyan\"></pith-point><pith-polygon points=\"a b c\" tone=\"blue\"></pith-polygon><pith-segment from=\"b\" to=\"c\" tone=\"accent\"></pith-segment><pith-circle center=\"o\" through=\"b\" tone=\"cyan\"></pith-circle></pith-geometry><pith-number label=\"Triangle area (square units)\" value-ref=\"area\"></pith-number></pith-stack>"
}
```
