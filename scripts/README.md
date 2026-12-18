# scripts

- `rename-iife.mjs`：构建流程的一步，把 tsdown 输出的 `dist/widget.iife.js` 改名为 `dist/widget.js`（由 `npm run build` 调用）。
- `sync-samples.mjs`：根据 `samples/data/*.json` 生成 7 份样例 RenderRequest（`samples/<id>.json`）、`preview/fixtures.json` 的文件内容夹具，并回写 `manifest.json` 的 `samples` 列表。改动样例数据或新增样例后运行 `npm run samples:sync`。
- `render-snapshots.mjs`：用纯渲染器（`src/core/model.ts` + `src/core/render.ts`）把 7 个样例渲染成离线 HTML 快照，写入 `output/render-snapshots/`，并生成 `summary.json` 统计节点/支路/越限/布局模式等。不启动浏览器。

> 所有 `samples/data/*.json` 均为**构造的示例数据**（非真实电网潮流计算结果），用于演示渲染与降级；界面与文档中已标注。
