# power-flow-preview — 潮流结果单线图预览

玻尔（Bohrium / 科学空间）的 `file-preview` 类型 Widget：点开符合本工程契约的潮流计算结果 JSON（`schema = "power-flow-result/v1"`）时，把节点、支路、电压幅值与载荷率渲染成中文 SVG 单线图，支持悬停/点击查看节点与支路明细；对非本 schema、缺字段、畸形或空 JSON 友好降级。

- Widget 名称：`power-flow-preview`，显示名「潮流结果单线图预览」，版本 `0.1.0`
- 已发布 widgetId：`Zntt3fjnIH1AOh1I`（v1 `3f9ae73dfbd1f9fd5227d12c42a5ca53`，先 private 发布，后送审 `pending_review`，见 [STATUS.md](./STATUS.md)）
- SDK：`@dp-bohrium/widget-sdk@0.11.1`，工具链锁 `widget-toolchain.json`（profile `widget-sdk-0.11.1`）
- **本小组件只做结果可视化，不做潮流计算**；`samples/data/` 下全部为构造的示例数据（已在样例标题与 `note` 中标注），不代表任何真实电网的计算结果。

## 输入数据契约（`power-flow-result/v1`）

### 顶层字段

| 字段 | 别名（均可选） | 说明 |
|---|---|---|
| `schema` | `$schema` | 必填（或可按结构推断）。接受 `power-flow-result/v1`、`powerflow-result/v1`（大小写不敏感，可带前缀路径如 `https://…/power-flow-result/v1`）。若缺失但顶层同时有 `buses`(或 `nodes`) 数组与 `branches`(或 `lines`/`edges`) 数组，会按结构识别并给出「缺少 schema」提示；否则走非本 schema 降级页 |
| `title` | `name`、`case_title` | 标题，默认取文件名 |
| `case` | `case_name`、`caseName`、`network` | 算例名（可选） |
| `base_mva` | `baseMVA`、`base_mw`、`sn_mva` | 基准容量 MVA，默认 `100`（缺失/非法会在数据检查提示中说明） |
| `source`、`tool_version`、`command`、`generated_at` | `solver`/`tool`/`generator`、`version`/`solver_version`、`cmd`、`timestamp`/`date` | 顶部元信息（可选） |
| `disclaimer` / `note` | — | 输入文件自带的声明，显示在固定声明下方（可选） |
| `assumptions` | — | 字符串数组（或单个字符串），显示为「模型假设 / 备注」卡片 |
| `limits` | — | 可选阈值：`v_min_pu`（默认 0.90）、`v_max_pu`（默认 1.10）、`loading_warn_pct`（默认 80）、`loading_overload_pct`（默认 100）；非法时回退默认并提示 |
| `buses` | `bus`、`nodes` | 必填，非空数组（节点列表）。缺失/非数组/为空 → 不完整降级页 |
| `branches` | `branch`、`lines`、`edges` | 可选，数组；缺失按 0 条支路处理 |
| `summary` | `totals` | 可选，汇总值；同时给出逐项推导值，二者不一致（超出容差）会给出 `summary-mismatch` 提示 |

### `buses[]` 节点字段

| 字段 | 别名 | 说明 |
|---|---|---|
| `id` | `bus`、`bus_id`、`number`、`index`、`num` | 必填，数字或字符串；重复 id 只保留首次出现 |
| `name` | `label`、`title` | 默认 `节点 <id>` |
| `type` | `bus_type`、`bustype`、`kind` | 字符串：`slack`/`ref`/`swing`/`reference`（平衡）、`pv`/`gen`/`generator`（PV 发电机）、`pq`/`load`（PQ 负荷）、`isolated`/`out`（孤立）、`unknown`；数字：`3`=slack、`2`=pv、`1`=pq、`4`=isolated、`0`=unknown；也接受中文「平衡节点 / 平衡 / PV / PQ / 孤立」。缺失或无法识别 → 按未知类型显示并提示 |
| `pd_mw` / `qd_mvar` | `p_load_mw`/`load_mw`/`pd`、`q_load_mvar`/`load_mvar`/`qd` | 有功/无功负荷 |
| `p_gen_mw` / `q_gen_mvar` | `pg_mw`/`gen_mw`/`pgen_mw`、`qg_mvar`/`gen_mvar`/`qgen_mvar` | 有功/无功发电（可选，用于明细与总发电推导） |
| `vm_pu` | `vm`、`v_pu`、`voltage_pu`、`v_mag_pu`、`voltage` | 电压幅值（pu）；缺失 → 灰色「V 未知」；非有限数字（如字符串 `"NaN"`）→ 按缺失处理并告警 |
| `va_deg` | `va`、`angle_deg`、`voltage_angle_deg`、`v_angle_deg`、`va_degree` | 电压相角（度） |
| `x`、`y` | `pos_x`/`coord_x`、`pos_y`/`coord_y`；或 `pos`/`position`/`coord`/`coordinates` 对象 `{x,y}` / 数组 `[x,y]` | 可选坐标。**所有**节点都有有限 x/y 且不全重合时按坐标布局；否则整图改用自动分层布局并在提示中说明 |
| `area` | `zone`、`region` | 区域（可选） |
| `limit_violation` | `violation`、`over_limit`、`voltage_violation` | `true` 时计为输入标记越限 |

### `branches[]` 支路字段

| 字段 | 别名 | 说明 |
|---|---|---|
| `from` / `to` | `from_bus`/`fbus`/`from_id`/`source`/`start`/`i`、`to_bus`/`tbus`/`to_id`/`target`/`end`/`j` | 必填端点；缺失、引用不存在节点或自环 → 跳过该支路并告警 |
| `r` / `x` / `b` | `r_pu`/`resistance_pu`/`resistance`、`x_pu`/`reactance_pu`/`reactance`、`b_pu`/`shunt_b_pu`/`susceptance_pu` | 阻抗参数（pu，可选，仅展示） |
| `rating_mva` | `rate_a_mva`、`rate_a`、`rating`、`s_max_mva`、`thermal_limit_mva`、`limit_mva` | 额定容量（MVA）；`<= 0` 视为无效 |
| `loading_pct` | `loading_percent_pct`、`loading_percent`、`loading`、`utilization_pct` | 载荷率（%）。缺失或非法时：若同时有额定容量与至少一个首/末端潮流，则按 `max(|S_from|,|S_to|) / rating_mva × 100` 推算并在明细中标注「由潮流/额定容量推算」；否则显示未知（灰色虚线） |
| `p_from_mw` / `q_from_mvar` / `p_to_mw` / `q_to_mvar` | `pf_mw`/`p_from`/`p_ij_mw`、`qf_mvar`/`q_from`/`q_ij_mvar`、`pt_mw`/`p_to`/`p_ji_mw`、`qt_mvar`/`q_to`/`q_ji_mvar` | 首末端潮流；约定 from→to 为正方向，末端负值表示受入 |
| `loss_mw` / `loss_mvar` | `p_loss_mw`/`losses_mw`/`ploss_mw`、`q_loss_mvar`/`losses_mvar` | 损耗；缺 `loss_mw` 时若首末端有功（无功）齐全则按 `p_from + p_to` 求和 |

### `summary` 汇总字段

| 字段 | 别名 | 说明 |
|---|---|---|
| `total_load_mw` / `total_load_mvar` | `total_pd_mw`/`load_mw`、`total_qd_mvar`/`load_mvar` | 总负荷；缺失时由节点 `pd_mw`/`qd_mvar` 求和推导 |
| `total_gen_mw` / `total_gen_mvar` | `generation_mw`/`gen_mw`、`generation_mvar`/`gen_mvar` | 总发电；缺失时由节点 `p_gen_mw`/`q_gen_mvar` 求和推导 |
| `loss_mw` / `loss_mvar` | `total_loss_mw`/`losses_mw`、`total_loss_mvar`/`losses_mvar` | 总网损；缺失时由支路损耗求和推导 |
| `v_min_pu` / `v_max_pu` | `min_vm_pu`/`min_v_pu`/`min_voltage_pu`、`max_vm_pu`/`max_v_pu`/`max_voltage_pu` | 电压极值（界面卡片始终显示逐节点实测极值；summary 仅作一致性对照） |
| `violation_count` | `violations`、`over_limit_count` | 越限总数，语义＝电压/标记越限节点数 + 过载支路数；与逐项判定不一致时提示 |

数值字段同时接受有限数字与可解析的数字字符串；`null`/缺失按缺失处理；其他非有限值（如 `"NaN"`、`"Infinity"`、非数字字符串）按缺失处理并写入「数据检查提示」。

### 越限判定

- 默认电压阈值 `0.90–1.10 pu`（`limits.v_min_pu`/`v_max_pu` 可覆盖）：`V < v_min_pu` 低电压越限、`V > v_max_pu` 高电压越限（边界值不越限）。
- 默认载荷率阈值 `80% / 100%`：`> loading_warn_pct` 偏高（琥珀色）、`> loading_overload_pct` 过载（红色）（`=100%` 仍为偏高，`>100%` 为过载）。
- 越限汇总数量 = 电压/输入标记越限节点数 + 过载支路数；此外会渲染独立「越限清单」。

## 界面功能

1. **顶部摘要卡片**：电压范围（最低/最高节点）、越限提示（低/高/标记节点数、过载/偏高支路数）、节点/支路数、总负荷、总发电（有数据时）、总网损（有数据时），并标注来源是 `summary` 还是逐项推导。
2. **SVG 单线图**：
   - 节点圆形按电压 `vm_pu` 连续着色（色带 0.85→1.15 pu：深蓝→蓝→青→绿≈1.0→黄→橙→红，超出按端点截断）；电压未知显示灰色 `#9ca3af`。
   - 越限节点带红色虚线外圈，电压文字变红加粗；节点内符号区分类型：平衡节点＝方形、PV＝上三角、PQ＝下箭头、孤立＝空心菱形、未知＝圆点；节点下方显示截断后的名称与电压值。
   - 支路按载荷率着色（正常绿 / 偏高琥珀 / 过载红 / 未知灰虚线）且线宽随载荷率增大（1.6–5.2 px）；在靠近 `to` 端画三角箭头表示 `from → to` 方向；另有一条透明加宽命中线便于悬停/点击。
   - 有 x/y 坐标则按坐标映射到画布；否则使用稳定可重现的自动分层布局（以平衡节点为根做 BFS，按层从左到右、同层按输入顺序，孤立节点/独立分量单独堆叠），不依赖任何外部库。
3. **悬停 / 点击明细**：
   - 悬停节点/支路显示浮层：节点含类型、电压幅值、状态、相角、有功/无功负荷与发电、区域、连接支路数、原始坐标、越限/孤立标记、无效字段、越限阈值；支路含方向、载荷率与状态、额定容量、首末端潮流与视在功率、有功/无功损耗、阻抗参数、无效字段、载荷阈值。
   - 点击固定到「选中明细」面板并高亮选中元素；点击图外空白处或按 `Esc` 取消选中。
4. **图例**：电压色带渐变条与刻度（含越限阈值红色虚线标记、灰色未知标记）、载荷率颜色/线宽/箭头说明、节点类型符号说明。
5. **越限清单**：逐条列出低/高电压节点、输入标记越限节点与过载支路及原因。
6. **数据检查提示**：孤立节点、非有限数字、重复节点、悬空/自环支路、未知节点类型、无效额定容量/载荷率/阈值、summary 不一致、自动布局原因、截断读取等，按 提示/警告/错误 分级展示（最多展开 40 条，其余计数）。
7. **声明**：固定声明「本小组件只做结果可视化，不做潮流计算…」+ 输入 `disclaimer`（缺失时展示默认声明）。

安全与限制：所有来自 JSON 与文件名的文本经 `escapeHtml` 转义后输出；主题色经 `safeColor` 白名单校验；节点/支路颜色只来自内置调色板；Widget 不调用 `context.network`，不发起任何网络请求，不加载外部字体/图片/脚本。

## 降级行为（不白屏、不误报）

| 输入情形 | `data-kind` | 页面 |
|---|---|---|
| JSON 解析失败 / 截断 | `invalid-json` | 「JSON 解析失败」+ 错误信息 + 转义后的原文节选（截断读取另有说明） |
| 空文件 / 纯空白 | `empty` | 「文件为空」+ 契约说明 |
| 顶层不是对象（数组/字符串/数字/布尔/null） | `non-schema` | 「该文件不是 JSON 对象」+ 实际类型 |
| 缺少 `schema` 且不同时含 buses/nodes 与 branches/lines/edges 数组 | `non-schema` | 「该文件不是潮流结果 JSON」+ 顶层字段 chips + 转义节选 |
| `schema` 不是 `power-flow-result/v1`（含别名） | `non-schema` | 列出检测到的 schema 与期望值 + 转义节选 |
| schema 匹配但 `buses` 缺失/非数组/为空/全无有效 id | `incomplete` | 「潮流结果 JSON 结构不完整」+ 问题清单 + 最小结构要求 + 已检测顶层字段 |
| schema 匹配且 buses 可用，次要字段缺失/非法 | `power-flow-result` | 照常画图，缺失字段按缺省处理并在「数据检查提示」列出 |
| 读取失败 | `read-error` | 中文原因映射 + 错误信息；可重试错误提供「重试读取」按钮 |
| 非 `file-preview` 请求或缺文件引用 | `unsupported` | 说明无法预览 |

## 样例（`samples/data/`，均为构造的示例数据）

| id | 文件名 | 内容与用途 |
|---|---|---|
| `default` | `power_flow_result_demo_5bus.json` | 5 节点树形网络（1 slack、1 PV、3 PQ），带 x/y 坐标；数值手工配平：总负荷 50 MW / 16 Mvar，总发电 51.55 MW / 16.68 Mvar，网损 1.55 MW / 0.68 Mvar（50+1.55=51.55，16+0.68=16.68），v∈[0.988, 1.040]，无越限 |
| `no-coords` | `power_flow_result_no_coords.json` | 与 default 同一组数据但删除坐标 → 自动分层布局 |
| `violations` | `power_flow_result_violations.json` | 4 节点辐射网 + 1 孤立节点：低电压 0.882/0.861、高电压 1.118（同时带输入标记）、支路过载 111.6%、偏高 94.8%；孤立节点 5 的 `vm_pu` 为字符串 `"NaN"` 演示非有限数字降级；数值同样配平（35+1.2=36.2，14+1.0=15.0） |
| `missing-fields` | `incomplete_power_flow_result.json` | schema 正确但没有 `buses` → 不完整降级页 |
| `malformed` | `malformed_power_flow_result.json` | 截断 JSON，内含 `<script>` 载荷 → 解析失败降级 + 转义验证 |
| `other-json` | `ordinary_config.json` | 普通配置 JSON，内含 `<img onerror>` 载荷 → 非本 schema 降级 + 转义验证 |
| `empty` | `empty.json` | 0 字节 → 空文件降级 |

`npm run samples:sync` 会由 `samples/data/*.json` 生成 `samples/<id>.json`（完整 RenderRequest）、`preview/fixtures.json` 文件内容夹具，并回写 `manifest.json` 的 `samples`。

## 工程结构

```
power-flow-preview/
├── manifest.json                  Widget 声明（displayName/版本/extensions/capabilities/samples）
├── package.json / package-lock.json
├── tsconfig.json / tsdown.config.ts / widget-toolchain.json
├── src/
│   ├── widget.ts                  胶水：主题、文件分块读取、重试、事件委托（悬停/点击/键盘）
│   ├── widget-host.ts             入口：runWidgetHost
│   └── core/
│       ├── escape.ts              HTML 转义
│       ├── format.ts              数字解析/格式化
│       ├── file-reader.ts         context.files.read 分块（base64）+ revision 防拼接 + 截断 + 有限重试
│       ├── colors.ts              电压色带/节点着色/文字对比度/载荷率配色与线宽/图例刻度（纯函数）
│       ├── topology.ts            坐标/自动分层布局、节点与边几何、箭头路径、命中测试（纯函数）
│       ├── model.ts               契约解析、同义字段别名、降级分类、越限判定、summary 对照（纯函数）
│       └── render.ts              SVG/HTML 渲染、图例/明细/越限清单/提示/降级页与 CSS（纯函数）
├── samples/                       样例 RenderRequest（data/ 为样例原文）
├── preview/fixtures.json          check 用的样例文件内容夹具（不随上传 ZIP 打包）
├── scripts/                       rename-iife / sync-samples / render-snapshots
├── tests/                         6 个 node --test 测试文件，共 61 项
└── output/                        发布回执、测试日志、离线渲染快照（索引见 output/VERIFICATION.md）
```

## 命令

```bash
npm ci                 # 安装依赖（SDK 0.11.1 + tsdown 0.22.14 + typescript 5.9.3）
npm test               # 61 项单元测试（escape/format、file-reader、colors、topology、model、render）
npm run build          # tsc --noEmit && tsdown（IIFE，minify）&& 改名 dist/widget.js
npx bohr-widget check . --json
npx bohr-widget doctor . --json
npm run snapshots      # 生成 output/render-snapshots/*.html 与 summary.json（不启动浏览器）
npx bohr-widget pack . --out output/power-flow-preview-0.1.0.zip --json
npm run samples:sync   # 改样例数据后重新生成 RenderRequest/fixtures/manifest.samples
```

## 验证结果（2026-12-18）

- `npm test`：61 通过 / 0 失败（日志 `output/tests.log`）。
- `npm run build`：通过，`dist/widget.js` 135,406 B（< 1 MiB 上限）。
- `bohr-widget check . --json`：`ok=true`，6 项全过（`output/check.json`）。
- `bohr-widget doctor . --json`：`ok=true, ready=true, hostCompatibility=unknown`（`output/doctor.json`）。
- `bohr-widget pack`：`ok=true`，ZIP 146,414 B，sha256 `ddba0c9621eeb059a410a5cc397fb0570ef584ebfadb4133da565a7611e41bf6`，9 个资源（`dist/widget.js` + `manifest.json` + 7 个 `samples/*.json`）；唯一 warning 是 `preview/fixtures.json` 不随上传包（预期，`output/pack.json`）。
- 离线渲染快照：7 个样例（`output/render-snapshots/`，`summary.json` 记录布局模式、节点/支路数、越限键、提示等）。

## 读取与重试

沿用 `context.files.read` 分块读取：每块 64 KiB、以 base64 请求并按字节拼接（避免 utf8 分块切断多字节字符）、首块返回的 `revision` 作为后续块 `expectedRevision`、首块遇 `resource-limit` 自动减半块长、文件超过 4 MiB 只嗅探首块并标记截断。`exception` 或 `retryable` 失败自动重试 1 次（间隔 150 ms）；`permission-denied`、`invalid-encoding` 不重试；最终失败显示原因并提供手动「重试读取」按钮。旧 Host 只返回 `{content, encoding}` 时按整份文件兼容。

## 限制与待用户事项

- 本机禁止启动浏览器/Playwright/CDP 与 `bohr-widget dev`，**没有做真实玻尔客户端 UI 目检**；悬停/点击的坐标命中（`hitTestGraph`）、浮层/明细 HTML 与 SVG 输出由 Node 单测和离线快照验证，浮层定位、滚动、窄面板折行与 dark 主题观感需在玻尔客户端实际打开 7 个样例确认。
- `contributes.widget.extensions = ["json"]` 会接管工作区全部 `.json` 预览，非潮流结果 JSON 依赖本 Widget 的降级页。
- 布局与绘制面向中小规模配电网（数十节点）验证；超大网络（数百节点以上）会一次性渲染全部 SVG 元素，未做虚拟化；同两点间的多条并联支路按直线重叠绘制，未做弧线偏移。
- 不进行潮流计算、不校验功率平衡是否成立（只做 `summary` 与逐项总和的一致性提示）；坐标映射采用纵横独立缩放以铺满画布，不保证原始地理比例。
- 公开上架尚未完成：`versions submit-review` 已成功，版本 v1 处于 `pending_review` / `public`；需等平台审核通过后再 `bohr widgets set-visibility Zntt3fjnIH1AOh1I public`（本次未执行，待用户决定）。
- 服务端 `release-checks` 的 `security` warning 来自打包进 `dist/widget.js` 的 SDK 运行时（`network-api` 特征），本 Widget 自身不发起网络请求。

## 已知坑

- `wsweep` 会把工程根必需的 `manifest.json`、`widget-toolchain.json`、`tsdown.config.ts`、`.widget-build-receipt.json` 当散落文件，已在 `.wsproject` 的 `keep_in_root` 登记，不要移除。
- 改样例数据后必须 `npm run samples:sync`，否则 `check` 的 fixtures 覆盖检查会失败；`manifest.json` 的 `samples` 也由该脚本回写。
- `preview/fixtures.json` 只供本地 `check` 使用，不进上传包；`pack` 的 warning 属预期。
- 测试直接跑 `.ts`（Node v24 原生类型剥离），只使用可擦除的 TS 语法（无 enum/namespace），类型导入需带 `type` 关键字。
- `tsconfig.json` 的 `lib` 需要 `DOM.Iterable`（胶水里用 `for…of` 遍历 `querySelectorAll` 的 NodeList）。

## 开源许可与仓库

- GitHub：https://github.com/shen1950/power-flow-preview
- 许可证：MIT（见 [LICENSE](./LICENSE)）
