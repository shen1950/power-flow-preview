import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const sampleDefs = [
  {
    id: "default",
    title: "5 节点测试电网（带坐标，构造示例）",
    fileName: "power_flow_result_demo_5bus.json",
    data: "samples/data/default.json",
  },
  {
    id: "no-coords",
    title: "5 节点测试电网（无坐标，自动分层布局）",
    fileName: "power_flow_result_no_coords.json",
    data: "samples/data/no-coords.json",
  },
  {
    id: "violations",
    title: "越限与孤立节点演示（构造示例）",
    fileName: "power_flow_result_violations.json",
    data: "samples/data/violations.json",
  },
  {
    id: "missing-fields",
    title: "缺字段降级（有 schema 无 buses）",
    fileName: "incomplete_power_flow_result.json",
    data: "samples/data/missing-fields.json",
  },
  {
    id: "malformed",
    title: "畸形/截断 JSON 降级（含 script 载荷）",
    fileName: "malformed_power_flow_result.json",
    data: "samples/data/malformed.json",
  },
  {
    id: "other-json",
    title: "非本 schema 普通 JSON 降级（含 img 载荷）",
    fileName: "ordinary_config.json",
    data: "samples/data/other-json.json",
  },
  {
    id: "empty",
    title: "空文件降级",
    fileName: "empty.json",
    data: "samples/data/empty.json",
  },
];

const theme = {
  mode: "light",
  tokens: {
    background: "#ffffff",
    foreground: "#17212b",
    muted: "#f3f5f8",
    mutedForeground: "#5b6673",
    border: "#dbe1e8",
    primary: "#0b6bcb",
    danger: "#c0392b",
  },
};

const capabilities = [
  { name: "files.metadata", limits: { callsPerMinute: 30 } },
  { name: "files.read", limits: { bytesPerRequest: 65536, callsPerMinute: 120 } },
];

const fixtures = { schemaVersion: 1, files: { read: {} } };
const manifestSamples = [];

for (const def of sampleDefs) {
  const dataPath = path.join(root, def.data);
  const content = await readFile(dataPath, "utf8");
  const size = (await stat(dataPath)).size;
  const fileId = `sample-${def.id}`;
  const request = {
    schemaVersion: 1,
    requestId: fileId,
    instanceId: fileId,
    revision: 1,
    contribution: "file-preview",
    state: "complete",
    content: {
      contribution: "file-preview",
      file: {
        id: fileId,
        kind: "file",
        name: def.fileName,
        extension: "json",
        mimeType: "application/json",
        size,
      },
      preview: { format: "text" },
    },
    context: {
      locale: "zh-CN",
      theme,
      viewport: { width: 760, height: 660 },
      capabilities,
      correlationId: fileId,
    },
  };
  await writeFile(path.join(root, "samples", `${def.id}.json`), JSON.stringify(request, null, 2) + "\n", "utf8");
  fixtures.files.read[fileId] = { content, encoding: "utf8" };
  manifestSamples.push({ id: def.id, title: def.title, request: `samples/${def.id}.json` });
}

await mkdir(path.join(root, "preview"), { recursive: true });
await writeFile(path.join(root, "preview", "fixtures.json"), JSON.stringify(fixtures, null, 2) + "\n", "utf8");

const manifestPath = path.join(root, "manifest.json");
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
manifest.samples = manifestSamples;
await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
console.log(JSON.stringify({ ok: true, samples: manifestSamples.length, fixtures: Object.keys(fixtures.files.read) }, null, 2));
