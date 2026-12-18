import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { escapeHtml } from "../src/core/escape.ts";
import { isPowerFlowResult, parseContent, type ParsedContent, type PowerFlowResult } from "../src/core/model.ts";
import {
  describeBranch,
  describeBus,
  renderBranchDetailHtml,
  renderBranchTooltipHtml,
  renderBusDetailHtml,
  renderLoadingHtml,
  renderNodeTooltipHtml,
  renderParsedHtml,
  renderReadErrorHtml,
  renderUnsupportedRequestHtml,
  safeColor,
  WIDGET_CSS,
} from "../src/core/render.ts";

const dataDir = path.join(import.meta.dirname, "..", "samples", "data");
const readSample = (name: string) => readFileSync(path.join(dataDir, name), "utf8");
const parseSample = (name: string, fileName = name): ParsedContent => {
  const text = readSample(name);
  return parseContent(text, { fileName, byteSize: Buffer.byteLength(text, "utf8") });
};
const asModel = (parsed: ParsedContent): PowerFlowResult => {
  if (!isPowerFlowResult(parsed)) throw new Error("expected power flow model");
  return parsed;
};
const parseModel = (value: unknown): PowerFlowResult =>
  asModel(parseContent(JSON.stringify(value), { fileName: "inline.json", byteSize: 1 }));

test("default 样例渲染完整单线图页面", () => {
  const html = renderParsedHtml(parseSample("default.json", "power_flow_result_demo_5bus.json"));
  assert.ok(html.includes('data-kind="power-flow-result"'));
  assert.ok(html.includes('<svg class="pf-graph"'));
  assert.equal((html.match(/data-pf-node="/g) ?? []).length, 5);
  assert.equal((html.match(/class="pf-edge /g) ?? []).length, 4);
  assert.equal((html.match(/class="pf-arrow"/g) ?? []).length, 4);
  assert.equal((html.match(/class="pf-node-halo"/g) ?? []).length, 0);
  assert.ok(html.includes("示例：5 节点测试电网"));
  assert.ok(html.includes("平衡节点 1"));
  assert.ok(html.includes("1.040 pu"));
  assert.ok(html.includes('#22c55e') || html.includes('#3b82f6'));
  assert.ok(html.includes("节点电压（pu）"));
  assert.ok(html.includes("支路载荷率"));
  assert.ok(html.includes("节点类型符号"));
  assert.ok(html.includes("越限提示"));
  assert.ok(html.includes("无越限"));
  assert.ok(html.includes("50 MW"));
  assert.ok(html.includes("1.55 MW"));
  assert.ok(html.includes("总网损"));
  assert.ok(html.includes("不做潮流计算"));
  assert.ok(html.includes('data-section="disclaimer"'));
  assert.ok(html.includes('data-section="assumptions"'));
  assert.ok(!html.includes('data-section="violations"'));
  assert.ok(!html.includes('data-section="anomalies"'));
  assert.ok(html.includes('id="pf-tooltip"'));
  assert.ok(html.includes('id="pf-detail"'));
  assert.ok(html.includes("schema: power-flow-result/v1"));
});

test("violations 样例渲染越限高亮、越限清单与数据检查提示", () => {
  const html = renderParsedHtml(parseSample("violations.json", "power_flow_result_violations.json"));
  assert.equal((html.match(/class="pf-node-halo"/g) ?? []).length, 3);
  assert.equal((html.match(/pf-node-vm is-danger/g) ?? []).length, 3);
  assert.ok(html.includes("低电压"));
  assert.ok(html.includes("重载节点 2"));
  assert.ok(html.includes("低压节点 3"));
  assert.ok(html.includes("高电压 PV 节点 4"));
  assert.ok(html.includes("孤立节点 5"));
  assert.ok(html.includes("V 未知"));
  assert.ok(html.includes("#9ca3af"));
  assert.ok(html.includes("越限清单（4）"));
  assert.ok(html.includes("载荷率 111.6%"));
  assert.ok(html.includes('data-section="anomalies"'));
  assert.ok(html.includes("non-finite"));
  assert.ok(html.includes("isolated-bus"));
  assert.ok(html.includes("auto-layout"));
  assert.ok(html.includes("4 项越限"));
  assert.ok(html.includes("#dc2626"));
  assert.ok(html.includes("#d97706"));
  assert.ok(html.includes("#16a34a"));
  assert.ok(WIDGET_CSS.includes("stroke-dasharray: 4 3"));
});

test("非 schema / 畸形 / 空 / 缺字段样例降级页不白屏且全文转义", () => {
  const malformed = renderParsedHtml(parseSample("malformed.json"));
  assert.ok(malformed.includes('data-kind="invalid-json"'));
  assert.ok(malformed.includes("JSON 解析失败"));
  assert.ok(!malformed.includes("<script"));
  assert.ok(malformed.includes("&lt;script&gt;alert(&#39;pf-xss&#39;)&lt;/script&gt;"));

  const other = renderParsedHtml(parseSample("other-json.json"));
  assert.ok(other.includes('data-kind="non-schema"'));
  assert.ok(other.includes("该文件不是潮流结果 JSON"));
  assert.ok(!other.includes("<img"));
  assert.ok(other.includes("&lt;img src=x onerror=alert(&#39;pf-xss&#39;)&gt;"));
  assert.ok(other.includes("&lt;script&gt;") === false);

  const empty = renderParsedHtml(parseSample("empty.json"));
  assert.ok(empty.includes('data-kind="empty"'));
  assert.ok(empty.includes("文件为空"));

  const missing = renderParsedHtml(parseSample("missing-fields.json"));
  assert.ok(missing.includes('data-kind="incomplete"'));
  assert.ok(missing.includes("潮流结果 JSON 结构不完整"));
  assert.ok(missing.includes("buses"));
});

test("XSS 载荷在标题、节点名、id、区域、声明、假设中均被转义", () => {
  const payload = `<script>alert("x")</script>`;
  const attrPayload = `x" onmouseover="alert(1)`;
  const model = parseModel({
    schema: "power-flow-result/v1",
    title: `${payload} 标题`,
    base_mva: 100,
    note: `<img src=x onerror=alert(3)>`,
    assumptions: [`<script>evil()</script>`, `正常备注`],
    buses: [
      { id: attrPayload, name: `<img src=x onerror=alert(2)>`, type: "slack", vm_pu: 1.0, x: 0, y: 0, area: `<b>区域</b>` },
      { id: "b2", name: `B2 '单引号' & "双引号"`, type: "pq", vm_pu: 0.99, x: 100, y: 0 },
    ],
    branches: [{ from: attrPayload, to: "b2", loading_pct: 50 }],
  });
  const html = renderParsedHtml(model);
  assert.ok(!html.includes("<script"));
  assert.ok(!html.includes("<img"));
  assert.ok(!html.includes("<b>"));
  assert.ok(!html.includes('onmouseover="alert(1)"'));
  assert.ok(html.includes("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;"));
  assert.ok(html.includes("&lt;img src=x onerror=alert(2)&gt;"));
  assert.ok(html.includes("&quot; onmouseover=&quot;alert(1)"));
  assert.ok(html.includes("&lt;img src=x onerror=alert(3)&gt;"));
  // 节点命中属性与 tooltip 文本同样不含原始标签
  const busHtml = renderBusDetailHtml(model, model.buses[0]);
  assert.ok(!busHtml.includes("<img"));
  assert.ok(!busHtml.includes("<b>"));
  const branchHtml = renderBranchDetailHtml(model, model.branches[0]);
  assert.ok(branchHtml.includes("&lt;img src=x onerror=alert(2)&gt;") || branchHtml.includes("&lt;script&gt;"));
  assert.ok(!branchHtml.includes("<script"));
});

test("describeBus / describeBranch 与 tooltip/detail 输出关键字段", () => {
  const model = asModel(parseSample("default.json"));
  const bus1 = model.busByKey.get("1")!;
  const bus2 = model.busByKey.get("2")!;
  const info1 = describeBus(model, bus1);
  const labels1 = info1.rows.map((r) => r.label);
  assert.ok(labels1.includes("节点类型"));
  assert.ok(labels1.includes("电压幅值"));
  assert.ok(labels1.includes("电压相角"));
  assert.ok(labels1.includes("有功负荷"));
  assert.ok(labels1.includes("有功发电"));
  assert.ok(labels1.includes("无功发电"));
  assert.ok(labels1.includes("连接支路"));
  const voltageRow = info1.rows.find((r) => r.label === "电压幅值")!;
  assert.equal(voltageRow.value, "1.0400 pu");
  assert.equal(info1.rows.find((r) => r.label === "节点类型")!.value, "平衡节点（slack）");
  const info2 = describeBus(model, bus2);
  assert.equal(info2.rows.find((r) => r.label === "节点类型")!.value, "PV 发电机节点");
  assert.ok(renderNodeTooltipHtml(model, bus1).includes("节点 平衡节点 1（#1）"));
  assert.ok(renderBusDetailHtml(model, bus2).includes("光伏节点 2"));

  const branch0 = model.branchByIndex.get(0)!;
  const bInfo = describeBranch(model, branch0);
  const bLabels = bInfo.rows.map((r) => r.label);
  for (const label of ["方向", "载荷率", "载荷状态", "额定容量", "首端潮流", "末端潮流", "有功损耗", "阻抗参数"]) {
    assert.ok(bLabels.includes(label), `缺少支路字段 ${label}`);
  }
  assert.equal(bInfo.rows.find((r) => r.label === "载荷率")!.value, "37.6%");
  assert.equal(bInfo.rows.find((r) => r.label === "额定容量")!.value, "60 MVA");
  assert.ok(bInfo.rows.find((r) => r.label === "首端潮流")!.value.includes("21.55 MW"));
  assert.ok(renderBranchTooltipHtml(model, branch0).includes("支路 #1"));
  assert.ok(renderBranchDetailHtml(model, branch0).includes("阻抗参数"));

  const violations = asModel(parseSample("violations.json"));
  const lowBus = violations.busByKey.get("2")!;
  const lowInfo = describeBus(violations, lowBus);
  const voltage = lowInfo.rows.find((r) => r.label === "电压幅值")!;
  assert.equal(voltage.tone, "danger");
  assert.ok(lowInfo.rows.find((r) => r.label === "状态")!.value.includes("电压偏低（越限）"));
  const overload = describeBranch(violations, violations.branchByIndex.get(0)!);
  assert.equal(overload.rows.find((r) => r.label === "载荷率")!.tone, "danger");
  const unknown = describeBus(violations, violations.busByKey.get("5")!);
  assert.ok(unknown.rows.some((r) => r.label === "电压幅值" && r.value === "未提供"));
  assert.ok(unknown.rows.some((r) => r.label === "无效字段"));
  assert.ok(unknown.rows.some((r) => r.label === "孤立节点"));
});

test("safeColor 白名单校验主题色", () => {
  assert.equal(safeColor("#fff", "#000"), "#fff");
  assert.equal(safeColor("#0b6bcb", "#000"), "#0b6bcb");
  assert.equal(safeColor("white", "#000"), "white");
  assert.equal(safeColor("rgb(10, 20, 30)", "#000"), "rgb(10, 20, 30)");
  assert.equal(safeColor("hsl(120, 50%, 40%)", "#000"), "hsl(120, 50%, 40%)");
  assert.equal(safeColor("url(javascript:alert(1))", "#000"), "#000");
  assert.equal(safeColor("red;background:url(x)", "#000"), "#000");
  assert.equal(safeColor('"><script>', "#000"), "#000");
  assert.equal(safeColor("#" + "a".repeat(80), "#000"), "#000");
  assert.equal(safeColor(undefined, "#000"), "#000");
  assert.equal(safeColor(123, "#000"), "#000");
});

test("读取错误、加载与不支持的请求页", () => {
  const loading = renderLoadingHtml("<script>x</script>.json");
  assert.ok(loading.includes("正在读取"));
  assert.ok(loading.includes("&lt;script&gt;x&lt;/script&gt;.json"));
  assert.ok(!loading.includes("<script"));
  const error = renderReadErrorHtml({ fileName: "a.json", reason: "permission-denied", message: "nope", canRetry: true });
  assert.ok(error.includes('data-kind="read-error"'));
  assert.ok(error.includes("重试读取"));
  assert.ok(error.includes("permission-denied"));
  const noRetry = renderReadErrorHtml({ fileName: "a.json", reason: "invalid-reference", canRetry: false });
  assert.ok(!noRetry.includes("重试读取"));
  const unsupported = renderUnsupportedRequestHtml("不是预览请求");
  assert.ok(unsupported.includes('data-kind="unsupported"'));
  assert.ok(unsupported.includes("不是预览请求"));
});

test("WIDGET_CSS 包含关键样式类且页面不引用外部资源", () => {
  for (const cls of [".pf-root", ".pf-graph-wrap", ".pf-node", ".pf-edge", ".pf-tooltip", ".pf-legend", ".pf-card", ".pf-empty-card", ".pf-detail"]) {
    assert.ok(WIDGET_CSS.includes(cls), `CSS 缺少 ${cls}`);
  }
  const html = renderParsedHtml(parseSample("default.json"));
  assert.ok(!/<script/i.test(html));
  assert.ok(!/\sfetch\(/.test(html));
  assert.ok(!/https?:\/\/(?!www\.w3\.org\/2000\/svg)/.test(html));
  const allowedUrl = html.match(/url\([^)]*\)/g) ?? [];
  assert.deepEqual([...new Set(allowedUrl)], ["url(#pf-volt-grad)"]);
});

test("escapeHtml 与渲染组合：文件名进入降级页时被转义", () => {
  const parsed = parseContent("", { fileName: `<img src=x onerror=alert(1)>.json` });
  const html = renderParsedHtml(parsed);
  assert.ok(!html.includes("<img"));
  assert.ok(html.includes(escapeHtml(`<img src=x onerror=alert(1)>.json`)));
});
