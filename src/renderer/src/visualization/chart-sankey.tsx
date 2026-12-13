import { useMemo, useRef, useState } from 'react'
import { useScrollFade } from '@/lib/hooks/use-scroll-fade'
import type { VisualizationAdvancedChart } from '../../../shared/visualization-advanced-chart'
import type { VisualizationState } from '../../../shared/visualization'
import { Mark, Plot, captionWidth, reading } from './chart-plot'

type FlowNode = { label: string; stage: number; total: number; paths: Set<number> }
type FlowLink = { source: FlowNode; target: FlowNode; total: number; paths: Set<number> }
type SankeySpec = Extract<VisualizationAdvancedChart, { kind: 'sankey' }>

const NODE_WIDTH = 8
const LABEL_GAP = 6
const INSET = 5

function model(rows: VisualizationState[], spec: SankeySpec) {
  const stages = spec.stages.map(() => new Map<string, FlowNode>())
  const links = new Map<string, FlowLink>()
  let total = 0
  rows.forEach((row, index) => {
    const value = row[spec.value] as number
    total += value
    const path = spec.stages.map(({ field }, stage) => {
      const label = (row[field] as string).trim()
      let node = stages[stage].get(label)
      if (!node) stages[stage].set(label, node = { label, stage, total: 0, paths: new Set() })
      node.total += value
      node.paths.add(index)
      return node
    })
    path.slice(1).forEach((target, step) => {
      const source = path[step]
      const key = JSON.stringify([step, source.label, target.label])
      let link = links.get(key)
      if (!link) links.set(key, link = { source, target, total: 0, paths: new Set() })
      link.total += value
      link.paths.add(index)
    })
  })
  return { stages: stages.map(stage => [...stage.values()]), links: [...links.values()], total }
}

function ribbon(x1: number, y1: number, x2: number, y2: number, thickness: number) {
  const middle = (x1 + x2) / 2
  return `M${x1},${y1} C${middle},${y1} ${middle},${y2} ${x2},${y2} L${x2},${y2 + thickness} C${middle},${y2 + thickness} ${middle},${y1 + thickness} ${x1},${y1 + thickness} Z`
}

export function Sankey({ node, rows, width: availableWidth, captionSize, format, formatPercent }: {
  node: SankeySpec
  rows: VisualizationState[]
  width: number
  captionSize: number
  format(value: number): string
  formatPercent(value: number): string
}) {
  const graph = useMemo(() => model(rows, node), [rows, node])
  const { stages, links, total } = graph
  const viewport = useRef<HTMLDivElement>(null)
  const { maskImage } = useScrollFade(viewport, { axis: 'horizontal' })
  const [active, setActive] = useState<number>()
  const nodes = stages.flat()
  const selected = active === undefined ? undefined : nodes[active]
  const count = Math.max(...stages.map(stage => stage.length))
  const lastStage = stages.length - 1
  const columns = stages.map((layer, index) => {
    const heading = captionWidth(node.stages[index].label, captionSize)
    const names = Math.max(...layer.map(item => captionWidth(item.label, captionSize)))
    return Math.ceil(Math.max(index === lastStage ? 0 : 130, NODE_WIDTH + LABEL_GAP + Math.max(heading, names) + captionSize))
  })
  const minimumWidth = columns.reduce((sum, column) => sum + column, INSET * 2)
  const width = Math.max(availableWidth - 2, 320, minimumWidth)
  const spacing = (width - minimumWidth) / lastStage
  let stageX = INSET
  const columnX = columns.map(column => {
    const start = stageX
    stageX += column + spacing
    return start
  })
  const x = (stage: number) => columnX[stage]
  const labels = columnX.map((left, stage) => stage === lastStage
    ? { x: width - INSET, textAnchor: 'end' } as const
    : { x: left + NODE_WIDTH + LABEL_GAP, textAnchor: 'start' } as const)
  const gap = Math.max(16, captionSize * 1.6)
  const stageLeft = captionSize + 14
  const flowHeight = Math.max(150, count * 11)
  const height = stageLeft + flowHeight + (count - 1) * gap + 6
  const thickness = (value: number) => value / total * flowHeight
  const positions = new Map<FlowNode, number>()
  for (const layer of stages) {
    let cursor = stageLeft + (count - layer.length) * gap / 2
    for (const item of layer) {
      positions.set(item, cursor)
      cursor += thickness(item.total) + gap
    }
  }
  const options = { unit: node.unit, format }
  const details = (value: number) => [reading(value, options), formatPercent(value / total)]
  const involved = (paths: Set<number>) => !selected || [...paths].some(path => selected.paths.has(path))
  const incoming = new Map<FlowNode, number>()
  const outgoing = new Map<FlowNode, number>()
  const order = links.slice().sort((a, b) => a.source.stage - b.source.stage ||
    positions.get(a.source)! - positions.get(b.source)! || positions.get(a.target)! - positions.get(b.target)!)
  return <div ref={viewport} data-visualization-scroll data-sankey-scroll style={{ maskImage }}
    role={maskImage ? 'region' : undefined} aria-label={maskImage ? node.label : undefined} tabIndex={maskImage ? 0 : undefined}
    className="min-w-0 overflow-x-auto px-px outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring">
    <div style={{ width }}>
      <Plot label={node.label} width={width} height={height} count={nodes.length + links.length} onActiveChange={setActive}>
        {node.stages.map(({ label }, stage) => <text key={stage} {...labels[stage]} y={captionSize}
          className="fill-foreground text-caption font-medium" data-sankey-stage={stage}>{label}</text>)}
        {order.map((link, index) => {
          const { source, target } = link
          const start = outgoing.get(source) ?? positions.get(source)!
          const end = incoming.get(target) ?? positions.get(target)!
          const height = thickness(link.total)
          outgoing.set(source, start + height)
          incoming.set(target, end + height)
          const mark = nodes.length + index
          return <Mark key={mark} index={mark} readout={{ label: `${source.label} → ${target.label}`, details: details(link.total) }}>
            <path d={ribbon(x(source.stage) + NODE_WIDTH, start, x(target.stage), end, Math.max(0.75, height))}
              className="fill-primary" fillOpacity={selected ? involved(link.paths) ? 0.58 : 0.12 : 0.26}
              data-sankey-link={index} data-visualization-mark={mark} />
          </Mark>
        })}
        {nodes.map((item, index) => {
          const y = positions.get(item)!
          const size = thickness(item.total)
          const left = x(item.stage)
          return <Mark key={index} index={index} readout={{ label: item.label, details: [node.stages[item.stage].label, ...details(item.total)] }}>
            <rect x={left - 2} y={y - 4} width={NODE_WIDTH + 4} height={Math.max(size + 8, 11)} fill="transparent" />
            <rect x={left} y={y} width={NODE_WIDTH} height={Math.max(1, size)} className="fill-primary"
              fillOpacity={involved(item.paths) ? 0.92 : 0.28} data-sankey-node={index} data-visualization-mark={index} />
            <text {...labels[item.stage]} y={y + size / 2} dominantBaseline="middle"
              className="visualization-sankey-label fill-foreground text-caption" opacity={involved(item.paths) ? 1 : 0.62}
              data-sankey-node-label={index}>{item.label}</text>
          </Mark>
        })}
      </Plot>
    </div>
  </div>
}
