import type { DiagramEdge, DiagramItem, DiagramPort, VisualizationDiagram } from '../../../shared/visualization-diagram'

export interface Point { x: number; y: number }
export interface Size { width: number; height: number }
interface Box extends Point, Size {}
interface Segment { from: Point; to: Point; direction: Point; length: number }
interface EdgeEndpoints { edge: DiagramEdge; from: DiagramItem; to: DiagramItem; arrival: Port }
interface RoutedEdge extends EdgeEndpoints { departure: Port; points: Point[] }
interface ConnectorSegment { edgeIndex: number; path: Segment }
type Port = Exclude<DiagramPort, 'auto'>

const NORMALS: Record<Port, Point> = {
  left: { x: -1, y: 0 }, right: { x: 1, y: 0 }, top: { x: 0, y: -1 }, bottom: { x: 0, y: 1 }
}
const FACING_PORTS: Record<Port, Port> = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' }

function center(box: Box): Point {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

function offset(point: Point, direction: Point, distance: number): Point {
  return { x: point.x + direction.x * distance, y: point.y + direction.y * distance }
}

function port(item: DiagramItem, target: DiagramItem, preferred: DiagramPort): Port {
  if (preferred !== 'auto') return preferred
  const a = center(item), b = center(target)
  const dx = b.x - a.x, dy = b.y - a.y
  if (Math.abs(dx / item.width) >= Math.abs(dy / item.height)) return dx < 0 ? 'left' : 'right'
  return dy < 0 ? 'top' : 'bottom'
}

function portPoint(item: DiagramItem, side: Port): Point {
  const position = center(item), normal = NORMALS[side]
  return { x: position.x + normal.x * item.width / 2, y: position.y + normal.y * item.height / 2 }
}

function forwardDistance(from: Point, to: Point, direction: Point) {
  return (to.x - from.x) * direction.x + (to.y - from.y) * direction.y
}

function route({ edge, from, to, arrival: arrivalPort }: EdgeEndpoints, departurePort: Port): Point[] {
  const departure = NORMALS[departurePort], arrival = NORMALS[arrivalPort]
  const start = portPoint(from, departurePort), end = portPoint(to, arrivalPort)
  if (edge.route === 'straight') return [start, end]

  const gap = 12
  const a = offset(start, departure, gap), b = offset(end, arrival, gap)
  if (departure.x !== 0 && arrival.x !== 0) {
    const x = departure.x === arrival.x
      ? (departure.x > 0 ? Math.max(a.x, b.x) : Math.min(a.x, b.x))
      : (a.x + b.x) / 2
    return [start, { x, y: a.y }, { x, y: b.y }, end]
  }
  if (departure.y !== 0 && arrival.y !== 0) {
    const y = departure.y === arrival.y
      ? (departure.y > 0 ? Math.max(a.y, b.y) : Math.min(a.y, b.y))
      : (a.y + b.y) / 2
    return [start, { x: a.x, y }, { x: b.x, y }, end]
  }
  return [start, a, departure.x !== 0 ? { x: b.x, y: a.y } : { x: a.x, y: b.y }, b, end]
}

function segments(points: Point[]): Segment[] {
  return points.slice(1).flatMap((to, index) => {
    const from = points[index]
    const dx = to.x - from.x, dy = to.y - from.y
    const length = Math.hypot(dx, dy)
    return length > 0 ? [{ from, to, length, direction: { x: dx / length, y: dy / length } }] : []
  })
}

function connector(points: Point[], arrow: boolean, unit: number, sharedStart?: Point) {
  const original = segments(points)
  const path = sharedStart ? segments([sharedStart, ...original.map(segment => segment.to)]) : original
  const first = path[0], last = path.at(-1)
  if (!first || !last) return { stroke: [], head: [], segments: path }

  const startInset = sharedStart ? 0 : Math.min(5 * unit, first.length / 5)
  const endInset = Math.min(5 * unit, last.length / 5)
  const start = offset(first.from, first.direction, startInset)
  const end = offset(last.to, last.direction, -endInset)
  const length = last.length - endInset - (first === last ? startInset : 0)
  const headLength = arrow ? Math.min(8 * unit, length * 0.58) : 0
  const body = [start, ...path.slice(0, -1).map(segment => segment.to), end]
  if (headLength < unit) return { stroke: body, head: [], segments: segments(body) }

  const back = offset(end, last.direction, -headLength)
  const halfWidth = Math.min(3.6 * unit, headLength / 2)
  const normal = { x: -last.direction.y, y: last.direction.x }
  const head = [offset(back, normal, halfWidth), end, offset(back, normal, -halfWidth)]
  return { stroke: body, head, segments: segments(body) }
}

function insideBox(box: Box, canvas: Size, inset: number) {
  return box.x >= inset && box.y >= inset &&
    box.x + box.width <= canvas.width - inset && box.y + box.height <= canvas.height - inset
}

function overlaps(a: Box, b: Box, inset: number) {
  return a.x < b.x + b.width + inset && a.x + a.width + inset > b.x &&
    a.y < b.y + b.height + inset && a.y + a.height + inset > b.y
}

/** Clip the finite shaft or arrowhead leg against an expanded label rectangle. */
function intersects(segment: Segment, box: Box, inset: number) {
  let min = 0, max = segment.length
  for (const axis of ['x', 'y'] as const) {
    const near = box[axis] - inset, far = box[axis] + (axis === 'x' ? box.width : box.height) + inset
    const step = segment.direction[axis], origin = segment.from[axis]
    if (Math.abs(step) < 1e-8) {
      if (origin < near || origin > far) return false
      continue
    }
    const first = (near - origin) / step, last = (far - origin) / step
    min = Math.max(min, Math.min(first, last))
    max = Math.min(max, Math.max(first, last))
    if (min > max) return false
  }
  return true
}

function facingArrival(branch: RoutedEdge, departure: Port): Port {
  return branch.edge.toPort === 'auto' ? FACING_PORTS[departure] : branch.arrival
}

function commonDeparture(arrows: RoutedEdge[], items: DiagramItem[]): Port | undefined {
  if (arrows.length < 2) return
  const initialSide = arrows[0].departure
  if (arrows.every(arrow => arrow.departure === initialSide && arrow.arrival === facingArrival(arrow, initialSide))) return
  const explicit = new Set(arrows.flatMap(({ edge }) => edge.fromPort === 'auto' ? [] : [edge.fromPort]))
  if (explicit.size > 1) return
  const from = arrows[0].from
  const sides = explicit.size ? [...explicit] : Object.keys(NORMALS) as Port[]
  let best: { side: Port; clearance: number } | undefined
  for (const side of sides) {
    const start = portPoint(from, side), normal = NORMALS[side]
    const approaches = arrows.map(branch => ({ ...branch, arrival: facingArrival(branch, side) }))
    const clearance = Math.min(...approaches.map(({ to, arrival }) => forwardDistance(start, portPoint(to, arrival), normal)))
    if (clearance <= 0) continue
    const relativeClearance = clearance / (normal.x ? from.width : from.height)
    if (best && relativeClearance <= best.clearance) continue
    // A common side is useful only if it does not move a branch through a
    // third node. Retain the individual ports for obstructed approaches.
    const blocked = approaches.some(arrow => segments(route(arrow, side)).some(segment =>
      items.some(item => intersects(segment, item, item === from || item === arrow.to ? -0.01 : 0))))
    if (!blocked) best = { side, clearance: relativeClearance }
  }
  return best?.side
}

function sharedArrowStarts(routes: RoutedEdge[], items: DiagramItem[], unit: number) {
  const groups = new Map<string, RoutedEdge[]>()
  for (const route of routes) {
    if (route.edge.kind !== 'arrow') continue
    const key = `${route.from.id}:${route.departure}`
    const group = groups.get(key) ?? []
    group.push(route)
    groups.set(key, group)
  }
  const starts = new Map<RoutedEdge, Point>()
  for (const group of groups.values()) {
    if (group.length < 2) continue
    const { from, departure } = group[0]
    const origin = portPoint(from, departure), normal = NORMALS[departure]
    const firstLegs = group.flatMap(branch => {
      const first = segments(branch.points)[0]
      return first ? [{ branch, first }] : []
    })
    const room = Math.min(...firstLegs.map(({ first }) => forwardDistance(origin, first.to, normal) / 5))
    const gap = Math.max(0, Math.min(5 * unit, room))
    let start = offset(origin, normal, gap)
    // Changing the angle of a straight edge to meet the shared point must
    // not introduce a collision with a nearby node.
    if (gap > 0 && firstLegs.some(({ branch, first }) => {
      const joined = segments([start, first.to])[0]
      return joined && items.some(item => {
        const inset = item === from || item === branch.to ? -0.01 : 0
        return intersects(joined, item, inset) && !intersects(first, item, inset)
      })
    })) start = origin
    for (const branch of group) starts.set(branch, start)
  }
  return starts
}

function findLabel(
  path: Segment[], size: Size, canvas: Size, obstacles: Box[], ink: ConnectorSegment[], edgeIndex: number, unit: number
): Point | undefined {
  const halfWidth = size.width / 2, halfHeight = size.height / 2
  if (size.width + 2 * unit > canvas.width || size.height + 2 * unit > canvas.height) return
  const ordered = [...path].sort((a, b) => b.length - a.length)
  let best: { score: number; point: Point } | undefined
  for (const segment of ordered) {
    const normal = { x: -segment.direction.y, y: segment.direction.x }
    const preferAbove = Math.abs(normal.y) >= Math.abs(normal.x)
    const sign = (preferAbove ? normal.y <= 0 : normal.x >= 0) ? 1 : -1
    const clearance = Math.abs(normal.x) * halfWidth + Math.abs(normal.y) * halfHeight + 7 * unit
    const lengthPenalty = (ordered[0].length - segment.length) / 8
    for (const fraction of [0.5, 0.35, 0.65, 0.2, 0.8]) {
      const anchor = offset(segment.from, segment.direction, segment.length * fraction)
      for (const side of [sign, -sign]) {
        const preference = lengthPenalty + Math.abs(fraction - 0.5) * 24 * unit + (side === sign ? 0 : 4 * unit)
        for (const gap of [0, 4, 8, 12]) {
          const score = preference + gap * unit
          if (best && score >= best.score) break
          const point = offset(anchor, normal, (clearance + gap * unit) * side)
          const box = { x: point.x - halfWidth, y: point.y - halfHeight, ...size }
          if (!insideBox(box, canvas, unit) || obstacles.some(obstacle => overlaps(box, obstacle, 3 * unit))) continue
          // The chosen shaft point gives an upper bound on the distance to
          // this connector. Require more space from any other connector so a
          // label in a fan of lines belongs to the visibly nearest one.
          const distance = Math.hypot(Math.max(0, Math.abs(point.x - anchor.x) - halfWidth),
            Math.max(0, Math.abs(point.y - anchor.y) - halfHeight))
          if (distance > 24 * unit || ink.some(({ path, edgeIndex: owner }) =>
            intersects(path, box, owner === edgeIndex ? 3 * unit : distance + 2 * unit))) continue
          best = { score, point }
          break
        }
      }
    }
  }
  return best?.point
}

export function diagramRoutes(node: VisualizationDiagram) {
  const items = new Map(node.items.map(item => [item.id, item]))
  const outgoing = new Map<string, RoutedEdge[]>()
  const initial: RoutedEdge[] = node.edges.map(edge => {
    const from = items.get(edge.from)!, to = items.get(edge.to)!
    const departure = port(from, to, edge.fromPort), arrival = port(to, from, edge.toPort)
    const endpoints = { edge, from, to, arrival }
    const branch = { ...endpoints, departure, points: route(endpoints, departure) }
    if (edge.kind === 'arrow') {
      const group = outgoing.get(from.id) ?? []
      group.push(branch)
      outgoing.set(from.id, group)
    }
    return branch
  })
  const commonPorts = new Map([...outgoing].map(([id, arrows]) => [id, commonDeparture(arrows, node.items)]))
  const edges = initial.map(branch => {
    const departure = commonPorts.get(branch.from.id)
    if (branch.edge.kind !== 'arrow' || !departure) return branch
    const arrival = facingArrival(branch, departure)
    const endpoints = { ...branch, arrival }
    return departure === branch.departure && arrival === branch.arrival
      ? branch : { ...endpoints, departure, points: route(endpoints, departure) }
  })
  const points = edges.flatMap(edge => edge.points)
  const x = points.map(point => point.x), y = points.map(point => point.y)
  // A port can be flush with the canvas edge. Keep the authored route and
  // reserve space outside the drawing for the connector, including its stroke.
  const padding = (overflow: number) => overflow > 0 ? Math.ceil(overflow) + 2 : undefined
  return {
    edges,
    padding: {
      paddingLeft: padding(-Math.min(0, ...x)),
      paddingRight: padding(Math.max(node.width, ...x) - node.width),
      paddingTop: padding(-Math.min(0, ...y)),
      paddingBottom: padding(Math.max(node.height, ...y) - node.height)
    }
  }
}

export function diagramConnectors(node: VisualizationDiagram, routes: RoutedEdge[], pixelWidth: number, labelSizes: (Size | undefined)[]) {
  const unit = node.width / pixelWidth
  const obstacles: Box[] = [...node.items]
  const starts = sharedArrowStarts(routes, node.items, unit)
  const rendered = routes.map(branch => connector(branch.points, branch.edge.kind === 'arrow', unit, starts.get(branch)))
  const ink = rendered.flatMap(({ segments: shaft, head }, edgeIndex) =>
    [...shaft, ...segments(head)].map(path => ({ edgeIndex, path })))
  return routes.map(({ edge, from, to }, index) => {
    const { stroke, head, segments: shaft } = rendered[index]
    const measured = labelSizes[index]
    const size = measured && { width: measured.width * unit, height: measured.height * unit }
    const label = size && findLabel(shaft, size, node, obstacles, ink, index, unit)
    if (label && size) obstacles.push({ x: label.x - size.width / 2, y: label.y - size.height / 2, ...size })
    return { edge, from, to, label, stroke, head }
  })
}
