# STATUS — power-flow-preview

## 目标

开发并发布玻尔（Bohrium / 科学空间）`file-preview` Widget「潮流结果单线图预览」（`power-flow-preview` 0.1.0）：打开符合 `schema: power-flow-result/v1` 的潮流计算结果 JSON 时，渲染中文 SVG 单线图（节点按电压 pu 着色与越限醒目标示、节点类型符号、支路载荷率颜色/线宽/方向箭头、悬停/点击节点与支路明细、顶部摘要、图例、越限清单、数据检查提示、免责声明）；支持有/无坐标布局；对非本 schema、缺字段、畸形、空 JSON 友好降级；全字段转义、不联网、不做潮流计算。

## 当前状态（2026-12-18）

**v1 已提交公开审核（`pending_review`，`reviewDecision:null`），Widget 本身仍 `visibility=private`；审核通过后需再设 public。**

- 本地工程完成：`src/core/*` 纯逻辑与 `src/widget.ts` 胶水分离；7 个构造样例（default / no-coords / violations / 4 个降级样例）；`preview/fixtures.json` 与 `manifest.json` 的 `samples` 由 `npm run samples:sync` 生成。
- 本地验证全部通过：
  - `npm test`：61/61 通过（`output/tests.log`）
  - `tsc --noEmit` + `tsdown`：通过，`dist/widget.js` 135,406 B（< 1 MiB）
  - `bohr-widget check . --json`：`ok=true`，6 项全过（`output/check.json`）
  - `bohr-widget doctor . --json`：`ok=true, ready=true, hostCompatibility=unknown`（`output/doctor.json`）
  - `bohr-widget pack`：`ok=true`，ZIP 146,414 B，9 个资源，sha256 `ddba0c9621eeb059a410a5cc397fb0570ef584ebfadb4133da565a7611e41bf6`（`output/pack.json`）
  - 离线渲染快照：7 个 HTML + `summary.json`（`output/render-snapshots/`）
- 平台发布（`bohr` CLI 3.2.0，个人账号 AccessKey 已登录）：
  - 查重：`bohr widgets list --query power-flow`（mine 与 public）0 条；补充查询 `power` / `潮流` / `flow` 均 0 条（`output/widgets-list-before.json`、`output/widgets-list-public.json`）。
  - `+publish --visibility private --dry-run`：4 步计划，digest 一致（`output/publish-dryrun.json`）。
  - private 真实发布：**成功**。`widgetId = Zntt3fjnIH1AOh1I`，`mode = created`，`versionId = 3f9ae73dfbd1f9fd5227d12c42a5ca53`（v1，`status = active`，`visibility = private`），4 步完成（upload/commit/release-checks/publish）；`releaseChecks.publishable = true`，`package/manifest/bundle/package_limits/entry` passed，`security` 为 SDK 自带 `network-api` warning（`output/publish-private.json`、`output/release-checks.json`）。
  - 送审：`bohr widgets versions submit-review 3f9ae73dfbd1f9fd5227d12c42a5ca53` **成功**，返回 `data.version.status = pending_review`、`visibility = public`、`reviewDecision = null`（`output/submit-review.json`）。送审后复核：versions list 显示 v1 `pending_review` / `public`；`widgets get` 的 widget 级 `visibility` 仍为 `private`、`package.status = preview`（`output/versions-list-after-review.json`、`output/widget-get-after-review.json`）。
- 回执与离线渲染快照在 `output/`（索引见 `output/VERIFICATION.md`）。

## 发布标识

| 项 | 值 |
|---|---|
| widgetId | `Zntt3fjnIH1AOh1I` |
| versionId（v1） | `3f9ae73dfbd1f9fd5227d12c42a5ca53` |
| visibility（当前） | 版本 `pending_review` / `public`；Widget 级仍 `private` |
| bundle digest / ZIP sha256 | `sha256:ddba0c9621eeb059a410a5cc397fb0570ef584ebfadb4133da565a7611e41bf6` |
| rollback | `bohr widgets versions unpublish 3f9ae73dfbd1f9fd5227d12c42a5ca53`（未执行，仅备查） |

## 下一步（待用户）

1. 在玻尔客户端/网页实际打开 7 个 sample 目检渲染与交互（本机严禁启动浏览器/`bohr-widget dev`，未做真实 UI 目检）：重点看悬停浮层定位、点击固定明细、窄面板折行/横向滚动、dark 主题下节点标签描边与色带辨识度。
2. 等待平台公开审核结果：`pending_review` 期间未调用 `set-visibility public`（需要审核通过的版本才允许）。通过后如需公开执行 `bohr widgets set-visibility Zntt3fjnIH1AOh1I public`；若被驳回按 `reviewComment` 修改后重新打包、发布私有新版本（带 `--widget Zntt3fjnIH1AOh1I`）并重新送审。
3. 如需绑定 Agent：`bohr agents dev widget-bindings available --agent <agent-id>` 后按手册 set。
4. 若后续要更新版本：改代码 → `npm test` → `npm run build` → `npm run snapshots` → `bohr-widget pack . --out output/power-flow-preview-0.1.0.zip` → `bohr widgets +publish --file ... --widget Zntt3fjnIH1AOh1I --visibility private`。

## 已知坑

- `file-preview` 只能按扩展名匹配；`extensions:["json"]` 会接管工作区全部 `.json` 预览，非潮流结果 JSON 依赖本 Widget 的降级卡片。
- `context.files.read` 统一用 base64 分块 + 字节拼接 + TextDecoder；首块 `resource-limit` 自动减半；旧 Host 无游标字段时按单次完整响应兼容；可重试失败自动重试 1 次。
- 无浏览器环境下悬停/点击只验证了纯逻辑（`hitTestGraph`、`describeBus`/`describeBranch`、渲染函数与转义），浮层定位/滚动行为需真实客户端确认。
- `security` 扫描 warning `network-api` 来自 SDK 运行时，不阻断发布，本 Widget 不调用 `context.network`。
- `wsweep` 会把根目录必需的 `manifest.json`、`widget-toolchain.json`、`tsdown.config.ts`、`.widget-build-receipt.json` 当散落文件；已在 `.wsproject` 登记 `keep_in_root`，不要移除。
- 送审后版本状态由 `active/private` 变为 `pending_review/public`，widget 级 visibility 仍是 `private`；public 切换必须等审核通过。
- 样例均为构造示例数据（`samples/data/` 的 title/note 已标注），不要当成真实潮流计算结果引用。
- 改样例后必须 `npm run samples:sync`，否则 `check` 的 fixtures 检查失败。
