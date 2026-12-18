import test from "node:test";
import assert from "node:assert/strict";
import {
  ARROW_SIZE,
  arrowPath,
  buildGeometry,
  computeLayout,
  COORD_CANVAS_H,
  COORD_CANVAS_W,
  distancePointToSegment,
  hitTestGraph,
  LAYER_GAP,
  NODE_RADIUS,
  PAD_BOTTOM,
  PAD_TOP,
  PAD_X,
  type LayoutBusInput,
  type LayoutEdgeInput,
} from "../src/core/topology.ts";

const coordsBuses: LayoutBusInput[] = [
  { key: "1", x: 80, y: 160, isSlack: true },
  { key: "2", x: 260, y: 80, isSlack: false },
  { key: "3", x: 260, y: 260, isSlack: false },
  { key: "4", x: 470, y: 110, isSlack: false },
  { key: "5", x: 470, y: 250, isSlack: false },
];
const coordsEdges: LayoutEdgeInput[] = [
  { fromKey: "1", toKey: "2" },
  { fromKey: "1", toKey: "3" },
  { fromKey: "2", toKey: "4" },
  { fromKey: "2", toKey: "5" },
];

test("有 x/y 坐标时按坐标映射到画布内", () => {
  const layout = computeLayout(coordsBuses, coordsEdges);
  assert.equal(layout.mode, "coordinates");
  assert.equal(layout.reason, "coords");
  assert.equal(layout.width, COORD_CANVAS_W);
  assert.equal(layout.height, COORD_CANVAS_H);
  const p1 = layout.positions.get("1")!;
  const p4 = layout.positions.get("4")!;
  assert.equal(p1.x, PAD_X);
  assert.equal(p4.x, COORD_CANVAS_W - PAD_X);
  const p2 = layout.positions.get("2")!;
  assert.equal(p2.y, PAD_TOP);
  const p3 = layout.positions.get("3")!;
  assert.equal(p3.y, COORD_CANVAS_H - PAD_BOTTOM);
});

test("没有坐标时自动分层布局确定且可重现", () => {
  const buses: LayoutBusInput[] = [
    { key: "1", x: null, y: null, isSlack: true },
    { key: "2", x: null, y: null, isSlack: false },
    { key: "3", x: null, y: null, isSlack: false },
    { key: "4", x: null, y: null, isSlack: false },
  ];
  const edges: LayoutEdgeInput[] = [
    { fromKey: "1", toKey: "2" },
    { fromKey: "1", toKey: "3" },
    { fromKey: "2", toKey: "4" },
  ];
  const first = computeLayout(buses, edges);
  const second = computeLayout(buses, edges);
  assert.equal(first.mode, "auto");
  assert.equal(first.reason, "missing-coords");
  assert.deepEqual([...first.positions.entries()], [...second.positions.entries()]);
  const x1 = first.positions.get("1")!.x;
  const x2 = first.positions.get("2")!.x;
  const x4 = first.positions.get("4")!.x;
  assert.ok(x1 < x2 && x2 < x4);
  assert.equal(x2 - x1, LAYER_GAP);
  assert.equal(x4 - x2, LAYER_GAP);
});

test("自动布局以平衡节点为根，同层节点按输入顺序排列", () => {
  const buses: LayoutBusInput[] = [
    { key: "a", x: null, y: null, isSlack: false },
    { key: "b", x: null, y: null, isSlack: true },
    { key: "c", x: null, y: null, isSlack: false },
  ];
  const layout = computeLayout(buses, [
    { fromKey: "b", toKey: "a" },
    { fromKey: "b", toKey: "c" },
  ]);
  const pa = layout.positions.get("a")!;
  const pb = layout.positions.get("b")!;
  const pc = layout.positions.get("c")!;
  assert.ok(pb.x < pa.x);
  assert.equal(pa.x, pc.x);
  assert.ok(pa.y < pc.y);
});

test("部分缺坐标或坐标全部重合时退回自动布局", () => {
  const partial: LayoutBusInput[] = [
    { key: "1", x: 0, y: 0, isSlack: true },
    { key: "2", x: null, y: null, isSlack: false },
  ];
  const partialLayout = computeLayout(partial, [{ fromKey: "1", toKey: "2" }]);
  assert.equal(partialLayout.mode, "auto");
  assert.equal(partialLayout.reason, "missing-coords");

  const degenerate: LayoutBusInput[] = [
    { key: "1", x: 5, y: 5, isSlack: true },
    { key: "2", x: 5, y: 5, isSlack: false },
  ];
  const degenerateLayout = computeLayout(degenerate, [{ fromKey: "1", toKey: "2" }]);
  assert.equal(degenerateLayout.mode, "auto");
  assert.equal(degenerateLayout.reason, "degenerate-coords");
});

test("同一直线坐标（仅 x 相同或仅 y 相同）仍按坐标布局", () => {
  const vertical: LayoutBusInput[] = [
    { key: "1", x: 10, y: 0, isSlack: true },
    { key: "2", x: 10, y: 100, isSlack: false },
  ];
  const layout = computeLayout(vertical, [{ fromKey: "1", toKey: "2" }]);
  assert.equal(layout.mode, "coordinates");
  assert.ok(layout.positions.get("2")!.y > layout.positions.get("1")!.y);
  assert.equal(layout.positions.get("1")!.x, layout.positions.get("2")!.x);
});

test("无节点与孤立分量布局", () => {
  const empty = computeLayout([], []);
  assert.equal(empty.reason, "no-buses");
  assert.equal(empty.positions.size, 0);

  const buses: LayoutBusInput[] = [
    { key: "1", x: null, y: null, isSlack: true },
    { key: "2", x: null, y: null, isSlack: false },
    { key: "iso", x: null, y: null, isSlack: false },
  ];
  const layout = computeLayout(buses, [{ fromKey: "1", toKey: "2" }]);
  const p1 = layout.positions.get("1")!;
  const p2 = layout.positions.get("2")!;
  const pIso = layout.positions.get("iso")!;
  assert.ok(pIso.y > p2.y);
  assert.ok(pIso.x > p1.x && pIso.x < p2.x);
});

test("buildGeometry 生成节点与带方向箭头的边几何", () => {
  const layout = computeLayout(coordsBuses, coordsEdges);
  const geometry = buildGeometry(
    layout,
    coordsBuses.map((b) => b.key),
    [
      { index: 0, fromKey: "1", toKey: "2" },
      { index: 1, fromKey: "1", toKey: "3" },
      { index: 2, fromKey: "2", toKey: "missing" },
      { index: 3, fromKey: "4", toKey: "4" },
    ],
  );
  assert.equal(geometry.nodes.length, 5);
  assert.equal(geometry.edges.length, 2);
  const edge0 = geometry.edges[0];
  assert.equal(edge0.index, 0);
  const from = layout.positions.get("1")!;
  const to = layout.positions.get("2")!;
  const distToTarget = Math.hypot(edge0.arrowX - to.x, edge0.arrowY - to.y);
  assert.ok(Math.abs(distToTarget - (NODE_RADIUS + 13)) < 0.5);
  const distToFrom = Math.hypot(edge0.arrowX - from.x, edge0.arrowY - from.y);
  const total = Math.hypot(to.x - from.x, to.y - from.y);
  assert.ok(Math.abs(distToFrom + distToTarget - total) < 0.5);
});

test("buildGeometry 为水平和垂直方向的边给出正确角度", () => {
  const layout = computeLayout(
    [
      { key: "a", x: null, y: null, isSlack: true },
      { key: "b", x: null, y: null, isSlack: false },
      { key: "c", x: null, y: null, isSlack: false },
    ],
    [
      { fromKey: "a", toKey: "b" },
      { fromKey: "a", toKey: "c" },
    ],
  );
  assert.equal(layout.mode, "auto");
  const geometry = buildGeometry(layout, ["a", "b", "c"], [
    { index: 0, fromKey: "a", toKey: "b" },
    { index: 1, fromKey: "a", toKey: "c" },
  ]);
  const pa = layout.positions.get("a")!;
  const pb = layout.positions.get("b")!;
  const pc = layout.positions.get("c")!;
  assert.equal(geometry.edges[0].angleDeg, Math.round((Math.atan2(pb.y - pa.y, pb.x - pa.x) * 180) / Math.PI * 100) / 100);
  assert.equal(geometry.edges[1].angleDeg, Math.round((Math.atan2(pc.y - pa.y, pc.x - pa.x) * 180) / Math.PI * 100) / 100);
  assert.ok(geometry.edges[0].angleDeg < 0);
  assert.ok(geometry.edges[1].angleDeg > 0);
  assert.equal(geometry.edges[0].y1, pa.y);
  assert.equal(geometry.edges[0].y2, pb.y);
});

test("arrowPath 生成三角形路径且随方向旋转", () => {
  const right = arrowPath(100, 50, 0);
  const down = arrowPath(100, 50, 90);
  assert.match(right, /^M 100 50 L [-\d.]+ [-\d.]+ L [-\d.]+ [-\d.]+ Z$/);
  assert.notEqual(right, down);
  const nums = right.match(/-?\d+(?:\.\d+)?/g) ?? [];
  assert.equal(nums.length, 6);
  assert.ok(right.includes(`${ARROW_SIZE}`));
});

test("hitTestGraph 命中节点、边与空白区域", () => {
  const layout = computeLayout(coordsBuses, coordsEdges);
  const geometry = buildGeometry(
    layout,
    coordsBuses.map((b) => b.key),
    coordsEdges.map((edge, index) => ({ index, fromKey: edge.fromKey, toKey: edge.toKey })),
  );
  const p2 = layout.positions.get("2")!;
  assert.deepEqual(hitTestGraph(geometry, p2.x, p2.y), { kind: "node", key: "2" });
  assert.deepEqual(hitTestGraph(geometry, p2.x + NODE_RADIUS, p2.y), { kind: "node", key: "2" });
  assert.equal(hitTestGraph(geometry, 5, 5), null);

  const p1 = layout.positions.get("1")!;
  const midX = (p1.x + p2.x) / 2;
  const midY = (p1.y + p2.y) / 2;
  const edgeHit = hitTestGraph(geometry, midX, midY);
  assert.equal(edgeHit?.kind, "edge");
  assert.equal(edgeHit?.kind === "edge" ? edgeHit.index : -1, 0);

  assert.equal(hitTestGraph(geometry, -100, -100), null);
});

test("节点命中优先于边，且边容差可配置", () => {
  const layout = computeLayout(
    [
      { key: "a", x: 0, y: 0, isSlack: true },
      { key: "b", x: 200, y: 0, isSlack: false },
    ],
    [],
  );
  const geometry = buildGeometry(layout, ["a", "b"], [{ index: 0, fromKey: "a", toKey: "b" }]);
  const pa = layout.positions.get("a")!;
  const pb = layout.positions.get("b")!;
  assert.deepEqual(hitTestGraph(geometry, pa.x, pa.y), { kind: "node", key: "a" });
  const midX = (pa.x + pb.x) / 2;
  assert.deepEqual(hitTestGraph(geometry, midX, pa.y + 6), { kind: "edge", index: 0 });
  assert.equal(hitTestGraph(geometry, midX, pa.y + 9), null);
  assert.deepEqual(hitTestGraph(geometry, midX, pa.y + 9, { edgeTolerance: 10 }), { kind: "edge", index: 0 });
});

test("distancePointToSegment 计算垂距与端点距离", () => {
  assert.equal(distancePointToSegment(5, 3, 0, 0, 10, 0), 3);
  assert.equal(distancePointToSegment(-3, 4, 0, 0, 10, 0), 5);
  assert.equal(distancePointToSegment(13, 4, 0, 0, 10, 0), 5);
  assert.equal(distancePointToSegment(2, 2, 5, 5, 5, 5), Math.hypot(3, 3));
});
