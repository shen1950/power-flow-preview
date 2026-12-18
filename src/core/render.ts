import { escapeHtml } from "./escape.ts";
import { fmtBytes, fmtDeg, fmtPct, fmtPu, fmtUnit, trimNumber, truncateText } from "./format.ts";
import {
  classifyLoading,
  LOADING_COLORS,
  loadingColor,
  loadingStateLabel,
  loadingStrokeWidth,
  UNKNOWN_VOLTAGE_COLOR,
  voltageColor,
  voltageGradientStops,
  voltageInkColor,
  voltageLegendTicks,
  voltageStateLabel,
  VOLTAGE_DOMAIN,
} from "./colors.ts";
import { arrowPath } from "./topology.ts";
import {
  busTypeLabel,
  DEFAULT_DISCLAIMER,
  describeBranchState,
  describeBusState,
  DISCLAIMER_CORE,
  EXPECTED_SCHEMA,
  resolveMetric,
  type Branch,
  type Bus,
  type BusType,
  type EmptyContent,
  type IncompleteContent,
  type InvalidJsonContent,
  type NonSchemaContent,
  type ParsedContent,
  type PowerFlowResult,
} from "./model.ts";

export const WIDGET_VERSION = "0.1.0";

export function safeColor(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const text = value.trim();
  if (text === "" || text.length > 64) return fallback;
  if (/^#[0-9a-fA-F]{3,8}$/.test(text)) return text;
  if (/^[a-zA-Z]{3,24}$/.test(text)) return text;
  if (/^rgba?\(\s*[\d.]+%?\s*(,\s*[\d.]+%?\s*){2,3}\)$/.test(text)) return text;
  if (/^hsla?\(\s*[\d.]+(?:deg)?\s*(,\s*[\d.]+%?\s*){2,3}\)$/.test(text)) return text;
  return fallback;
}

export function describeReadFailure(reason: string): string {
  switch (reason) {
    case "permission-denied":
      return "当前预览没有获得读取该文件的权限（files.read）。";
    case "resource-limit":
      return "读取请求超出宿主授予的额度或大小限制。";
    case "timeout":
      return "读取文件超时。";
    case "unsupported":
      return "当前宿主不支持读取该文件。";
    case "invalid-reference":
      return "文件引用无效或已失效，请重新打开该文件。";
    case "revision-conflict":
      return "文件在读取过程中发生了变化，请重新打开预览。";
    case "internal-error":
      return "宿主内部错误导致读取失败。";
    case "render-state-error":
      return "宿主未能准备该文件的预览请求。";
    case "invalid-encoding":
      return "文件内容编码异常，无法解码为文本。";
    case "exception":
      return "读取文件时发生异常。";
    default:
      return "无法读取文件内容。";
  }
}

export const WIDGET_CSS = `
* { box-sizing: border-box; }
html, body { height: 100%; min-height: 0; margin: 0; }
body { font-family: system-ui, -apple-system, "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif; overflow: hidden; background: var(--pf-bg, #ffffff); color: var(--pf-fg, #17212b); font-size: 13px; line-height: 1.5; }
.pf-root { position: relative; height: 100%; min-height: 0; min-width: 0; overflow: auto; -webkit-overflow-scrolling: touch; background: var(--pf-bg, #ffffff); color: var(--pf-fg, #17212b); }
.pf-root button { font: inherit; }
.pf-page { display: flex; flex-direction: column; gap: 12px; padding: 14px 16px 22px; max-width: 100%; min-width: 0; }
.pf-header { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.pf-title { margin: 0; font-size: 17px; font-weight: 650; line-height: 1.35; overflow-wrap: anywhere; }
.pf-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; font-size: 12px; min-width: 0; }
.pf-badge { display: inline-block; padding: 1px 7px; border-radius: 999px; border: 1px solid var(--pf-border, #dbe1e8); background: var(--pf-muted, #f3f5f8); color: var(--pf-fg, #17212b); font-size: 11.5px; font-variant-numeric: tabular-nums; max-width: 100%; overflow-wrap: anywhere; }
.pf-muted { color: var(--pf-muted-fg, #5b6673); overflow-wrap: anywhere; }
.pf-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; }
.pf-card { border: 1px solid var(--pf-border, #dbe1e8); border-radius: 9px; padding: 7px 10px 8px; background: var(--pf-bg, #ffffff); min-width: 0; }
.pf-card-label { font-size: 11px; color: var(--pf-muted-fg, #5b6673); }
.pf-card-value { font-size: 15.5px; font-weight: 650; line-height: 1.35; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.pf-card-sub { font-size: 11px; color: var(--pf-muted-fg, #5b6673); overflow-wrap: anywhere; }
.pf-card.is-danger { border-color: var(--pf-danger, #c0392b); }
.pf-card.is-danger .pf-card-value { color: var(--pf-danger, #c0392b); }
.pf-card.is-ok .pf-card-value { color: #15803d; }
.pf-graph-wrap { position: relative; border: 1px solid var(--pf-border, #dbe1e8); border-radius: 10px; background: var(--pf-bg, #ffffff); overflow-x: auto; overflow-y: hidden; padding: 4px; }
.pf-graph { display: block; width: 100%; height: auto; min-width: 480px; user-select: none; -webkit-user-select: none; }
.pf-edge { stroke-opacity: 0.9; transition: stroke-opacity 0.12s ease; }
.pf-edge-group:hover .pf-edge { stroke-opacity: 1; }
.pf-edge.is-selected { stroke-opacity: 1; filter: drop-shadow(0 0 2px var(--pf-primary, #0b6bcb)); }
.pf-edge-hit { stroke: transparent; stroke-width: 16; fill: none; pointer-events: stroke; cursor: pointer; }
.pf-arrow { pointer-events: none; }
.pf-node { cursor: pointer; }
.pf-node-body { stroke: var(--pf-bg, #ffffff); stroke-width: 2; transition: stroke-width 0.12s ease; }
.pf-node:hover .pf-node-body { stroke: var(--pf-primary, #0b6bcb); stroke-width: 3; }
.pf-node.is-selected .pf-node-body { stroke: var(--pf-primary, #0b6bcb); stroke-width: 3.5; }
.pf-node-halo { fill: none; stroke: var(--pf-danger, #c0392b); stroke-width: 2; stroke-dasharray: 4 3; }
.pf-node-glyph { pointer-events: none; }
.pf-node-label { font-size: 11.5px; font-weight: 600; fill: var(--pf-fg, #17212b); stroke: var(--pf-bg, #ffffff); stroke-width: 3; paint-order: stroke; stroke-linejoin: round; pointer-events: none; }
.pf-node-vm { font-size: 10px; fill: var(--pf-muted-fg, #5b6673); stroke: var(--pf-bg, #ffffff); stroke-width: 2.5; paint-order: stroke; stroke-linejoin: round; pointer-events: none; font-variant-numeric: tabular-nums; }
.pf-node-vm.is-danger { fill: var(--pf-danger, #c0392b); font-weight: 600; }
.pf-hint { font-size: 11.5px; color: var(--pf-muted-fg, #5b6673); margin-top: -4px; }
.pf-tooltip { position: absolute; z-index: 20; display: none; pointer-events: none; max-width: 300px; padding: 8px 10px; border: 1px solid var(--pf-border, #dbe1e8); border-radius: 8px; background: var(--pf-bg, #ffffff); color: var(--pf-fg, #17212b); box-shadow: 0 6px 18px rgba(0, 0, 0, 0.16); font-size: 12px; }
.pf-tip-title { font-weight: 650; margin-bottom: 2px; overflow-wrap: anywhere; }
.pf-tip-sub { font-size: 11px; color: var(--pf-muted-fg, #5b6673); margin-bottom: 5px; overflow-wrap: anywhere; }
.pf-rows { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 3px 12px; margin: 0; }
.pf-rows dt { color: var(--pf-muted-fg, #5b6673); }
.pf-rows dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.pf-tone-danger { color: var(--pf-danger, #c0392b); font-weight: 600; }
.pf-tone-warn { color: #c2410c; font-weight: 600; }
.pf-tone-ok { color: #15803d; }
.pf-tone-muted { color: var(--pf-muted-fg, #5b6673); }
.pf-detail { border: 1px solid var(--pf-border, #dbe1e8); border-radius: 10px; padding: 10px 12px; min-height: 56px; background: var(--pf-bg, #ffffff); }
.pf-detail-empty { color: var(--pf-muted-fg, #5b6673); font-size: 12px; }
.pf-detail .pf-rows { max-width: 560px; }
.pf-legend { display: flex; flex-wrap: wrap; gap: 10px; align-items: flex-start; }
.pf-legend-block { border: 1px solid var(--pf-border, #dbe1e8); border-radius: 9px; padding: 8px 10px; background: var(--pf-bg, #ffffff); min-width: 0; flex: 1 1 210px; }
.pf-legend-title { font-size: 12px; font-weight: 650; margin-bottom: 5px; }
.pf-legend-note { font-size: 11px; color: var(--pf-muted-fg, #5b6673); margin-top: 4px; overflow-wrap: anywhere; }
.pf-volt-legend-svg { display: block; width: 100%; max-width: 280px; height: auto; }
.pf-legend-row { display: flex; align-items: center; gap: 7px; font-size: 11.5px; margin: 3px 0; }
.pf-swatch { display: inline-block; width: 22px; flex: 0 0 22px; border-top: 3px solid #16a34a; }
.pf-glyph-svg { display: inline-block; width: 17px; height: 17px; flex: 0 0 17px; color: var(--pf-fg, #17212b); }
.pf-section { border: 1px solid var(--pf-border, #dbe1e8); border-radius: 10px; padding: 9px 12px; background: var(--pf-bg, #ffffff); min-width: 0; }
.pf-section h2 { margin: 0 0 6px; font-size: 13px; font-weight: 650; }
.pf-violation-list, .pf-anomaly-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.pf-violation-item { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: baseline; font-size: 12px; }
.pf-violation-item.is-danger { color: var(--pf-danger, #c0392b); }
.pf-violation-item.is-warn { color: #c2410c; }
.pf-violation-target { font-weight: 600; }
.pf-anomaly { display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: baseline; font-size: 12px; }
.pf-level { display: inline-block; flex: 0 0 auto; padding: 0 6px; border-radius: 4px; font-size: 11px; font-weight: 600; border: 1px solid currentColor; }
.pf-level-info { color: var(--pf-muted-fg, #5b6673); }
.pf-level-warn { color: #c2410c; }
.pf-level-error { color: var(--pf-danger, #c0392b); }
.pf-code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11px; color: var(--pf-muted-fg, #5b6673); }
.pf-assumptions { margin: 0; padding-left: 18px; font-size: 12px; }
.pf-assumptions li { margin: 2px 0; overflow-wrap: anywhere; }
.pf-disclaimer { font-size: 12px; border-left: 3px solid var(--pf-primary, #0b6bcb); }
.pf-disclaimer-core { overflow-wrap: anywhere; }
.pf-disclaimer-custom { margin-top: 5px; color: var(--pf-muted-fg, #5b6673); overflow-wrap: anywhere; }
.pf-loading { padding: 24px 16px; color: var(--pf-muted-fg, #5b6673); }
.pf-empty-card { border: 1px solid var(--pf-border, #dbe1e8); border-radius: 10px; padding: 14px 16px; background: var(--pf-bg, #ffffff); display: flex; flex-direction: column; gap: 8px; font-size: 13px; }
.pf-empty-card h2 { margin: 0; font-size: 15px; font-weight: 650; }
.pf-empty-card p { margin: 0; overflow-wrap: anywhere; }
.pf-excerpt { margin: 0; padding: 10px; border: 1px solid var(--pf-border, #dbe1e8); border-radius: 6px; background: var(--pf-muted, #f3f5f8); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; white-space: pre-wrap; word-break: break-word; max-height: 260px; overflow: auto; }
.pf-problem-list { margin: 0; padding-left: 20px; }
.pf-keys { display: flex; flex-wrap: wrap; gap: 6px; }
.pf-key { display: inline-block; padding: 1px 6px; border-radius: 4px; border: 1px solid var(--pf-border, #dbe1e8); background: var(--pf-muted, #f3f5f8); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11px; overflow-wrap: anywhere; }
.pf-action { align-self: flex-start; cursor: pointer; padding: 5px 12px; border-radius: 6px; border: 1px solid var(--pf-primary, #0b6bcb); background: var(--pf-primary, #0b6bcb); color: #ffffff; }
`;

function page(kind: string, inner: string): string {
  return `<div class="pf-page" data-kind="${escapeHtml(kind)}">${inner}</div>`;
}

function noticeHead(title: string, fileName: string): string {
  return `<header class="pf-header"><h1 class="pf-title">${escapeHtml(title)}</h1><div class="pf-meta"><span class="pf-muted">文件：${escapeHtml(
    fileName || "未命名.json",
  )}</span></div></header>`;
}

function keysHtml(title: string, keys: string[]): string {
  if (keys.length === 0) return "";
  const chips = keys.map((key) => `<span class="pf-key">${escapeHtml(key)}</span>`).join("");
  return `<div><div class="pf-muted">${escapeHtml(title)}</div><div class="pf-keys">${chips}</div></div>`;
}

export type DetailTone = "ok" | "warn" | "danger" | "muted";

export interface DetailRow {
  label: string;
  value: string;
  tone?: DetailTone;
}

export interface DetailInfo {
  kind: "node" | "edge";
  title: string;
  subtitle: string;
  rows: DetailRow[];
}

function fmtOptionalPow(value: number | null | undefined, unit: string): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "未提供";
  return `${trimNumber(value, 2)} ${unit}`;
}

function busLabel(bus: Bus): string {
  return `${bus.name}（#${bus.id}）`;
}

export function describeBus(model: PowerFlowResult, bus: Bus): DetailInfo {
  const rows: DetailRow[] = [];
  const typeText = bus.type === "unknown" && bus.typeRaw ? `${busTypeLabel(bus.type)}（原值：${bus.typeRaw}）` : busTypeLabel(bus.type);
  rows.push({ label: "节点类型", value: typeText });
  const voltageTone: DetailTone | undefined = bus.voltageState === "low" || bus.voltageState === "high" ? "danger" : undefined;
  rows.push({
    label: "电压幅值",
    value: bus.vmPu === null ? "未提供" : `${bus.vmPu.toFixed(4)} pu`,
    ...(voltageTone ? { tone: voltageTone } : {}),
  });
  const stateTone: DetailTone | undefined =
    bus.voltageState === "low" || bus.voltageState === "high" || bus.hasExplicitViolationFlag
      ? "danger"
      : bus.isolated
        ? "warn"
        : undefined;
  rows.push({ label: "状态", value: describeBusState(bus), ...(stateTone ? { tone: stateTone } : {}) });
  rows.push({ label: "电压相角", value: fmtDeg(bus.vaDeg) });
  rows.push({ label: "有功负荷", value: fmtOptionalPow(bus.pdMw, "MW") });
  rows.push({ label: "无功负荷", value: fmtOptionalPow(bus.qdMvar, "Mvar") });
  if (bus.pGenMw !== null || bus.qGenMvar !== null) {
    rows.push({ label: "有功发电", value: fmtOptionalPow(bus.pGenMw, "MW") });
    rows.push({ label: "无功发电", value: fmtOptionalPow(bus.qGenMvar, "Mvar") });
  }
  if (bus.area !== null) rows.push({ label: "区域", value: bus.area });
  rows.push({ label: "连接支路", value: `${bus.degree} 条` });
  if (bus.x !== null && bus.y !== null) {
    rows.push({ label: "原始坐标", value: `(${trimNumber(bus.x, 2)}, ${trimNumber(bus.y, 2)})`, tone: "muted" });
  }
  if (bus.hasExplicitViolationFlag) rows.push({ label: "越限标记", value: "输入标记为越限", tone: "danger" });
  if (bus.isolated) rows.push({ label: "孤立节点", value: "没有任何支路连接", tone: "warn" });
  if (bus.invalidFields.length > 0) rows.push({ label: "无效字段", value: truncateText(bus.invalidFields.join("、"), 80), tone: "warn" });
  rows.push({
    label: "越限阈值",
    value: `${model.limits.vMinPu.toFixed(2)} – ${model.limits.vMaxPu.toFixed(2)} pu`,
    tone: "muted",
  });
  return { kind: "node", title: `节点 ${busLabel(bus)}`, subtitle: `id: ${bus.id}`, rows };
}

function flowText(p: number | null, q: number | null): string | null {
  if (p === null && q === null) return null;
  return `P ${fmtOptionalPow(p, "MW")} / Q ${fmtOptionalPow(q, "Mvar")}`;
}

export function describeBranch(model: PowerFlowResult, branch: Branch): DetailInfo {
  const rows: DetailRow[] = [];
  rows.push({ label: "方向", value: `${branch.fromId} → ${branch.toId}（箭头指示 from → to）`, tone: "muted" });
  const loadingTone: DetailTone | undefined =
    branch.loadingState === "overload" ? "danger" : branch.loadingState === "warn" ? "warn" : branch.loadingState === "unknown" ? "muted" : undefined;
  rows.push({
    label: "载荷率",
    value: branch.loadingPct === null ? "未知" : fmtPct(branch.loadingPct, 1),
    ...(loadingTone ? { tone: loadingTone } : {}),
  });
  rows.push({
    label: "载荷状态",
    value: describeBranchState(branch),
    ...(loadingTone ? { tone: loadingTone } : {}),
  });
  if (branch.ratingMva !== null) rows.push({ label: "额定容量", value: `${trimNumber(branch.ratingMva, 2)} MVA` });
  const fromFlow = flowText(branch.pFromMw, branch.qFromMvar);
  if (fromFlow) rows.push({ label: "首端潮流", value: fromFlow });
  if (branch.sFromMva !== null) rows.push({ label: "首端视在功率", value: `${trimNumber(branch.sFromMva, 2)} MVA` });
  const toFlow = flowText(branch.pToMw, branch.qToMvar);
  if (toFlow) rows.push({ label: "末端潮流", value: toFlow });
  if (branch.sToMva !== null) rows.push({ label: "末端视在功率", value: `${trimNumber(branch.sToMva, 2)} MVA` });
  if (branch.lossMw !== null) rows.push({ label: "有功损耗", value: `${trimNumber(branch.lossMw, 3)} MW` });
  if (branch.lossMvar !== null) rows.push({ label: "无功损耗", value: `${trimNumber(branch.lossMvar, 3)} Mvar` });
  if (branch.r !== null || branch.x !== null || branch.b !== null) {
    const rText = branch.r === null ? "—" : trimNumber(branch.r, 4);
    const xText = branch.x === null ? "—" : trimNumber(branch.x, 4);
    const bText = branch.b === null ? "—" : trimNumber(branch.b, 4);
    rows.push({ label: "阻抗参数", value: `R ${rText} / X ${xText} / B ${bText} pu` });
  }
  if (branch.invalidFields.length > 0) {
    rows.push({ label: "无效字段", value: truncateText(branch.invalidFields.join("、"), 80), tone: "warn" });
  }
  rows.push({
    label: "载荷阈值",
    value: `偏高 > ${trimNumber(model.limits.loadingWarnPct, 1)}% · 过载 > ${trimNumber(model.limits.loadingOverPct, 1)}%`,
    tone: "muted",
  });
  return {
    kind: "edge",
    title: `支路 #${branch.index + 1}：${branch.fromLabel} → ${branch.toLabel}`,
    subtitle: `${branch.fromId} → ${branch.toId}`,
    rows,
  };
}

function renderRows(rows: DetailRow[]): string {
  return `<dl class="pf-rows">${rows
    .map(
      (row) =>
        `<dt>${escapeHtml(row.label)}</dt><dd${row.tone ? ` class="pf-tone-${row.tone}"` : ""}>${escapeHtml(row.value)}</dd>`,
    )
    .join("")}</dl>`;
}

function renderInfoCard(info: DetailInfo): string {
  return `<div class="pf-tip-title">${escapeHtml(info.title)}</div><div class="pf-tip-sub">${escapeHtml(info.subtitle)}</div>${renderRows(info.rows)}`;
}

export function renderNodeTooltipHtml(model: PowerFlowResult, bus: Bus): string {
  return renderInfoCard(describeBus(model, bus));
}

export function renderBranchTooltipHtml(model: PowerFlowResult, branch: Branch): string {
  return renderInfoCard(describeBranch(model, branch));
}

export function renderBusDetailHtml(model: PowerFlowResult, bus: Bus): string {
  return `<div class="pf-detail-card">${renderInfoCard(describeBus(model, bus))}</div>`;
}

export function renderBranchDetailHtml(model: PowerFlowResult, branch: Branch): string {
  return `<div class="pf-detail-card">${renderInfoCard(describeBranch(model, branch))}</div>`;
}

function glyphMarkup(type: BusType): string {
  switch (type) {
    case "slack":
      return `<rect x="-4.5" y="-4.5" width="9" height="9" rx="1.2" stroke="none" />`;
    case "pv":
      return `<path d="M 0 -6 L 5.6 4.2 L -5.6 4.2 Z" stroke="none" />`;
    case "pq":
      return `<path d="M 0 -5.5 L 0 5 L -4 1.2 M 0 5 L 4 1.2" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />`;
    case "isolated":
      return `<path d="M 0 -5.5 L 5.5 0 L 0 5.5 L -5.5 0 Z" fill="none" stroke-width="2" stroke-linejoin="round" />`;
    default:
      return `<circle r="3" stroke="none" />`;
  }
}

export function renderGraphSvg(model: PowerFlowResult): string {
  const geo = model.geometry;
  const parts: string[] = [];
  parts.push(
    `<svg class="pf-graph" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${geo.width} ${geo.height}" width="${geo.width}" height="${geo.height}" role="img" aria-label="潮流结果单线图">`,
  );
  parts.push(`<g class="pf-edges">`);
  for (const edge of geo.edges) {
    const branch = model.branchByIndex.get(edge.index);
    if (!branch) continue;
    const color = loadingColor(branch.loadingPct, model.limits);
    const width = loadingStrokeWidth(branch.loadingPct);
    const stateClass = branch.loadingState === "unknown" ? "is-unknown" : `is-${branch.loadingState}`;
    const dash = branch.loadingState === "unknown" ? ` stroke-dasharray="6 5"` : "";
    parts.push(
      `<g class="pf-edge-group ${stateClass}">` +
        `<line class="pf-edge ${stateClass}" data-pf-edge="${edge.index}" x1="${edge.x1}" y1="${edge.y1}" x2="${edge.x2}" y2="${edge.y2}" stroke="${color}" stroke-width="${width}" stroke-linecap="round"${dash} />` +
        `<path class="pf-arrow" d="${arrowPath(edge.arrowX, edge.arrowY, edge.angleDeg)}" fill="${color}" />` +
        `<line class="pf-edge-hit" data-pf-edge="${edge.index}" x1="${edge.x1}" y1="${edge.y1}" x2="${edge.x2}" y2="${edge.y2}" />` +
        `</g>`,
    );
  }
  parts.push(`</g><g class="pf-nodes">`);
  for (const node of geo.nodes) {
    const bus = model.busByKey.get(node.key);
    if (!bus) continue;
    const fill = voltageColor(bus.vmPu);
    const ink = voltageInkColor(bus.vmPu);
    const violation = bus.voltageState === "low" || bus.voltageState === "high" || bus.hasExplicitViolationFlag;
    const classes = ["pf-node", `is-${bus.type}`, violation ? "is-violation" : "", bus.isolated ? "is-isolated" : ""].filter(Boolean).join(" ");
    const halo = violation ? `<circle class="pf-node-halo" r="${node.r + 6}" />` : "";
    const nameText = truncateText(bus.name, 12);
    const vmText = bus.vmPu === null ? "V 未知" : `${bus.vmPu.toFixed(3)} pu`;
    parts.push(
      `<g class="${classes}" data-pf-node="${escapeHtml(bus.key)}" transform="translate(${node.cx} ${node.cy})">` +
        halo +
        `<circle class="pf-node-body" r="${node.r}" fill="${fill}" />` +
        `<g class="pf-node-glyph" fill="${ink}" stroke="${ink}">${glyphMarkup(bus.type)}</g>` +
        `<text class="pf-node-label" y="${node.r + 15}" text-anchor="middle">${escapeHtml(nameText)}</text>` +
        `<text class="pf-node-vm${violation ? " is-danger" : ""}" y="${node.r + 28}" text-anchor="middle">${escapeHtml(vmText)}</text>` +
        `</g>`,
    );
  }
  parts.push(`</g></svg>`);
  return parts.join("");
}

function renderHeader(model: PowerFlowResult): string {
  const meta: string[] = [];
  meta.push(`<span class="pf-badge">schema: ${escapeHtml(model.schema)}${model.schemaDeclared ? "" : "（按结构推断）"}</span>`);
  meta.push(`<span class="pf-badge">基准容量 ${escapeHtml(trimNumber(model.baseMva, 3))} MVA${model.baseMvaDeclared ? "" : "（默认）"}</span>`);
  if (model.caseName) meta.push(`<span class="pf-muted">算例：${escapeHtml(model.caseName)}</span>`);
  if (model.source || model.toolVersion) {
    const source = [model.source, model.toolVersion].filter((v): v is string => typeof v === "string" && v !== "").join(" ");
    meta.push(`<span class="pf-muted">来源：${escapeHtml(source)}</span>`);
  }
  if (model.generatedAt) meta.push(`<span class="pf-muted">生成时间：${escapeHtml(model.generatedAt)}</span>`);
  if (model.command) meta.push(`<span class="pf-muted">命令：${escapeHtml(model.command)}</span>`);
  meta.push(`<span class="pf-muted">文件：${escapeHtml(model.fileName)}</span>`);
  return `<header class="pf-header"><h1 class="pf-title">${escapeHtml(model.title)}</h1><div class="pf-meta">${meta.join("")}</div></header>`;
}

interface CardSpec {
  label: string;
  value: string;
  sub: string;
  tone?: "danger" | "ok";
}

function cardHtml(card: CardSpec): string {
  const cls = card.tone ? ` is-${card.tone}` : "";
  return (
    `<div class="pf-card${cls}"><div class="pf-card-label">${escapeHtml(card.label)}</div>` +
    `<div class="pf-card-value">${escapeHtml(card.value)}</div>` +
    `<div class="pf-card-sub">${escapeHtml(card.sub)}</div></div>`
  );
}

function metricSourceLabel(source: "declared" | "derived" | "none"): string {
  if (source === "declared") return "来自 summary";
  if (source === "derived") return "由逐项数据推导";
  return "";
}

export function renderSummaryCards(model: PowerFlowResult): string {
  const cards: CardSpec[] = [];
  const { derived, declared, limits } = model;

  const vMinBus = derived.vMinBusKey ? model.busByKey.get(derived.vMinBusKey) : undefined;
  const vMaxBus = derived.vMaxBusKey ? model.busByKey.get(derived.vMaxBusKey) : undefined;
  if (derived.vMinPu !== null && derived.vMaxPu !== null) {
    const subParts = [
      vMinBus ? `最低：${vMinBus.name}（#${vMinBus.id}）` : null,
      vMaxBus ? `最高：${vMaxBus.name}（#${vMaxBus.id}）` : null,
    ].filter((v): v is string => v !== null);
    cards.push({
      label: "电压范围（pu）",
      value: `${derived.vMinPu.toFixed(3)} – ${derived.vMaxPu.toFixed(3)}`,
      sub: subParts.join(" · "),
      tone: derived.lowVoltageKeys.length + derived.highVoltageKeys.length > 0 ? "danger" : undefined,
    });
  } else {
    cards.push({ label: "电压范围（pu）", value: "未知", sub: "没有节点提供有效的 vm_pu" });
  }

  const totalViolations = derived.violationBusKeys.length + derived.overloadBranchIndices.length;
  const voltageViolationDetail = `低 ${derived.lowVoltageKeys.length} / 高 ${derived.highVoltageKeys.length}${
    derived.flaggedBusKeys.length > 0 ? ` / 标记 ${derived.flaggedBusKeys.length}` : ""
  }`;
  const branchDetail =
    derived.overloadBranchIndices.length > 0 || derived.warnBranchIndices.length > 0
      ? `支路 过载 ${derived.overloadBranchIndices.length}${derived.warnBranchIndices.length > 0 ? ` / 偏高 ${derived.warnBranchIndices.length}` : ""}`
      : "支路无越限";
  cards.push({
    label: "越限提示",
    value: totalViolations === 0 ? "无越限" : `${totalViolations} 项越限`,
    sub: `节点 ${voltageViolationDetail}（阈值 ${limits.vMinPu.toFixed(2)}–${limits.vMaxPu.toFixed(2)} pu）· ${branchDetail}（过载阈值 ${trimNumber(limits.loadingOverPct, 1)}%）`,
    tone: totalViolations === 0 ? "ok" : "danger",
  });

  cards.push({
    label: "节点 / 支路",
    value: `${derived.busCount} 节点 · ${derived.branchCount} 支路`,
    sub: derived.isolatedBusKeys.length > 0 ? `含 ${derived.isolatedBusKeys.length} 个孤立节点` : model.layout.mode === "auto" ? "自动分层布局" : "按输入 x/y 坐标布局",
  });

  const loadMw = resolveMetric(declared.totalLoadMw, derived.loadMw);
  const loadMvar = resolveMetric(declared.totalLoadMvar, derived.loadMvar);
  if (loadMw.value === null && loadMvar.value === null) {
    cards.push({ label: "总负荷", value: "未提供", sub: "节点未提供 pd_mw/qd_mvar，summary 也未提供" });
  } else {
    const primary =
      loadMw.value !== null
        ? { text: `${trimNumber(loadMw.value, 2)} MW`, source: loadMw.source }
        : { text: `${trimNumber(loadMvar.value as number, 2)} Mvar`, source: loadMvar.source };
    cards.push({
      label: "总负荷",
      value: primary.text,
      sub: `无功 ${loadMvar.value !== null ? `${trimNumber(loadMvar.value, 2)} Mvar` : "—"} · ${metricSourceLabel(primary.source)}`,
    });
  }

  const genMw = resolveMetric(declared.totalGenMw, derived.genMw);
  const genMvar = resolveMetric(declared.totalGenMvar, derived.genMvar);
  if (genMw.value !== null || genMvar.value !== null) {
    const primary =
      genMw.value !== null
        ? { text: `${trimNumber(genMw.value, 2)} MW`, source: genMw.source }
        : { text: `${trimNumber(genMvar.value as number, 2)} Mvar`, source: genMvar.source };
    cards.push({
      label: "总发电",
      value: primary.text,
      sub: `无功 ${genMvar.value !== null ? `${trimNumber(genMvar.value, 2)} Mvar` : "—"} · ${metricSourceLabel(primary.source)}`,
    });
  }

  const lossMw = resolveMetric(declared.lossMw, derived.lossMw);
  const lossMvar = resolveMetric(declared.lossMvar, derived.lossMvar);
  if (lossMw.value !== null || lossMvar.value !== null) {
    const primary =
      lossMw.value !== null
        ? { text: `${trimNumber(lossMw.value, 3)} MW`, source: lossMw.source }
        : { text: `${trimNumber(lossMvar.value as number, 3)} Mvar`, source: lossMvar.source };
    cards.push({
      label: "总网损",
      value: primary.text,
      sub: `无功 ${lossMvar.value !== null ? `${trimNumber(lossMvar.value, 3)} Mvar` : "—"} · ${metricSourceLabel(primary.source)}`,
    });
  }

  return cards.map(cardHtml).join("");
}

function renderVoltageLegendSvg(model: PowerFlowResult): string {
  const width = 280;
  const barX = 8;
  const barY = 8;
  const barW = 250;
  const barH = 14;
  const span = VOLTAGE_DOMAIN.max - VOLTAGE_DOMAIN.min;
  const stops = voltageGradientStops()
    .map((stop) => `<stop offset="${stop.offsetPct}%" stop-color="${stop.color}"/>`)
    .join("");
  const ticks = voltageLegendTicks(model.limits);
  const tickMarks = ticks
    .map((tick) => {
      const x = barX + ((tick.value - VOLTAGE_DOMAIN.min) / span) * barW;
      return (
        `<line x1="${x.toFixed(1)}" y1="${barY + barH}" x2="${x.toFixed(1)}" y2="${barY + barH + 4}" stroke="var(--pf-muted-fg, #5b6673)" stroke-width="1"/>` +
        `<text x="${x.toFixed(1)}" y="${barY + barH + 16}" text-anchor="middle" font-size="9.5" fill="var(--pf-muted-fg, #5b6673)">${tick.label}</text>`
      );
    })
    .join("");
  const thresholdLines: string[] = [];
  for (const threshold of [model.limits.vMinPu, model.limits.vMaxPu]) {
    if (threshold < VOLTAGE_DOMAIN.min || threshold > VOLTAGE_DOMAIN.max) continue;
    const x = barX + ((threshold - VOLTAGE_DOMAIN.min) / span) * barW;
    thresholdLines.push(
      `<line x1="${x.toFixed(1)}" y1="${barY - 3}" x2="${x.toFixed(1)}" y2="${barY + barH + 3}" stroke="var(--pf-danger, #c0392b)" stroke-width="1.4" stroke-dasharray="3 2"/>`,
    );
  }
  return (
    `<svg class="pf-volt-legend-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 48" role="img" aria-label="节点电压色带图例">` +
    `<defs><linearGradient id="pf-volt-grad" x1="0" y1="0" x2="1" y2="0">${stops}</linearGradient></defs>` +
    `<rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="4" fill="url(#pf-volt-grad)" stroke="var(--pf-border, #dbe1e8)" stroke-width="1"/>` +
    thresholdLines.join("") +
    tickMarks +
    `<circle cx="${barX}" cy="${barY + barH + 28}" r="4" fill="${UNKNOWN_VOLTAGE_COLOR}"/>` +
    `<text x="${barX + 10}" y="${barY + barH + 31.5}" font-size="9.5" fill="var(--pf-muted-fg, #5b6673)">灰：电压未知</text>` +
    `</svg>`
  );
}

function legendRow(html: string): string {
  return `<div class="pf-legend-row">${html}</div>`;
}

function renderLegend(model: PowerFlowResult): string {
  const voltage = `<div class="pf-legend-block"><div class="pf-legend-title">节点电压（pu）</div>${renderVoltageLegendSvg(
    model,
  )}<div class="pf-legend-note">色带范围 ${VOLTAGE_DOMAIN.min.toFixed(2)}–${VOLTAGE_DOMAIN.max.toFixed(2)} pu，超出按端点截断；越限阈值 V &lt; ${model.limits.vMinPu.toFixed(
    2,
  )} pu（低电压）或 V &gt; ${model.limits.vMaxPu.toFixed(2)} pu（高电压），越限节点带红色虚线外圈。</div></div>`;

  const warnPct = trimNumber(model.limits.loadingWarnPct, 1);
  const overPct = trimNumber(model.limits.loadingOverPct, 1);
  const loading =
    `<div class="pf-legend-block"><div class="pf-legend-title">支路载荷率</div>` +
    legendRow(`<span class="pf-swatch" style="border-top-color:${LOADING_COLORS.ok}"></span><span>≤ ${escapeHtml(warnPct)}% 正常</span>`) +
    legendRow(`<span class="pf-swatch" style="border-top-color:${LOADING_COLORS.warn}"></span><span>${escapeHtml(warnPct)}–${escapeHtml(overPct)}% 偏高</span>`) +
    legendRow(`<span class="pf-swatch" style="border-top-color:${LOADING_COLORS.overload};border-top-width:4px"></span><span>&gt; ${escapeHtml(overPct)}% 过载</span>`) +
    legendRow(`<span class="pf-swatch" style="border-top-color:${LOADING_COLORS.unknown};border-top-style:dashed"></span><span>载荷率未知</span>`) +
    `<div class="pf-legend-note">线宽随载荷率增大（1.6–5.2 px）；箭头方向为 from → to。</div></div>`;

  const glyphRow = (type: BusType, label: string) =>
    legendRow(
      `<svg class="pf-glyph-svg" xmlns="http://www.w3.org/2000/svg" viewBox="-10 -10 20 20" aria-hidden="true"><g fill="currentColor" stroke="currentColor">${glyphMarkup(
        type,
      )}</g></svg><span>${escapeHtml(label)}</span>`,
    );
  const types =
    `<div class="pf-legend-block"><div class="pf-legend-title">节点类型符号</div>` +
    glyphRow("slack", "平衡节点（方形）") +
    glyphRow("pv", "PV 发电机节点（上三角）") +
    glyphRow("pq", "PQ 负荷节点（下箭头）") +
    glyphRow("isolated", "孤立节点（空心菱形）") +
    glyphRow("unknown", "未知类型（圆点）") +
    `</div>`;

  return `<section class="pf-legend" aria-label="图例">${voltage}${loading}${types}</section>`;
}

function renderViolationList(model: PowerFlowResult): string {
  const items: string[] = [];
  const { limits, derived } = model;
  for (const key of derived.violationBusKeys) {
    const bus = model.busByKey.get(key);
    if (!bus) continue;
    const reasons: string[] = [];
    if (bus.voltageState === "low") reasons.push(`低电压 ${fmtPu(bus.vmPu, 3)} < ${limits.vMinPu.toFixed(2)} pu`);
    if (bus.voltageState === "high") reasons.push(`高电压 ${fmtPu(bus.vmPu, 3)} > ${limits.vMaxPu.toFixed(2)} pu`);
    if (bus.hasExplicitViolationFlag) reasons.push("输入标记越限");
    items.push(
      `<li class="pf-violation-item is-danger"><span class="pf-violation-target">节点 ${escapeHtml(bus.name)}（#${escapeHtml(
        bus.id,
      )}）</span><span>${escapeHtml(reasons.join("；"))}</span></li>`,
    );
  }
  for (const index of derived.overloadBranchIndices) {
    const branch = model.branchByIndex.get(index);
    if (!branch) continue;
    items.push(
      `<li class="pf-violation-item is-danger"><span class="pf-violation-target">支路 #${index + 1} ${escapeHtml(
        branch.fromLabel,
      )}（${escapeHtml(branch.fromId)}）→ ${escapeHtml(branch.toLabel)}（${escapeHtml(branch.toId)}）</span><span>载荷率 ${escapeHtml(
        fmtPct(branch.loadingPct, 1),
      )} &gt; ${escapeHtml(trimNumber(limits.loadingOverPct, 1))}%</span></li>`,
    );
  }
  if (items.length === 0) return "";
  return `<section class="pf-section pf-violations" data-section="violations"><h2>越限清单（${items.length}）</h2><ul class="pf-violation-list">${items.join(
    "",
  )}</ul></section>`;
}

const LEVEL_LABEL: Record<string, string> = { info: "提示", warn: "警告", error: "错误" };

function renderAnomalies(model: PowerFlowResult): string {
  if (model.anomalies.length === 0) return "";
  const shown = model.anomalies.slice(0, 40);
  const remaining = model.anomalies.length - shown.length;
  const items = shown
    .map(
      (anomaly) =>
        `<li class="pf-anomaly"><span class="pf-level pf-level-${escapeHtml(anomaly.level)}">${escapeHtml(
          LEVEL_LABEL[anomaly.level] ?? anomaly.level,
        )}</span><code class="pf-code">${escapeHtml(anomaly.code)}</code><span>${escapeHtml(anomaly.message)}</span></li>`,
    )
    .join("");
  const more = remaining > 0 ? `<div class="pf-muted">另有 ${remaining} 条提示未展开。</div>` : "";
  return `<section class="pf-section pf-anomalies" data-section="anomalies"><h2>数据检查提示（${model.anomalies.length}）</h2><ul class="pf-anomaly-list">${items}</ul>${more}</section>`;
}

function renderAssumptions(model: PowerFlowResult): string {
  if (model.assumptions.length === 0) return "";
  const items = model.assumptions.map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  return `<section class="pf-section pf-assumptions-section" data-section="assumptions"><h2>模型假设 / 备注</h2><ul class="pf-assumptions">${items}</ul></section>`;
}

function renderDisclaimer(model: PowerFlowResult): string {
  const custom = model.disclaimer
    ? `<div class="pf-disclaimer-custom">输入文件声明：${escapeHtml(model.disclaimer)}</div>`
    : `<div class="pf-disclaimer-custom">默认声明：${escapeHtml(DEFAULT_DISCLAIMER)}</div>`;
  return (
    `<section class="pf-section pf-disclaimer" data-section="disclaimer">` +
    `<div class="pf-disclaimer-core"><strong>声明：</strong>${escapeHtml(DISCLAIMER_CORE)}。本页面仅把输入 JSON 中的潮流结果绘制为单线图，不进行潮流计算、不校验收敛性，也不替代专业仿真软件；请以原始计算结果为准。</div>` +
    custom +
    `</section>`
  );
}

export function renderPowerFlowHtml(model: PowerFlowResult): string {
  const header = renderHeader(model);
  const cards = `<section class="pf-cards" aria-label="摘要">${renderSummaryCards(model)}</section>`;
  const graph = `<div class="pf-graph-wrap">${renderGraphSvg(model)}<div id="pf-tooltip" class="pf-tooltip" role="tooltip"></div></div>`;
  const hint = `<div class="pf-hint">悬停节点或支路查看明细，点击可固定到下方「选中明细」。点击图外空白处或按 Esc 取消选中。</div>`;
  const detail = `<section class="pf-detail" id="pf-detail" aria-live="polite"><div class="pf-detail-empty">点击单线图中的节点或支路，这里会显示完整明细（电压、相角、注入功率、支路潮流、载荷率等）。</div></section>`;
  const violations = renderViolationList(model);
  const legend = renderLegend(model);
  const anomalies = renderAnomalies(model);
  const assumptions = renderAssumptions(model);
  const disclaimer = renderDisclaimer(model);
  return page("power-flow-result", header + cards + graph + hint + detail + violations + legend + anomalies + assumptions + disclaimer);
}

function renderEmptyHtml(content: EmptyContent): string {
  return page(
    "empty",
    noticeHead("文件为空", content.fileName) +
      `<section class="pf-empty-card"><h2>没有可解析的内容</h2><p>该 JSON 文件为空或只包含空白字符，无法绘制潮流结果单线图。</p>` +
      `<p class="pf-muted">本小组件期望的输入：带 <code>schema: "${EXPECTED_SCHEMA}"</code> 的潮流计算结果 JSON（含 <code>buses</code> 与 <code>branches</code> 数组）。本小组件只做结果可视化，不做潮流计算。</p></section>`,
  );
}

function renderInvalidJsonHtml(content: InvalidJsonContent): string {
  const truncatedNote = content.truncated
    ? `<p class="pf-muted">读取达到大小上限，文件内容可能不完整，因此 JSON 解析失败。</p>`
    : "";
  return page(
    "invalid-json",
    noticeHead("JSON 解析失败", content.fileName) +
      `<section class="pf-empty-card"><h2>无法解析为 JSON</h2><p>${escapeHtml(content.message)}</p>${truncatedNote}` +
      `<p class="pf-muted">以下是转义后的原文节选（最多 600 字符）：</p><pre class="pf-excerpt">${escapeHtml(content.excerpt)}</pre></section>`,
  );
}

function renderNonSchemaHtml(content: NonSchemaContent): string {
  let title = "该文件不是潮流结果 JSON";
  let detail = "";
  if (content.reason === "not-object") {
    title = "该文件不是 JSON 对象";
    detail = `顶层 JSON 类型为 <code>${escapeHtml(content.valueType)}</code>，而本小组件需要带 <code>schema: "${escapeHtml(
      EXPECTED_SCHEMA,
    )}"</code> 的对象。`;
  } else if (content.reason === "missing-schema") {
    detail = `顶层未找到 <code>schema</code> 字段（期望 <code>${escapeHtml(
      EXPECTED_SCHEMA,
    )}</code>），且不同时包含 <code>buses</code>（或 <code>nodes</code>）与 <code>branches</code>（或 <code>lines</code>/<code>edges</code>）数组，无法按潮流结果解析。`;
  } else {
    title = "该 JSON 不是受支持的潮流结果";
    detail = `检测到 <code>schema</code> 为 <code>${escapeHtml(content.foundSchema ?? "空")}</code>，本小组件期望 <code>${escapeHtml(
      EXPECTED_SCHEMA,
    )}</code>。`;
  }
  const detected =
    content.reason === "schema-mismatch" ? `<p class="pf-muted">共 ${content.keyCount} 个顶层字段。</p>` : keysHtml("顶层字段：", content.topKeys);
  return page(
    "non-schema",
    noticeHead(title, content.fileName) +
      `<section class="pf-empty-card"><h2>${escapeHtml(title)}</h2><p>${detail}</p>${detected}` +
      `<p class="pf-muted">本小组件只做结果可视化，不做潮流计算；普通 JSON 文件会显示此说明页，不影响查看原始文本。</p>` +
      (content.excerpt ? `<p class="pf-muted">文件内容节选（已转义）：</p><pre class="pf-excerpt">${escapeHtml(content.excerpt)}</pre>` : "") +
      `</section>`,
  );
}

function renderIncompleteHtml(content: IncompleteContent): string {
  const problems = content.problems.map((problem) => `<li>${escapeHtml(problem)}</li>`).join("");
  return page(
    "incomplete",
    noticeHead("潮流结果 JSON 结构不完整", content.fileName) +
      `<section class="pf-empty-card"><h2>检测到 schema，但缺少可绘制的节点数据</h2>` +
      `<p>schema：<code>${escapeHtml(content.schema)}</code>。问题清单：</p><ul class="pf-problem-list">${problems}</ul>` +
      `<p class="pf-muted">最小要求：<code>buses</code> 为非空数组，每个节点至少有有效 <code>id</code>；<code>branches</code> 可选（数组，每条支路含 <code>from</code>/<code>to</code>）。节点可选提供 <code>vm_pu</code>、<code>va_deg</code>、<code>pd_mw</code>、<code>qd_mvar</code>、<code>type</code>、<code>x</code>/<code>y</code>。</p>` +
      keysHtml("已检测到的顶层字段：", content.presentKeys) +
      `</section>`,
  );
}

export function renderParsedHtml(parsed: ParsedContent): string {
  switch (parsed.kind) {
    case "power-flow-result":
      return renderPowerFlowHtml(parsed);
    case "empty":
      return renderEmptyHtml(parsed);
    case "invalid-json":
      return renderInvalidJsonHtml(parsed);
    case "non-schema":
      return renderNonSchemaHtml(parsed);
    case "incomplete":
      return renderIncompleteHtml(parsed);
    default: {
      const never: never = parsed;
      return String(never);
    }
  }
}

export function renderLoadingHtml(fileName: string): string {
  return page("loading", `<div class="pf-loading">正在读取 ${escapeHtml(fileName || "JSON 文件")} …</div>`);
}

export interface ReadErrorInfo {
  fileName?: string;
  reason: string;
  message?: string;
  retryable?: boolean;
  canRetry?: boolean;
}

export function renderReadErrorHtml(info: ReadErrorInfo): string {
  const retry =
    info.canRetry === true
      ? `<button type="button" class="pf-action" data-pf-action="retry">重试读取</button>`
      : "";
  return page(
    "read-error",
    `${noticeHead("无法读取 JSON 文件", info.fileName ?? "")}<section class="pf-empty-card"><p>${escapeHtml(
      describeReadFailure(info.reason),
    )}</p><p class="pf-muted">错误原因：${escapeHtml(info.reason)}${info.message ? ` · ${escapeHtml(info.message)}` : ""}</p>${retry}</section>`,
  );
}

export function renderUnsupportedRequestHtml(message: string): string {
  return page("unsupported", `${noticeHead("无法预览该内容", "")}<section class="pf-empty-card"><p>${escapeHtml(message)}</p></section>`);
}

export { fmtBytes, voltageStateLabel, loadingStateLabel, classifyLoading };
