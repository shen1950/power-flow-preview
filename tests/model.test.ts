import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  busTypeLabel,
  DEFAULT_DISCLAIMER,
  EXPECTED_SCHEMA,
  isAcceptedSchema,
  isPowerFlowResult,
  parseBusType,
  parseContent,
  resolveMetric,
  type ParsedContent,
  type PowerFlowResult,
} from "../src/core/model.ts";

const dataDir = path.join(import.meta.dirname, "..", "samples", "data");
const readSample = (name: string) => readFileSync(path.join(dataDir, name), "utf8");
const parseSample = (name: string, fileName = name): ParsedContent => {
  const text = readSample(name);
  return parseContent(text, { fileName, byteSize: Buffer.byteLength(text, "utf8") });
};
const parseText = (value: unknown, meta: { fileName?: string; truncated?: boolean } = {}): ParsedContent => {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return parseContent(text, { fileName: meta.fileName ?? "test.json", ...(meta.truncated ? { truncated: true } : {}) });
};
const asModel = (parsed: ParsedContent): PowerFlowResult => {
  assert.equal(parsed.kind, "power-flow-result");
  if (!isPowerFlowResult(parsed)) throw new Error("expected model");
  return parsed;
};

test("default 样例解析为自洽的潮流结果模型（坐标布局）", () => {
  const model = asModel(parseSample("default.json", "power_flow_result_demo_5bus.json"));
  assert.equal(model.schema, EXPECTED_SCHEMA);
  assert.equal(model.schemaDeclared, true);
  assert.equal(model.baseMva, 100);
  assert.equal(model.baseMvaDeclared, true);
  assert.equal(model.buses.length, 5);
  assert.equal(model.branches.length, 4);
  assert.equal(model.layout.mode, "coordinates");
  assert.equal(model.anomalies.length, 0);
  assert.equal(model.derived.loadMw, 50);
  assert.equal(model.derived.loadMvar, 16);
  assert.equal(model.derived.genMw, 51.55);
  assert.equal(model.derived.genMvar, 16.68);
  assert.ok(Math.abs((model.derived.lossMw ?? 0) - 1.55) < 1e-9);
  assert.ok(Math.abs((model.derived.lossMvar ?? 0) - 0.68) < 1e-9);
  assert.equal(model.derived.vMinPu, 0.988);
  assert.equal(model.derived.vMaxPu, 1.04);
  assert.equal(model.derived.vMinBusKey, "5");
  assert.equal(model.derived.vMaxBusKey, "1");
  assert.deepEqual(model.derived.violationBusKeys, []);
  assert.deepEqual(model.derived.overloadBranchIndices, []);
  assert.deepEqual(model.derived.isolatedBusKeys, []);
  // 数字自洽：总发电 = 总负荷 + 网损
  assert.ok(Math.abs((model.derived.genMw ?? 0) - ((model.derived.loadMw ?? 0) + (model.derived.lossMw ?? 0))) < 1e-9);
  const bus1 = model.busByKey.get("1")!;
  assert.equal(bus1.type, "slack");
  assert.equal(model.busByKey.get("2")!.type, "pv");
  assert.equal(model.busByKey.get("3")!.type, "pq");
  const branch0 = model.branchByIndex.get(0)!;
  assert.equal(branch0.loadingSource, "given");
  assert.equal(branch0.loadingPct, 37.6);
  assert.equal(branch0.loadingState, "ok");
});

test("no-coords 样例使用自动布局并给出提示", () => {
  const model = asModel(parseSample("no-coords.json"));
  assert.equal(model.layout.mode, "auto");
  assert.equal(model.layout.reason, "missing-coords");
  assert.deepEqual(model.anomalies.map((a) => a.code), ["auto-layout"]);
  assert.equal(model.derived.busCount, 5);
});

test("violations 样例识别低/高电压、过载、偏高、孤立节点与非有限数字", () => {
  const model = asModel(parseSample("violations.json", "power_flow_result_violations.json"));
  assert.deepEqual(model.derived.lowVoltageKeys, ["2", "3"]);
  assert.deepEqual(model.derived.highVoltageKeys, ["4"]);
  assert.deepEqual(model.derived.violationBusKeys, ["2", "3", "4"]);
  assert.deepEqual(model.derived.overloadBranchIndices, [0]);
  assert.deepEqual(model.derived.warnBranchIndices, [1]);
  assert.deepEqual(model.derived.isolatedBusKeys, ["5"]);
  assert.equal(model.busByKey.get("4")!.hasExplicitViolationFlag, true);
  assert.equal(model.busByKey.get("5")!.vmPu, null);
  assert.deepEqual(model.busByKey.get("5")!.invalidFields, ["vm_pu"]);
  assert.equal(model.busByKey.get("5")!.isolated, true);
  assert.equal(model.busByKey.get("1")!.type, "slack");
  assert.equal(model.busByKey.get("3")!.type, "pq");
  const codes = model.anomalies.map((a) => a.code);
  assert.ok(codes.includes("non-finite"));
  assert.ok(codes.includes("isolated-bus"));
  assert.ok(codes.includes("auto-layout"));
  assert.ok(!codes.includes("summary-mismatch"));
  assert.equal(model.declared.violationCount, 4);
  assert.equal(model.derived.violationBusKeys.length + model.derived.overloadBranchIndices.length, 4);
});

test("降级：空文件和畸形 JSON", () => {
  const empty = parseSample("empty.json");
  assert.equal(empty.kind, "empty");
  const malformed = parseSample("malformed.json");
  assert.equal(malformed.kind, "invalid-json");
  if (malformed.kind !== "invalid-json") return;
  assert.ok(malformed.excerpt.includes("<script>alert('pf-xss')</script>"));
  assert.equal(malformed.truncated, false);
  const truncated = parseText("{", { truncated: true });
  assert.equal(truncated.kind, "invalid-json");
  if (truncated.kind === "invalid-json") assert.equal(truncated.truncated, true);
});

test("降级：普通 JSON、非对象、缺 schema、schema 不匹配", () => {
  const other = parseSample("other-json.json", "ordinary_config.json");
  assert.equal(other.kind, "non-schema");
  if (other.kind === "non-schema") {
    assert.equal(other.reason, "missing-schema");
    assert.ok(other.topKeys.includes("name"));
    assert.ok(other.excerpt.includes("<img"));
  }
  const arrayRoot = parseText([1, 2, 3]);
  assert.equal(arrayRoot.kind, "non-schema");
  if (arrayRoot.kind === "non-schema") {
    assert.equal(arrayRoot.reason, "not-object");
    assert.equal(arrayRoot.valueType, "array");
  }
  const mismatch = parseText({ schema: "motor-design-calc/efficiency-map/v1", buses: [], branches: [] });
  assert.equal(mismatch.kind, "non-schema");
  if (mismatch.kind === "non-schema") {
    assert.equal(mismatch.reason, "schema-mismatch");
    assert.equal(mismatch.foundSchema, "motor-design-calc/efficiency-map/v1");
  }
  const noSchemaNoArrays = parseText({ hello: "world" });
  assert.equal(noSchemaNoArrays.kind, "non-schema");
  if (noSchemaNoArrays.kind === "non-schema") assert.equal(noSchemaNoArrays.reason, "missing-schema");
});

test("降级：缺字段或不完整结构返回 incomplete", () => {
  const missing = parseSample("missing-fields.json");
  assert.equal(missing.kind, "incomplete");
  if (missing.kind !== "incomplete") return;
  assert.ok(missing.problems[0].includes("buses"));
  const emptyBuses = parseText({ schema: EXPECTED_SCHEMA, buses: [] });
  assert.equal(emptyBuses.kind, "incomplete");
  const notArray = parseText({ schema: EXPECTED_SCHEMA, buses: {} });
  assert.equal(notArray.kind, "incomplete");
  const noValidIds = parseText({ schema: EXPECTED_SCHEMA, buses: [{ name: "x" }, 5] });
  assert.equal(noValidIds.kind, "incomplete");
});

test("缺少 schema 但含 buses/branches 数组时按结构识别并提示", () => {
  const model = asModel(
    parseText({
      title: "无 schema",
      buses: [
        { id: 1, type: "slack", vm_pu: 1.0, x: 0, y: 0 },
        { id: 2, type: "pq", vm_pu: 0.99, x: 100, y: 0 },
      ],
      branches: [{ from: 1, to: 2, loading_pct: 10 }],
    }),
  );
  assert.equal(model.schemaDeclared, false);
  assert.equal(model.anomalies[0].code, "missing-schema");
  assert.equal(model.branches.length, 1);
});

test("接受 $schema URL 形式与常见字段别名", () => {
  assert.equal(isAcceptedSchema("power-flow-result/v1"), true);
  assert.equal(isAcceptedSchema(" PowerFlow-Result/V1 "), true);
  assert.equal(isAcceptedSchema("https://example.invalid/schemas/power-flow-result/v1"), true);
  assert.equal(isAcceptedSchema("power-flow-result/v2"), false);

  const model = asModel(
    parseText({
      $schema: "https://example.invalid/schemas/power-flow-result/v1",
      title: "别名样例",
      sn_mva: 50,
      nodes: [
        { bus: "B1", label: "平衡", bus_type: "ref", load_mw: 0, q_load_mvar: 0, voltage: 1.02, angle_deg: 0, coordinates: [0, 0] },
        { bus: "B2", label: "负荷", bus_type: "load", load_mw: 10, q_load_mvar: 4, voltage: 0.97, angle_deg: -2, pos: { x: 100, y: 50 } },
      ],
      lines: [
        {
          from_bus: "B1",
          to_bus: "B2",
          r_pu: 0.01,
          x_pu: 0.05,
          rate_a: 20,
          pf_mw: 10.2,
          qf_mvar: 4.2,
          pt_mw: -10.0,
          qt_mvar: -4.0,
          p_loss_mw: 0.2,
        },
      ],
    }),
  );
  assert.equal(model.baseMva, 50);
  assert.equal(model.buses.length, 2);
  assert.equal(model.buses[0].type, "slack");
  assert.equal(model.buses[1].type, "pq");
  assert.equal(model.buses[1].name, "负荷");
  assert.equal(model.layout.mode, "coordinates");
  const branch = model.branches[0];
  assert.equal(branch.fromKey, "B1");
  assert.equal(branch.toKey, "B2");
  assert.equal(branch.loadingSource, "computed");
  assert.ok(Math.abs((branch.loadingPct ?? 0) - (Math.hypot(10.2, 4.2) / 20) * 100) < 1e-9);
  assert.ok(Math.abs((branch.sFromMva ?? 0) - Math.hypot(10.2, 4.2)) < 1e-9);
  assert.equal(branch.lossMw, 0.2);
  // 没有 summary 时由逐项推导
  assert.equal(model.declared.present, false);
  const load = resolveMetric(model.declared.totalLoadMw, model.derived.loadMw);
  assert.equal(load.source, "derived");
  assert.equal(load.value, 10);
  assert.equal(model.derived.lossMw, 0.2);
});

test("缺 loss 时由首末端有功潮流求和，缺 loading 时由额定容量与视在功率推算", () => {
  const model = asModel(
    parseText({
      schema: EXPECTED_SCHEMA,
      buses: [
        { id: 1, name: "A", type: 3, vm_pu: 1.0 },
        { id: 2, name: "B", type: 1, vm_pu: 0.99 },
      ],
      branches: [{ from: 1, to: 2, rating_mva: 50, p_from_mw: 30, q_from_mvar: 0, p_to_mw: -29.5, q_to_mvar: 0 }],
    }),
  );
  const branch = model.branches[0];
  assert.equal(branch.loadingSource, "computed");
  assert.ok(Math.abs((branch.loadingPct ?? 0) - 60) < 1e-9);
  assert.ok(Math.abs((branch.lossMw ?? 0) - 0.5) < 1e-9);
  assert.equal(branch.lossMvar, 0);
  assert.equal(model.derived.lossMw, 0.5);
});

test("无效数字、重复节点、悬空/自环支路都会告警并降级", () => {
  const model = asModel(
    parseText({
      schema: EXPECTED_SCHEMA,
      title: "脏数据",
      base_mva: "abc",
      limits: { v_min_pu: 1.2, v_max_pu: 0.8 },
      buses: [
        { id: 1, name: "A", type: "slack", vm_pu: "NaN", pd_mw: "oops", x: 0, y: 0 },
        { id: 1, name: "重复", type: "pq", vm_pu: 1.0 },
        "not-an-object",
        { id: 2, name: "B", type: "weird", vm_pu: 1.0, x: 100, y: 0 },
        { id: 3, name: "C", type: "pv", vm_pu: 1.0 },
      ],
      branches: [
        { from: 1, to: 2, rating_mva: 0, loading_pct: -5, r: "bad" },
        { from: 1, to: 99 },
        { from: 2, to: 2 },
        { from: 2, to: 3 },
        { from: 3, to: 1 },
        { from: 2, to: 3, loading_pct: 50 },
      ],
      summary: { loss_mw: 99, total_load_mw: 10, violation_count: 7 },
    }),
  );
  assert.equal(model.buses.length, 3);
  assert.equal(model.busByKey.get("1")!.name, "A");
  assert.equal(model.busByKey.get("1")!.vmPu, null);
  assert.deepEqual(model.busByKey.get("1")!.invalidFields, ["pd_mw", "vm_pu"]);
  assert.equal(model.busByKey.get("1")!.type, "slack");
  assert.equal(model.busByKey.get("2")!.type, "unknown");
  assert.equal(model.buses[2].type, "pv");
  assert.equal(model.baseMva, 100);
  assert.equal(model.baseMvaDeclared, false);
  // limits 非法 → 回退默认阈值，vm 1.0 不越限
  assert.equal(model.limits.vMinPu, 0.9);
  assert.equal(model.limits.vMaxPu, 1.1);
  assert.equal(model.branches.length, 4);
  const codes = model.anomalies.map((a) => a.code);
  for (const expected of ["base-mva-invalid", "limits-invalid", "bus-duplicate", "bus-invalid", "non-finite", "bus-type-unknown", "rating-invalid", "loading-invalid", "branch-dangling", "branch-self-loop", "summary-mismatch"]) {
    assert.ok(codes.includes(expected), `缺少告警 ${expected}`);
  }
  // 部分节点缺少坐标 → 自动布局
  assert.equal(model.layout.mode, "auto");
  assert.equal(model.layout.reason, "missing-coords");
  assert.ok(codes.includes("auto-layout"));
});

test("单节点网络不报孤立告警；branches 非数组按 0 条处理", () => {
  const single = asModel(
    parseText({
      schema: EXPECTED_SCHEMA,
      buses: [{ id: 1, type: "slack", vm_pu: 1.0 }],
      branches: "oops",
    }),
  );
  assert.equal(single.branches.length, 0);
  assert.deepEqual(single.derived.isolatedBusKeys, []);
  const codes = single.anomalies.map((a) => a.code);
  assert.ok(codes.includes("branches-invalid"));
  assert.ok(codes.includes("no-branches"));
  assert.equal(single.layout.mode, "auto");
});

test("自定义 limits 生效，截断读取会提示", () => {
  const model = asModel(
    parseText(
      {
        schema: EXPECTED_SCHEMA,
        limits: { v_min_pu: 0.95, v_max_pu: 1.05, loading_warn_pct: 60, loading_overload_pct: 70 },
        buses: [
          { id: 1, type: "slack", vm_pu: 0.94, x: 0, y: 0 },
          { id: 2, type: "pq", vm_pu: 1.0, x: 100, y: 0 },
        ],
        branches: [{ from: 1, to: 2, loading_pct: 65 }],
      },
      { truncated: true },
    ),
  );
  assert.equal(model.buses[0].voltageState, "low");
  assert.equal(model.branches[0].loadingState, "warn");
  assert.equal(model.limits.loadingOverPct, 70);
  assert.ok(model.anomalies.some((a) => a.code === "read-truncated"));
});

test("缺失 base_mva 使用默认值并记录提示", () => {
  const model = asModel(parseText({ schema: EXPECTED_SCHEMA, buses: [{ id: 1, type: "slack", vm_pu: 1.0 }] }));
  assert.equal(model.baseMva, 100);
  assert.equal(model.baseMvaDeclared, false);
  assert.ok(model.anomalies.some((a) => a.code === "base-mva-default"));
});

test("parseBusType 与标签覆盖数值、字符串与未知值", () => {
  assert.equal(parseBusType(3).type, "slack");
  assert.equal(parseBusType(2).type, "pv");
  assert.equal(parseBusType(1).type, "pq");
  assert.equal(parseBusType(4).type, "isolated");
  assert.equal(parseBusType(0).type, "unknown");
  assert.equal(parseBusType(" REF ").type, "slack");
  assert.equal(parseBusType("generator").type, "pv");
  assert.equal(parseBusType("Load").type, "pq");
  assert.equal(parseBusType("平衡节点").type, "slack");
  assert.equal(parseBusType("weird").invalid, true);
  assert.equal(parseBusType(undefined).missing, true);
  assert.equal(parseBusType(null).missing, true);
  assert.equal(parseBusType({}).invalid, true);
  assert.equal(busTypeLabel("slack"), "平衡节点（slack）");
  assert.equal(busTypeLabel("pv"), "PV 发电机节点");
  assert.equal(busTypeLabel("pq"), "PQ 负荷节点");
  assert.equal(busTypeLabel("isolated"), "孤立节点");
  assert.equal(busTypeLabel("unknown"), "未知类型");
  assert.ok(DEFAULT_DISCLAIMER.includes("不做潮流计算"));
  assert.equal(resolveMetric(null, null).source, "none");
  assert.equal(resolveMetric(5, 7).source, "declared");
  assert.equal(resolveMetric(undefined, 7).value, 7);
});

test("summary 与逐项数据不一致时给出告警", () => {
  const model = asModel(
    parseText({
      schema: EXPECTED_SCHEMA,
      buses: [
        { id: 1, type: "slack", vm_pu: 1.0, pd_mw: 10, x: 0, y: 0 },
        { id: 2, type: "pq", vm_pu: 0.99, x: 100, y: 0 },
      ],
      branches: [{ from: 1, to: 2, loss_mw: 1, loading_pct: 10 }],
      summary: { total_load_mw: 10, loss_mw: 5, v_min_pu: 0.99, v_max_pu: 1.0, violation_count: 0 },
    }),
  );
  const mismatches = model.anomalies.filter((a) => a.code === "summary-mismatch");
  assert.equal(mismatches.length, 1);
  assert.ok(mismatches[0].message.includes("loss_mw"));
  assert.equal(model.declared.lossMw, 5);
  assert.equal(model.derived.lossMw, 1);
});
