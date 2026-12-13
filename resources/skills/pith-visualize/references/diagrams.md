# Explanatory diagrams

Use `pith-diagram` for a relationship the reader can understand from shape, position, and direction. Its primitives cover flowcharts, decision trees, timelines, architectures, networks, and mathematical compositions. For instance, join several matrices to a sum with separate edges to explain a convolution. The diagram can stand alone. Surround it with controls and use numeric references when changing a value helps answer the question.

## Canvas and primitives

| Component | Attributes and contents |
| --- | --- |
| `pith-diagram` | `label`, `width` (160–1000), `height` (64–800), and optional `min-width` (160 through `width`, default the smaller of `width` and 420). Use integers. The canvas centers when it fits and preserves its proportions while shrinking. Below its minimum width it scrolls sideways, keeping the labels readable. Include 1–40 items and up to 64 edges. |
| `pith-node` | `id`, `x`, `y`, `width`, `height`, `label`, optional `shape`, `tone`, and numeric `value-ref`. The shape defaults to `box`. Choose `circle` for a round result or operator, `diamond` for a decision, `pill` for a compact endpoint, `text` for a frameless caption, or `operator` for a frameless symbol such as `×`. A circle needs equal width and height. No child content. |
| `pith-matrix` | `id`, `x`, `y`, `width`, `height`, `label`, `rows`, `columns`, and optional `tone`. Use 1–12 rows and columns. Give each cell at least 16 logical units of width and height. The matrix label is available to screen readers. Use `pith-cell` to display entries in the grid, and add a `pith-node shape="text"` when a visible group caption helps. Across a diagram, all matrices together can contain up to 384 cells. |
| `pith-cell` | `row` and `column` are one-based. Omit cells to leave them blank. Set `label`, a numeric `value-ref`, both, or neither when highlighting a coordinate with `tone`. Use each coordinate once. No child content. |
| `pith-edge` | `from` and `to` name two distinct item IDs on the canvas. Optional `from-port` and `to-port` are `left`, `right`, `top`, `bottom`, or `auto` (default). The connector is an `arrow` by default and uses an open line arrowhead. Use `kind="line"` for an undirected connection. `route="straight"` is the default, and `route="elbow"` uses right-angle segments. An optional `label` explains the relationship, and `tone` highlights it. No child content. |

Item coordinates refer to the top-left corner of the canvas. An item fits entirely inside the canvas and has at least 16 logical units of width and height. IDs start with a letter and may contain up to 48 letters, digits, underscores or hyphens. Each ID is unique within its diagram. `tone` is `neutral` by default. The other options are `accent`, `red`, `green`, `blue`, `amber`, `violet`, and `cyan`. The app supplies the theme colors, corners, and typography.

Keep labels short and allow extra room for translations and larger interface fonts. Use 1–80 characters for item or edge labels and 1–32 characters for matrix cell labels. The diagram's own title can use up to 140 characters. A node or cell with `value-ref` appends the current formatted number after its label. Choose node sizes that leave space for that readout at the canvas's minimum width. Use tone to reinforce an explicit label or shape where differences carry meaning.

Use the edge label to name the relationship. Pith places it alongside its own route and keeps it clear of arrowheads, shafts, other labels, and nodes. When routes are crowded, Pith shows the source, destination, and label below the canvas. Arrange nodes to reflect the topology and use explicit opposing ports when the direction of a straight sequence matters. Put longer explanations in the surrounding reply.

## A decision with two outcomes

```json
{
  "version": 1,
  "title": "Cache lookup",
  "summary": "A cache hit returns the local value. A miss reads the origin.",
  "state": {},
  "html": "<pith-diagram label=\"Cache lookup\" width=\"440\" height=\"174\" min-width=\"340\"><pith-node id=\"lookup\" label=\"Cache hit?\" x=\"16\" y=\"52\" width=\"128\" height=\"70\" shape=\"diamond\" tone=\"amber\"></pith-node><pith-node id=\"return\" label=\"Return cached value\" x=\"272\" y=\"16\" width=\"150\" height=\"54\" tone=\"green\"></pith-node><pith-node id=\"fetch\" label=\"Read the origin\" x=\"272\" y=\"104\" width=\"150\" height=\"54\" tone=\"blue\"></pith-node><pith-edge from=\"lookup\" to=\"return\" from-port=\"right\" to-port=\"left\" label=\"Yes\"></pith-edge><pith-edge from=\"lookup\" to=\"fetch\" from-port=\"right\" to-port=\"left\" label=\"No\"></pith-edge></pith-diagram>"
}
```

## RGB convolution

Use this fragment as `html`, with `version: 1`, `state: {}`, a concise title and a standalone summary. Each channel's 3×3 input patch is multiplied elementwise by the corresponding kernel weights, then reduced to a channel sum. The three sums and bias produce one output value. For a numerical exercise, put the patch values in `pith-cell` elements and bind a node's output to a calculation.

```html
<pith-diagram label="RGB 卷积如何得到一个输出值" width="660" height="365" min-width="500">
  <pith-matrix id="red-input" label="R 通道输入" x="13" y="14" width="90" height="90" rows="3" columns="3" tone="red">
    <pith-cell row="2" column="2" label="R" tone="red"></pith-cell>
  </pith-matrix>
  <pith-matrix id="green-input" label="G 通道输入" x="13" y="114" width="90" height="90" rows="3" columns="3" tone="green">
    <pith-cell row="2" column="2" label="G" tone="green"></pith-cell>
  </pith-matrix>
  <pith-matrix id="blue-input" label="B 通道输入" x="13" y="214" width="90" height="90" rows="3" columns="3" tone="blue">
    <pith-cell row="2" column="2" label="B" tone="blue"></pith-cell>
  </pith-matrix>
  <pith-node id="red-times" label="×" x="120" y="41" width="24" height="36" shape="operator"></pith-node>
  <pith-node id="green-times" label="×" x="120" y="141" width="24" height="36" shape="operator"></pith-node>
  <pith-node id="blue-times" label="×" x="120" y="241" width="24" height="36" shape="operator"></pith-node>
  <pith-matrix id="red-kernel" label="R 通道核权重" x="161" y="14" width="90" height="90" rows="3" columns="3" tone="red">
    <pith-cell row="1" column="1" label="r₁"></pith-cell><pith-cell row="1" column="2" label="r₂"></pith-cell><pith-cell row="1" column="3" label="r₃"></pith-cell>
    <pith-cell row="2" column="1" label="r₄"></pith-cell><pith-cell row="2" column="2" label="r₅"></pith-cell><pith-cell row="2" column="3" label="r₆"></pith-cell>
    <pith-cell row="3" column="1" label="r₇"></pith-cell><pith-cell row="3" column="2" label="r₈"></pith-cell><pith-cell row="3" column="3" label="r₉"></pith-cell>
  </pith-matrix>
  <pith-matrix id="green-kernel" label="G 通道核权重" x="161" y="114" width="90" height="90" rows="3" columns="3" tone="green">
    <pith-cell row="1" column="1" label="g₁"></pith-cell><pith-cell row="1" column="2" label="g₂"></pith-cell><pith-cell row="1" column="3" label="g₃"></pith-cell>
    <pith-cell row="2" column="1" label="g₄"></pith-cell><pith-cell row="2" column="2" label="g₅"></pith-cell><pith-cell row="2" column="3" label="g₆"></pith-cell>
    <pith-cell row="3" column="1" label="g₇"></pith-cell><pith-cell row="3" column="2" label="g₈"></pith-cell><pith-cell row="3" column="3" label="g₉"></pith-cell>
  </pith-matrix>
  <pith-matrix id="blue-kernel" label="B 通道核权重" x="161" y="214" width="90" height="90" rows="3" columns="3" tone="blue">
    <pith-cell row="1" column="1" label="b₁"></pith-cell><pith-cell row="1" column="2" label="b₂"></pith-cell><pith-cell row="1" column="3" label="b₃"></pith-cell>
    <pith-cell row="2" column="1" label="b₄"></pith-cell><pith-cell row="2" column="2" label="b₅"></pith-cell><pith-cell row="2" column="3" label="b₆"></pith-cell>
    <pith-cell row="3" column="1" label="b₇"></pith-cell><pith-cell row="3" column="2" label="b₈"></pith-cell><pith-cell row="3" column="3" label="b₉"></pith-cell>
  </pith-matrix>
  <pith-node id="red-dot" label="z(R)" x="297" y="39" width="56" height="40" shape="text" tone="red"></pith-node>
  <pith-node id="green-dot" label="z(G)" x="297" y="139" width="56" height="40" shape="text" tone="green"></pith-node>
  <pith-node id="blue-dot" label="z(B)" x="297" y="239" width="56" height="40" shape="text" tone="blue"></pith-node>
  <pith-node id="bias" label="偏置 b" x="436" y="67" width="72" height="30" shape="text"></pith-node>
  <pith-node id="sum" label="+" x="444" y="131" width="56" height="56" shape="circle"></pith-node>
  <pith-node id="output" label="z" x="551" y="131" width="96" height="56" tone="violet"></pith-node>
  <pith-node id="input-caption" label="输入区域 3×3×3" x="0" y="312" width="116" height="42" shape="text"></pith-node>
  <pith-node id="kernel-caption" label="卷积核 3×3×3" x="144" y="312" width="124" height="42" shape="text"></pith-node>
  <pith-node id="output-caption" label="一个输出值" x="541" y="198" width="116" height="34" shape="text"></pith-node>
  <pith-edge from="red-kernel" to="red-dot" kind="line" tone="red"></pith-edge>
  <pith-edge from="green-kernel" to="green-dot" kind="line" tone="green"></pith-edge>
  <pith-edge from="blue-kernel" to="blue-dot" kind="line" tone="blue"></pith-edge>
  <pith-edge from="red-dot" to="sum" from-port="right" to-port="left" kind="line" tone="red"></pith-edge>
  <pith-edge from="green-dot" to="sum" from-port="right" to-port="left" kind="line" tone="green"></pith-edge>
  <pith-edge from="blue-dot" to="sum" from-port="right" to-port="left" kind="line" tone="blue"></pith-edge>
  <pith-edge from="bias" to="sum" kind="line"></pith-edge>
  <pith-edge from="sum" to="output" tone="violet"></pith-edge>
</pith-diagram>
```
