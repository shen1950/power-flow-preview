export interface Point {
  x: number;
  y: number;
}

export interface LayoutBusInput {
  key: string;
  x: number | null;
  y: number | null;
  isSlack: boolean;
}

export interface LayoutEdgeInput {
  fromKey: string;
  toKey: string;
}

export type LayoutMode = "coordinates" | "auto";
export type LayoutReason = "coords" | "missing-coords" | "degenerate-coords" | "no-buses";

export interface GraphLayout {
  mode: LayoutMode;
  reason: LayoutReason;
  width: number;
  height: number;
  positions: Map<string, Point>;
}

export interface NodeGeometry {
  key: string;
  cx: number;
  cy: number;
  r: number;
}

export interface EdgeGeometry {
  index: number;
  fromKey: string;
  toKey: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  arrowX: number;
  arrowY: number;
  angleDeg: number;
}

export interface GraphGeometry {
  mode: LayoutMode;
  width: number;
  height: number;
  nodes: NodeGeometry[];
  edges: EdgeGeometry[];
}

export type HitResult =
  | { kind: "node"; key: string }
  | { kind: "edge"; index: number }
  | null;

export const NODE_RADIUS = 17;
export const ARROW_SIZE = 9;
export const PAD_X = 84;
export const PAD_TOP = 56;
export const PAD_BOTTOM = 78;
export const LAYER_GAP = 188;
export const ROW_GAP = 104;
export const COMPONENT_GAP = 120;
export const MIN_CANVAS_W = 620;
export const MIN_CANVAS_H = 300;
export const COORD_CANVAS_W = 780;
export const COORD_CANVAS_H = 440;

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function hasFiniteCoords(bus: LayoutBusInput): boolean {
  return typeof bus.x === "number" && Number.isFinite(bus.x) && typeof bus.y === "number" && Number.isFinite(bus.y);
}

function layoutFromCoordinates(buses: LayoutBusInput[]): GraphLayout | null {
  if (!buses.every(hasFiniteCoords)) return null;
  const xs = buses.map((bus) => bus.x as number);
  const ys = buses.map((bus) => bus.y as number);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  if (spanX === 0 && spanY === 0) return null;

  const width = COORD_CANVAS_W;
  const height = COORD_CANVAS_H;
  const innerW = width - 2 * PAD_X;
  const innerH = height - PAD_TOP - PAD_BOTTOM;
  const positions = new Map<string, Point>();
  for (const bus of buses) {
    const x = spanX > 0 ? PAD_X + (((bus.x as number) - minX) / spanX) * innerW : width / 2;
    const y = spanY > 0 ? PAD_TOP + (((bus.y as number) - minY) / spanY) * innerH : PAD_TOP + innerH / 2;
    positions.set(bus.key, { x: round1(x), y: round1(y) });
  }
  return { mode: "coordinates", reason: "coords", width, height, positions };
}

interface ComponentLayout {
  keys: string[];
  local: Map<string, Point>;
  cols: number;
  rows: number;
}

function layoutComponent(
  rootKey: string,
  componentKeys: string[],
  order: Map<string, number>,
  adjacency: Map<string, Set<string>>,
): ComponentLayout {
  const inComponent = new Set(componentKeys);
  const levelOf = new Map<string, number>();
  levelOf.set(rootKey, 0);
  const queue: string[] = [rootKey];
  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head];
    const currentLevel = levelOf.get(current) ?? 0;
    const neighbors = [...(adjacency.get(current) ?? [])].filter((key) => inComponent.has(key));
    neighbors.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
    for (const neighbor of neighbors) {
      if (!levelOf.has(neighbor)) {
        levelOf.set(neighbor, currentLevel + 1);
        queue.push(neighbor);
      }
    }
  }
  let maxLevel = 0;
  for (const level of levelOf.values()) maxLevel = Math.max(maxLevel, level);
  const levels: string[][] = [];
  for (let level = 0; level <= maxLevel; level += 1) levels.push([]);
  for (const key of componentKeys) {
    const level = levelOf.get(key);
    if (level !== undefined) levels[level].push(key);
  }
  let rows = 1;
  for (const levelKeys of levels) {
    levelKeys.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
    rows = Math.max(rows, levelKeys.length);
  }
  const local = new Map<string, Point>();
  levels.forEach((levelKeys, level) => {
    const offset = ((rows - levelKeys.length) * ROW_GAP) / 2;
    levelKeys.forEach((key, row) => {
      local.set(key, { x: level * LAYER_GAP, y: offset + row * ROW_GAP });
    });
  });
  return { keys: componentKeys, local, cols: maxLevel + 1, rows };
}

function layoutAuto(buses: LayoutBusInput[], edges: LayoutEdgeInput[]): GraphLayout {
  const order = new Map<string, number>();
  const isSlack = new Map<string, boolean>();
  buses.forEach((bus, index) => {
    order.set(bus.key, index);
    isSlack.set(bus.key, bus.isSlack);
  });
  const adjacency = new Map<string, Set<string>>();
  for (const edge of edges) {
    if (edge.fromKey === edge.toKey) continue;
    if (!order.has(edge.fromKey) || !order.has(edge.toKey)) continue;
    if (!adjacency.has(edge.fromKey)) adjacency.set(edge.fromKey, new Set());
    if (!adjacency.has(edge.toKey)) adjacency.set(edge.toKey, new Set());
    adjacency.get(edge.fromKey)!.add(edge.toKey);
    adjacency.get(edge.toKey)!.add(edge.fromKey);
  }

  const visited = new Set<string>();
  const components: ComponentLayout[] = [];
  for (const bus of buses) {
    if (visited.has(bus.key)) continue;
    const componentKeys: string[] = [];
    const queue = [bus.key];
    visited.add(bus.key);
    for (let head = 0; head < queue.length; head += 1) {
      const current = queue[head];
      componentKeys.push(current);
      for (const neighbor of adjacency.get(current) ?? []) {
        if (!visited.has(neighbor)) {
          visited.add(neighbor);
          queue.push(neighbor);
        }
      }
    }
    componentKeys.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
    const rootKey = componentKeys.find((key) => isSlack.get(key) === true) ?? componentKeys[0];
    components.push(layoutComponent(rootKey, componentKeys, order, adjacency));
  }

  let totalW = 0;
  let totalH = 0;
  for (const comp of components) {
    totalW = Math.max(totalW, (comp.cols - 1) * LAYER_GAP);
    totalH += (comp.rows - 1) * ROW_GAP;
  }
  totalH += COMPONENT_GAP * Math.max(0, components.length - 1);

  const width = Math.max(MIN_CANVAS_W, totalW + 2 * PAD_X);
  const height = Math.max(MIN_CANVAS_H, totalH + PAD_TOP + PAD_BOTTOM);
  const offsetX = PAD_X + (width - 2 * PAD_X - totalW) / 2;
  const offsetY = PAD_TOP + (height - PAD_TOP - PAD_BOTTOM - totalH) / 2;

  const positions = new Map<string, Point>();
  let cursorY = offsetY;
  for (const comp of components) {
    for (const key of comp.keys) {
      const p = comp.local.get(key);
      if (!p) continue;
      positions.set(key, {
        x: round1(offsetX + p.x + ((totalW - (comp.cols - 1) * LAYER_GAP) / 2)),
        y: round1(cursorY + p.y),
      });
    }
    cursorY += (comp.rows - 1) * ROW_GAP + COMPONENT_GAP;
  }
  return { mode: "auto", reason: "missing-coords", width, height, positions };
}

export function computeLayout(buses: LayoutBusInput[], edges: LayoutEdgeInput[]): GraphLayout {
  if (buses.length === 0) {
    return { mode: "auto", reason: "no-buses", width: MIN_CANVAS_W, height: MIN_CANVAS_H, positions: new Map() };
  }
  if (buses.every(hasFiniteCoords)) {
    const fromCoords = layoutFromCoordinates(buses);
    if (fromCoords) return fromCoords;
    return { ...layoutAuto(buses, edges), reason: "degenerate-coords" };
  }
  return layoutAuto(buses, edges);
}

export interface GeometryEdgeInput {
  index: number;
  fromKey: string;
  toKey: string;
}

export function buildGeometry(
  layout: GraphLayout,
  busKeys: string[],
  edges: GeometryEdgeInput[],
  nodeRadius = NODE_RADIUS,
): GraphGeometry {
  const nodes: NodeGeometry[] = [];
  for (const key of busKeys) {
    const point = layout.positions.get(key);
    if (!point) continue;
    nodes.push({ key, cx: point.x, cy: point.y, r: nodeRadius });
  }
  const geometryEdges: EdgeGeometry[] = [];
  for (const edge of edges) {
    const from = layout.positions.get(edge.fromKey);
    const to = layout.positions.get(edge.toKey);
    if (!from || !to) continue;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1) continue;
    const stopDistance = nodeRadius + 13;
    const t = clamp(1 - stopDistance / dist, 0.12, 0.96);
    geometryEdges.push({
      index: edge.index,
      fromKey: edge.fromKey,
      toKey: edge.toKey,
      x1: from.x,
      y1: from.y,
      x2: to.x,
      y2: to.y,
      arrowX: round2(from.x + dx * t),
      arrowY: round2(from.y + dy * t),
      angleDeg: round2((Math.atan2(dy, dx) * 180) / Math.PI),
    });
  }
  return { mode: layout.mode, width: layout.width, height: layout.height, nodes, edges: geometryEdges };
}

export function arrowPath(arrowX: number, arrowY: number, angleDeg: number, size = ARROW_SIZE): string {
  const rad = (angleDeg * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  const px = -uy;
  const py = ux;
  const baseX = arrowX - ux * size;
  const baseY = arrowY - uy * size;
  const half = size * 0.55;
  const leftX = baseX + px * half;
  const leftY = baseY + py * half;
  const rightX = baseX - px * half;
  const rightY = baseY - py * half;
  return `M ${round2(arrowX)} ${round2(arrowY)} L ${round2(leftX)} ${round2(leftY)} L ${round2(rightX)} ${round2(rightY)} Z`;
}

export function distancePointToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq === 0) return Math.hypot(px - x1, py - y1);
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / lengthSq, 0, 1);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export interface HitTestOptions {
  nodePad?: number;
  edgeTolerance?: number;
}

export function hitTestGraph(geometry: GraphGeometry, x: number, y: number, options: HitTestOptions = {}): HitResult {
  const nodePad = options.nodePad ?? 3;
  const edgeTolerance = options.edgeTolerance ?? 7;
  let bestNode: { key: string; distance: number } | null = null;
  for (const node of geometry.nodes) {
    const distance = Math.hypot(x - node.cx, y - node.cy);
    if (distance <= node.r + nodePad) {
      if (!bestNode || distance < bestNode.distance) bestNode = { key: node.key, distance };
    }
  }
  if (bestNode) return { kind: "node", key: bestNode.key };

  let bestEdge: { index: number; distance: number } | null = null;
  for (const edge of geometry.edges) {
    const distance = distancePointToSegment(x, y, edge.x1, edge.y1, edge.x2, edge.y2);
    if (distance <= edgeTolerance) {
      if (!bestEdge || distance < bestEdge.distance) bestEdge = { index: edge.index, distance };
    }
  }
  if (bestEdge) return { kind: "edge", index: bestEdge.index };
  return null;
}
