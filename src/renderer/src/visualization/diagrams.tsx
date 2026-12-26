import { useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useScrollFade } from '@/lib/hooks/use-scroll-fade'
import type { DiagramCell, DiagramEdge, DiagramItem, DiagramMatrix, DiagramReadout, VisualizationDiagram } from '../../../shared/visualization-diagram'
import { diagramConnectors, diagramRoutes, type Point, type Size } from './diagram-connectors'
import './diagrams.css'

type Readout = (item: DiagramReadout) => string

function useDiagramMeasurements(node: VisualizationDiagram) {
  const canvas = useRef<HTMLDivElement>(null)
  const [measured, setMeasured] = useState<{ width: number; labels: (Size | undefined)[] }>()
  useLayoutEffect(() => {
    const element = canvas.current
    if (!element) return
    const labels = [...element.querySelectorAll<HTMLElement>('[data-diagram-edge-measure]')]
    const measure = () => {
      const width = element.getBoundingClientRect().width
      if (width <= 0) return
      let index = 0
      const sizes = node.edges.map(edge => {
        if (!edge.label) return undefined
        const { width, height } = labels[index++].getBoundingClientRect()
        return { width, height }
      })
      setMeasured(previous => previous?.width === width && sizes.every((size, i) =>
        size?.width === previous.labels[i]?.width && size?.height === previous.labels[i]?.height)
        ? previous : { width, labels: sizes })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    for (const label of labels) observer.observe(label)
    return () => observer.disconnect()
  }, [node])
  return { canvas, measured }
}

function placement(item: Point & { width?: number; height?: number }, diagram: VisualizationDiagram): CSSProperties {
  return {
    left: `${item.x / diagram.width * 100}%`, top: `${item.y / diagram.height * 100}%`,
    width: item.width === undefined ? undefined : `${item.width / diagram.width * 100}%`,
    height: item.height === undefined ? undefined : `${item.height / diagram.height * 100}%`
  }
}

function svgPoints(points: Point[]): string {
  return points.map(point => `${point.x},${point.y}`).join(' ')
}

function relationship(edge: DiagramEdge, from: DiagramItem, to: DiagramItem) {
  return `${from.label} ${edge.kind === 'arrow' ? '→' : '—'} ${to.label}${edge.label ? ` · ${edge.label}` : ''}`
}

function matrixContents(item: DiagramMatrix): (DiagramCell | undefined)[] {
  const cells = Array.from<DiagramCell | undefined>({ length: item.rows * item.columns })
  for (const cell of item.cells) cells[(cell.row - 1) * item.columns + cell.column - 1] = cell
  return cells
}

function Matrix({ item, diagram, readout }: { item: DiagramMatrix; diagram: VisualizationDiagram; readout: Readout }) {
  return <div className="visualization-diagram-matrix rounded-item" data-diagram-matrix={item.id} data-diagram-tone={item.tone}
    style={{ ...placement(item, diagram), gridTemplateRows: `repeat(${item.rows}, minmax(0, 1fr))`,
      gridTemplateColumns: `repeat(${item.columns}, minmax(0, 1fr))` }}>
    {matrixContents(item).map((cell, index) => {
      const row = Math.floor(index / item.columns), column = index % item.columns
      const label = cell ? readout(cell) : undefined
      return <div key={index} className="visualization-diagram-cell" data-diagram-cell={`${row + 1},${column + 1}`}
        title={label} data-diagram-tone={cell?.tone} style={{ borderTopWidth: row ? undefined : 0, borderLeftWidth: column ? undefined : 0 }}>
        {cell && <span className="visualization-diagram-readout">{label}</span>}
      </div>
    })}
  </div>
}

function Item({ item, diagram, readout }: { item: DiagramItem; diagram: VisualizationDiagram; readout: Readout }) {
  if (item.type === 'matrix') return <Matrix item={item} diagram={diagram} readout={readout} />
  const radius = item.shape === 'circle' || item.shape === 'pill' ? 'rounded-full' : 'rounded-item'
  const label = readout(item)
  return <div className={`visualization-diagram-node ${radius}`} data-diagram-node={item.id} data-diagram-tone={item.tone}
    data-diagram-shape={item.shape} title={label} style={placement(item, diagram)}>
    {item.shape === 'diamond' && <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="visualization-diagram-diamond">
      <path d="M50 1 L99 50 L50 99 L1 50 Z" vectorEffect="non-scaling-stroke" />
    </svg>}
    <span className="visualization-diagram-readout">{label}</span>
  </div>
}

function AccessibleItem({ item, readout }: { item: DiagramItem; readout: Readout }) {
  if (item.type !== 'matrix') return <li>{readout(item)}</li>
  const contents = matrixContents(item)
  return <li>
    {`${item.label} · ${item.rows} × ${item.columns}`}
    {item.cells.length > 0 && <table aria-label={item.label}>
      <tbody>{Array.from({ length: item.rows }, (_, row) => <tr key={row}>
        {contents.slice(row * item.columns, (row + 1) * item.columns).map((cell, index) =>
          <td key={index}>{cell ? readout(cell) : null}</td>)}
      </tr>)}</tbody>
    </table>}
  </li>
}

export function Diagram({ node, values, format }: {
  node: VisualizationDiagram; values: ReadonlyMap<string, number>; format: (value: number) => string
}) {
  const captionId = useId()
  const viewport = useRef<HTMLDivElement>(null)
  const { edges: obscured, maskImage } = useScrollFade(viewport, { axis: 'horizontal' })
  const { canvas, measured } = useDiagramMeasurements(node)
  const routes = useMemo(() => diagramRoutes(node), [node])
  const edges = useMemo(() => diagramConnectors(node, routes.edges, measured?.width ?? node.width, measured?.labels ?? []),
    [node, routes, measured])
  const fallback = measured ? edges.filter(({ edge, label }) => edge.label && !label) : []

  const readout: Readout = ({ label, ref }) => {
    const value = ref === undefined ? undefined : values.get(ref)
    return [label, value === undefined ? undefined : format(value)].filter(Boolean).join(' · ')
  }

  return <figure className="min-w-0 space-y-2" data-visualization-diagram>
    <figcaption id={captionId} className="font-medium">{node.label}</figcaption>
    <div ref={viewport} role="group" aria-labelledby={captionId} tabIndex={obscured.top || obscured.bottom ? 0 : undefined}
      data-visualization-scroll className="overflow-x-auto px-px outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
      style={{ maskImage }}>
      <div className="visualization-diagram-frame" style={{ minWidth: node.minWidth, maxWidth: node.width, ...routes.padding }}>
        <div ref={canvas} aria-hidden="true" className="visualization-diagram-canvas" style={{ aspectRatio: `${node.width} / ${node.height}` }}>
          <svg viewBox={`0 0 ${node.width} ${node.height}`} className="visualization-diagram-edges">
            {edges.map(({ edge, stroke, head }, index) => <g key={index} data-diagram-tone={edge.tone}>
              <polyline data-diagram-edge={`${edge.from} ${edge.to}`} points={svgPoints(stroke)} vectorEffect="non-scaling-stroke" />
              {head.length > 0 && <polyline data-diagram-arrowhead={`${edge.from} ${edge.to}`} points={svgPoints(head)} vectorEffect="non-scaling-stroke" />}
            </g>)}
          </svg>
          {node.items.map(item => <Item key={item.id} item={item} diagram={node} readout={readout} />)}
          <div className="visualization-diagram-labels">
            {edges.map(({ edge, label }, index) => edge.label && <span key={index} className="visualization-diagram-edge-label"
              data-diagram-edge-measure data-diagram-edge-label={label ? `${edge.from} ${edge.to}` : undefined} data-diagram-tone={edge.tone}
              style={label ? placement(label, node) : undefined}>{edge.label}</span>)}
          </div>
        </div>
      </div>
      <ul className="sr-only">
        {node.items.map(item => <AccessibleItem key={item.id} item={item} readout={readout} />)}
        {edges.map((item, index) => !fallback.includes(item) &&
          <li key={index}>{relationship(item.edge, item.from, item.to)}</li>)}
      </ul>
    </div>
    {fallback.length > 0 && <ul role="list" aria-labelledby={captionId} data-diagram-edge-fallback
      className="app-divider grid min-w-0 gap-1 border-t pt-2 text-caption text-muted-foreground">
      {fallback.map(({ edge, from, to }, index) =>
        <li key={index} data-diagram-fallback-edge={`${edge.from} ${edge.to}`}>{relationship(edge, from, to)}</li>)}
    </ul>}
  </figure>
}
