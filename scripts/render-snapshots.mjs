import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { isPowerFlowResult, parseContent } from "../src/core/model.ts";
import { renderParsedHtml, WIDGET_CSS } from "../src/core/render.ts";

const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "output", "render-snapshots");
const samples = [
  { id: "default", data: "samples/data/default.json", fileName: "power_flow_result_demo_5bus.json" },
  { id: "no-coords", data: "samples/data/no-coords.json", fileName: "power_flow_result_no_coords.json" },
  { id: "violations", data: "samples/data/violations.json", fileName: "power_flow_result_violations.json" },
  { id: "missing-fields", data: "samples/data/missing-fields.json", fileName: "incomplete_power_flow_result.json" },
  { id: "malformed", data: "samples/data/malformed.json", fileName: "malformed_power_flow_result.json" },
  { id: "other-json", data: "samples/data/other-json.json", fileName: "ordinary_config.json" },
  { id: "empty", data: "samples/data/empty.json", fileName: "empty.json" },
];
const varStyle =
  "--pf-bg:#ffffff;--pf-fg:#17212b;--pf-muted:#f3f5f8;--pf-muted-fg:#5b6673;--pf-border:#dbe1e8;--pf-primary:#0b6bcb;--pf-danger:#c0392b;";

await mkdir(outDir, { recursive: true });
const summary = [];
for (const sample of samples) {
  const text = await readFile(path.join(root, sample.data), "utf8");
  const parsed = parseContent(text, { fileName: sample.fileName, byteSize: Buffer.byteLength(text, "utf8") });
  const body = renderParsedHtml(parsed);
  const doc =
    `<!doctype html>\n<html lang="zh-CN"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<title>${sample.fileName} · 潮流结果单线图预览</title><style>${WIDGET_CSS}</style></head>` +
    `<body><div class="pf-root" style="${varStyle}">${body}</div></body></html>\n`;
  await writeFile(path.join(outDir, `${sample.id}.html`), doc, "utf8");
  const entry = {
    id: sample.id,
    kind: parsed.kind,
    htmlBytes: Buffer.byteLength(doc, "utf8"),
    svgCount: (body.match(/<svg /g) ?? []).length,
    nodeGroups: (body.match(/data-pf-node="/g) ?? []).length,
    edgeLines: (body.match(/class="pf-edge /g) ?? []).length,
    detailsBlocks: (body.match(/<details /g) ?? []).length,
  };
  if (isPowerFlowResult(parsed)) {
    entry.layoutMode = parsed.layout.mode;
    entry.layoutReason = parsed.layout.reason;
    entry.canvas = { width: parsed.geometry.width, height: parsed.geometry.height };
    entry.busCount = parsed.derived.busCount;
    entry.branchCount = parsed.derived.branchCount;
    entry.lowVoltage = parsed.derived.lowVoltageKeys;
    entry.highVoltage = parsed.derived.highVoltageKeys;
    entry.overloadBranches = parsed.derived.overloadBranchIndices;
    entry.warnBranches = parsed.derived.warnBranchIndices;
    entry.isolatedBuses = parsed.derived.isolatedBusKeys;
    entry.vMinPu = parsed.derived.vMinPu;
    entry.vMaxPu = parsed.derived.vMaxPu;
    entry.anomalies = parsed.anomalies.map((a) => `${a.level}:${a.code}`);
    entry.loadMw = parsed.derived.loadMw;
    entry.lossMw = parsed.derived.lossMw;
    entry.violationCount = parsed.derived.violationBusKeys.length + parsed.derived.overloadBranchIndices.length;
  }
  summary.push(entry);
}
await writeFile(path.join(outDir, "summary.json"), JSON.stringify(summary, null, 2) + "\n", "utf8");
console.log(JSON.stringify(summary, null, 2));
