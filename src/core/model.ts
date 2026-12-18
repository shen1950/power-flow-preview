import {
  classifyLoading,
  classifyVoltage,
  DEFAULT_LIMITS,
  loadingStateLabel,
  voltageStateLabel,
  type LimitThresholds,
  type LoadingState,
  type VoltageState,
} from "./colors.ts";
import { toFiniteNumber, truncateText } from "./format.ts";
import {
  buildGeometry,
  computeLayout,
  type GraphGeometry,
  type GraphLayout,
  type LayoutBusInput,
  type LayoutEdgeInput,
} from "./topology.ts";

export const EXPECTED_SCHEMA = "power-flow-result/v1";
export const SCHEMA_ALIASES = ["power-flow-result/v1", "powerflow-result/v1"] as const;
export const DISCLAIMER_CORE = "本小组件只做结果可视化，不做潮流计算";
export const DEFAULT_DISCLAIMER =
  "本小组件只做结果可视化，不做潮流计算；图中所有数值与越限判定均来自输入 JSON，请以原始潮流计算结果为准。";
export const DEFAULT_BASE_MVA = 100;

const BUS_KEYS = ["buses", "bus", "nodes"];
const BRANCH_KEYS = ["branches", "branch", "lines", "edges"];

type Rec = Record<string, unknown>;

export function isRecord(value: unknown): value is Rec {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function jsonTypeOf(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

function boundedExcerpt(text: string, max = 600): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}\n…（内容过长，已截断显示前 ${max} 字符）`;
}

function boundedJsonPreview(value: unknown, max = 1000): string {
  try {
    const text = JSON.stringify(value, null, 2);
    if (typeof text !== "string") return "";
    return boundedExcerpt(text, max);
  } catch {
    return "";
  }
}

function previewRaw(value: unknown): string {
  if (typeof value === "string") return truncateText(value, 32);
  try {
    const text = JSON.stringify(value);
    return truncateText(typeof text === "string" ? text : String(value), 32);
  } catch {
    return truncateText(String(value), 32);
  }
}

export type AnomalyLevel = "info" | "warn" | "error";

export interface Anomaly {
  level: AnomalyLevel;
  code: string;
  message: string;
}

export type BusType = "slack" | "pv" | "pq" | "isolated" | "unknown";

export type LoadingSource = "given" | "computed" | "none";

export interface Bus {
  key: string;
  id: string;
  name: string;
  type: BusType;
  typeRaw: string | null;
  pdMw: number | null;
  qdMvar: number | null;
  pGenMw: number | null;
  qGenMvar: number | null;
  vmPu: number | null;
  vaDeg: number | null;
  x: number | null;
  y: number | null;
  area: string | null;
  hasExplicitViolationFlag: boolean;
  voltageState: VoltageState;
  invalidFields: string[];
  degree: number;
  isolated: boolean;
}

export interface Branch {
  index: number;
  key: string;
  fromKey: string;
  toKey: string;
  fromId: string;
  toId: string;
  fromLabel: string;
  toLabel: string;
  r: number | null;
  x: number | null;
  b: number | null;
  ratingMva: number | null;
  loadingPct: number | null;
  loadingSource: LoadingSource;
  loadingState: LoadingState;
  pFromMw: number | null;
  qFromMvar: number | null;
  pToMw: number | null;
  qToMvar: number | null;
  sFromMva: number | null;
  sToMva: number | null;
  lossMw: number | null;
  lossMvar: number | null;
  invalidFields: string[];
}

export interface DeclaredSummary {
  present: boolean;
  totalLoadMw: number | null;
  totalLoadMvar: number | null;
  totalGenMw: number | null;
  totalGenMvar: number | null;
  lossMw: number | null;
  lossMvar: number | null;
  vMinPu: number | null;
  vMaxPu: number | null;
  violationCount: number | null;
}

export interface DerivedSummary {
  busCount: number;
  branchCount: number;
  loadMw: number | null;
  loadMvar: number | null;
  genMw: number | null;
  genMvar: number | null;
  lossMw: number | null;
  lossMvar: number | null;
  vMinPu: number | null;
  vMaxPu: number | null;
  vMinBusKey: string | null;
  vMaxBusKey: string | null;
  lowVoltageKeys: string[];
  highVoltageKeys: string[];
  flaggedBusKeys: string[];
  violationBusKeys: string[];
  overloadBranchIndices: number[];
  warnBranchIndices: number[];
  isolatedBusKeys: string[];
}

export interface PowerFlowResult {
  kind: "power-flow-result";
  fileName: string;
  byteSize?: number;
  truncated: boolean;
  schema: string;
  schemaDeclared: boolean;
  title: string;
  caseName: string | null;
  baseMva: number;
  baseMvaDeclared: boolean;
  source: string | null;
  generatedAt: string | null;
  toolVersion: string | null;
  command: string | null;
  disclaimer: string | null;
  assumptions: string[];
  limits: LimitThresholds;
  buses: Bus[];
  busByKey: Map<string, Bus>;
  branches: Branch[];
  branchByIndex: Map<number, Branch>;
  declared: DeclaredSummary;
  derived: DerivedSummary;
  anomalies: Anomaly[];
  layout: GraphLayout;
  geometry: GraphGeometry;
}

export interface ParseMeta {
  fileName: string;
  byteSize?: number;
  truncated?: boolean;
}

export interface EmptyContent {
  kind: "empty";
  fileName: string;
  byteSize?: number;
}

export interface InvalidJsonContent {
  kind: "invalid-json";
  fileName: string;
  byteSize?: number;
  message: string;
  excerpt: string;
  truncated: boolean;
}

export interface NonSchemaContent {
  kind: "non-schema";
  fileName: string;
  byteSize?: number;
  reason: "not-object" | "missing-schema" | "schema-mismatch";
  valueType: string;
  foundSchema: string | null;
  topKeys: string[];
  keyCount: number;
  excerpt: string;
}

export interface IncompleteContent {
  kind: "incomplete";
  fileName: string;
  byteSize?: number;
  schema: string;
  problems: string[];
  presentKeys: string[];
}

export type ParsedContent =
  | PowerFlowResult
  | EmptyContent
  | InvalidJsonContent
  | NonSchemaContent
  | IncompleteContent;

export function isPowerFlowResult(parsed: ParsedContent): parsed is PowerFlowResult {
  return parsed.kind === "power-flow-result";
}

interface Aliased {
  present: boolean;
  value: unknown;
  key: string | null;
}

function getAliased(record: Rec, keys: string[]): Aliased {
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(record, key) && record[key] !== undefined) {
      return { present: true, value: record[key], key };
    }
  }
  return { present: false, value: undefined, key: null };
}

interface NumberRead {
  value: number | null;
  invalid: boolean;
  raw: unknown;
  key: string | null;
}

function readNumber(record: Rec, keys: string[]): NumberRead {
  const hit = getAliased(record, keys);
  if (!hit.present) return { value: null, invalid: false, raw: undefined, key: null };
  const raw = hit.value;
  if (raw === null || raw === undefined) return { value: null, invalid: false, raw, key: hit.key };
  if (typeof raw === "string" && raw.trim() === "") return { value: null, invalid: false, raw, key: hit.key };
  const parsed = toFiniteNumber(raw);
  if (parsed === undefined) return { value: null, invalid: true, raw, key: hit.key };
  return { value: parsed, invalid: false, raw, key: hit.key };
}

function readString(record: Rec, keys: string[], maxLen = 160): string | null {
  const hit = getAliased(record, keys);
  if (!hit.present) return null;
  const raw = hit.value;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    return trimmed === "" ? null : truncateText(trimmed, maxLen);
  }
  if (typeof raw === "number" && Number.isFinite(raw)) return String(raw);
  return null;
}

export function normalizeSchema(value: string): string {
  return value.trim().toLowerCase();
}

export function isAcceptedSchema(value: string): boolean {
  const normalized = normalizeSchema(value);
  return SCHEMA_ALIASES.some((alias) => normalized === alias || normalized.endsWith(`/${alias}`));
}

export interface ParsedBusType {
  type: BusType;
  raw: string | null;
  missing: boolean;
  invalid: boolean;
}

export function parseBusType(raw: unknown): ParsedBusType {
  if (raw === undefined || raw === null) return { type: "unknown", raw: null, missing: true, invalid: false };
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return { type: "unknown", raw: String(raw), missing: false, invalid: true };
    if (raw === 3) return { type: "slack", raw: "3", missing: false, invalid: false };
    if (raw === 2) return { type: "pv", raw: "2", missing: false, invalid: false };
    if (raw === 1) return { type: "pq", raw: "1", missing: false, invalid: false };
    if (raw === 4) return { type: "isolated", raw: "4", missing: false, invalid: false };
    if (raw === 0) return { type: "unknown", raw: "0", missing: false, invalid: false };
    return { type: "unknown", raw: String(raw), missing: false, invalid: true };
  }
  if (typeof raw !== "string") {
    return { type: "unknown", raw: previewRaw(raw), missing: false, invalid: true };
  }
  const text = raw.trim();
  if (text === "") return { type: "unknown", raw: null, missing: true, invalid: false };
  const normalized = text.toLowerCase();
  if (["slack", "ref", "swing", "reference", "slack_bus", "swing_bus", "ref_bus", "平衡", "平衡节点", "3"].includes(normalized)) {
    return { type: "slack", raw: truncateText(text, 24), missing: false, invalid: false };
  }
  if (["pv", "pv_bus", "gen", "generator", "generation", "pv节点", "2"].includes(normalized)) {
    return { type: "pv", raw: truncateText(text, 24), missing: false, invalid: false };
  }
  if (["pq", "pq_bus", "load", "load_bus", "pq节点", "1"].includes(normalized)) {
    return { type: "pq", raw: truncateText(text, 24), missing: false, invalid: false };
  }
  if (["isolated", "disconnected", "out", "out_of_service", "offline", "孤立", "孤立节点", "4"].includes(normalized)) {
    return { type: "isolated", raw: truncateText(text, 24), missing: false, invalid: false };
  }
  if (["unknown", "0"].includes(normalized)) {
    return { type: "unknown", raw: truncateText(text, 24), missing: false, invalid: false };
  }
  return { type: "unknown", raw: truncateText(text, 24), missing: false, invalid: true };
}

function readBusId(raw: Rec): string | null {
  const hit = getAliased(raw, ["id", "bus", "bus_id", "number", "index", "num"]);
  if (!hit.present) return null;
  const value = hit.value;
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed === "" ? null : truncateText(trimmed, 48);
  }
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function readEndpoint(raw: Rec, keys: string[]): string | null {
  const hit = getAliased(raw, keys);
  if (!hit.present) return null;
  const value = hit.value;
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed === "" ? null : truncateText(trimmed, 48);
  }
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

interface CoordinatesRead {
  x: number | null;
  y: number | null;
  present: boolean;
  invalidFields: string[];
}

function readCoordinates(raw: Rec): CoordinatesRead {
  const invalidFields: string[] = [];
  const xr = readNumber(raw, ["x", "pos_x", "coord_x"]);
  const yr = readNumber(raw, ["y", "pos_y", "coord_y"]);
  if (xr.key !== null || yr.key !== null) {
    if (xr.invalid) invalidFields.push("x");
    if (yr.invalid) invalidFields.push("y");
    return { x: xr.value, y: yr.value, present: true, invalidFields };
  }
  for (const key of ["pos", "position", "coord", "coordinates"]) {
    const value = raw[key];
    if (value === undefined || value === null) continue;
    let xv: unknown;
    let yv: unknown;
    if (Array.isArray(value)) {
      xv = value[0];
      yv = value[1];
    } else if (isRecord(value)) {
      xv = value.x ?? value[0];
      yv = value.y ?? value[1];
    } else {
      continue;
    }
    const xn = toFiniteNumber(xv);
    const yn = toFiniteNumber(yv);
    const xPresent = xv !== undefined && xv !== null && !(typeof xv === "string" && xv.trim() === "");
    const yPresent = yv !== undefined && yv !== null && !(typeof yv === "string" && yv.trim() === "");
    if (xPresent && xn === undefined) invalidFields.push("x");
    if (yPresent && yn === undefined) invalidFields.push("y");
    return { x: xn ?? null, y: yn ?? null, present: true, invalidFields };
  }
  return { x: null, y: null, present: false, invalidFields };
}

function readLimits(root: Rec, anomalies: Anomaly[]): LimitThresholds {
  const limits = { ...DEFAULT_LIMITS };
  const rawLimits = root.limits;
  if (rawLimits === undefined || rawLimits === null) return limits;
  if (!isRecord(rawLimits)) {
    anomalies.push({ level: "info", code: "limits-ignored", message: "顶层 limits 不是对象，越限阈值按默认值处理。" });
    return limits;
  }
  const vMinRead = readNumber(rawLimits, ["v_min_pu", "vmin_pu", "vm_min_pu", "min_v_pu"]);
  const vMaxRead = readNumber(rawLimits, ["v_max_pu", "vmax_pu", "vm_max_pu", "max_v_pu"]);
  const warnRead = readNumber(rawLimits, ["loading_warn_pct", "loading_warning_pct", "warn_pct"]);
  const overRead = readNumber(rawLimits, ["loading_overload_pct", "loading_over_pct", "overload_pct", "loading_max_pct"]);
  if (vMinRead.invalid || vMaxRead.invalid || warnRead.invalid || overRead.invalid) {
    anomalies.push({ level: "warn", code: "limits-invalid", message: "limits 中有非有限数字，越限阈值按默认值处理。" });
    return limits;
  }
  const next = { ...limits };
  if (vMinRead.value !== null) next.vMinPu = vMinRead.value;
  if (vMaxRead.value !== null) next.vMaxPu = vMaxRead.value;
  if (warnRead.value !== null) next.loadingWarnPct = warnRead.value;
  if (overRead.value !== null) next.loadingOverPct = overRead.value;
  const voltageOk = next.vMinPu > 0 && next.vMinPu < next.vMaxPu && next.vMaxPu <= 3;
  const loadingOk = next.loadingWarnPct >= 0 && next.loadingWarnPct < next.loadingOverPct && next.loadingOverPct <= 1000;
  if (!voltageOk || !loadingOk) {
    anomalies.push({ level: "warn", code: "limits-invalid", message: "limits 阈值不合理（需满足 0 < v_min_pu < v_max_pu 且 0 ≤ 警告 < 过载阈值），已改用默认阈值。" });
    return { ...DEFAULT_LIMITS };
  }
  return next;
}

function readAssumptions(root: Rec, anomalies: Anomaly[]): string[] {
  const raw = root.assumptions;
  if (raw === undefined || raw === null) return [];
  if (typeof raw === "string") {
    const text = raw.trim();
    return text === "" ? [] : [truncateText(text, 400)];
  }
  if (!Array.isArray(raw)) {
    anomalies.push({ level: "info", code: "assumptions-ignored", message: "assumptions 应为字符串数组，已忽略。" });
    return [];
  }
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item === "string" && item.trim() !== "") out.push(truncateText(item.trim(), 400));
    else if (typeof item === "number" && Number.isFinite(item)) out.push(String(item));
    if (out.length >= 30) break;
  }
  return out;
}

function emptyDeclared(present: boolean): DeclaredSummary {
  return {
    present,
    totalLoadMw: null,
    totalLoadMvar: null,
    totalGenMw: null,
    totalGenMvar: null,
    lossMw: null,
    lossMvar: null,
    vMinPu: null,
    vMaxPu: null,
    violationCount: null,
  };
}

function readDeclaredSummary(root: Rec, anomalies: Anomaly[]): DeclaredSummary {
  const hit = getAliased(root, ["summary", "totals"]);
  if (!hit.present || hit.value === null) return emptyDeclared(false);
  if (!isRecord(hit.value)) {
    anomalies.push({ level: "info", code: "summary-ignored", message: "顶层 summary 不是对象，已忽略，界面改用逐项求和结果。" });
    return emptyDeclared(false);
  }
  const raw = hit.value;
  const declared = emptyDeclared(true);
  const read = (keys: string[], label: string): number | null => {
    const result = readNumber(raw, keys);
    if (result.invalid) {
      anomalies.push({ level: "warn", code: "summary-invalid", message: `summary.${label} 不是有效有限数字（原值：${previewRaw(result.raw)}），已忽略。` });
    }
    return result.value;
  };
  declared.totalLoadMw = read(["total_load_mw", "total_pd_mw", "load_mw"], "total_load_mw");
  declared.totalLoadMvar = read(["total_load_mvar", "total_qd_mvar", "load_mvar"], "total_load_mvar");
  declared.totalGenMw = read(["total_gen_mw", "generation_mw", "gen_mw"], "total_gen_mw");
  declared.totalGenMvar = read(["total_gen_mvar", "generation_mvar", "gen_mvar"], "total_gen_mvar");
  declared.lossMw = read(["loss_mw", "total_loss_mw", "losses_mw"], "loss_mw");
  declared.lossMvar = read(["loss_mvar", "total_loss_mvar", "losses_mvar"], "loss_mvar");
  declared.vMinPu = read(["v_min_pu", "min_vm_pu", "min_v_pu", "min_voltage_pu"], "v_min_pu");
  declared.vMaxPu = read(["v_max_pu", "max_vm_pu", "max_v_pu", "max_voltage_pu"], "v_max_pu");
  declared.violationCount = read(["violation_count", "violations", "over_limit_count"], "violation_count");
  return declared;
}

const BRANCH_FROM_KEYS = ["from", "from_bus", "fbus", "from_id", "source", "start", "i"];
const BRANCH_TO_KEYS = ["to", "to_bus", "tbus", "to_id", "target", "end", "j"];

export function resolveMetric(declared: number | null | undefined, derived: number | null | undefined): {
  value: number | null;
  source: "declared" | "derived" | "none";
} {
  if (typeof declared === "number" && Number.isFinite(declared)) return { value: declared, source: "declared" };
  if (typeof derived === "number" && Number.isFinite(derived)) return { value: derived, source: "derived" };
  return { value: null, source: "none" };
}

interface BuildInput {
  root: Rec;
  fileName: string;
  schema: string;
  schemaDeclared: boolean;
  rawBuses: unknown[];
  rawBranches: unknown[];
  byteSize?: number;
  truncated: boolean;
}

function buildResult(input: BuildInput): PowerFlowResult | IncompleteContent {
  const { root, fileName, byteSize, truncated } = input;
  const anomalies: Anomaly[] = [];
  const presentKeys = Object.keys(root);

  const title = readString(root, ["title", "name", "case_title"], 120) ?? fileName;
  const caseName = readString(root, ["case", "case_name", "caseName", "network"], 120);
  const source = readString(root, ["source", "solver", "tool", "generator"], 120);
  const generatedAt = readString(root, ["generated_at", "generatedAt", "timestamp", "date"], 64);
  const toolVersion = readString(root, ["tool_version", "version", "solver_version"], 64);
  const command = readString(root, ["command", "cmd"], 200);
  const disclaimer = readString(root, ["disclaimer", "note"], 600);
  const assumptions = readAssumptions(root, anomalies);
  const limits = readLimits(root, anomalies);

  let baseMvaDeclared = true;
  const baseRead = readNumber(root, ["base_mva", "baseMVA", "base_mw", "sn_mva"]);
  let baseMva = baseRead.value;
  if (baseRead.invalid) {
    anomalies.push({ level: "warn", code: "base-mva-invalid", message: `base_mva 不是有效有限数字（原值：${previewRaw(baseRead.raw)}），按默认 ${DEFAULT_BASE_MVA} MVA 显示。` });
    baseMva = null;
    baseMvaDeclared = false;
  } else if (baseMva === null) {
    baseMvaDeclared = false;
    anomalies.push({ level: "info", code: "base-mva-default", message: `未提供 base_mva，按默认 ${DEFAULT_BASE_MVA} MVA 显示。` });
  } else if (baseMva <= 0) {
    anomalies.push({ level: "warn", code: "base-mva-invalid", message: `base_mva (${previewRaw(baseRead.raw)}) 应大于 0，按默认 ${DEFAULT_BASE_MVA} MVA 显示。` });
    baseMva = null;
    baseMvaDeclared = false;
  }

  const buses: Bus[] = [];
  const busByKey = new Map<string, Bus>();

  for (let i = 0; i < input.rawBuses.length; i += 1) {
    const raw = input.rawBuses[i];
    if (!isRecord(raw)) {
      anomalies.push({ level: "warn", code: "bus-invalid", message: `第 ${i + 1} 个节点不是对象，已跳过。` });
      continue;
    }
    const id = readBusId(raw);
    if (id === null) {
      anomalies.push({ level: "warn", code: "bus-invalid", message: `第 ${i + 1} 个节点缺少有效 id，已跳过。` });
      continue;
    }
    if (busByKey.has(id)) {
      anomalies.push({ level: "warn", code: "bus-duplicate", message: `节点 id 重复："${truncateText(id, 30)}"，保留首次出现，跳过后一项。` });
      continue;
    }
    const invalidFields: string[] = [];
    const readField = (keys: string[], label: string): number | null => {
      const result = readNumber(raw, keys);
      if (result.invalid) {
        invalidFields.push(label);
        anomalies.push({
          level: "warn",
          code: "non-finite",
          message: `节点 "${truncateText(id, 30)}" 的 ${label} 不是有效有限数字（原值：${previewRaw(result.raw)}），按缺失处理。`,
        });
      }
      return result.value;
    };

    const pdMw = readField(["pd_mw", "p_load_mw", "load_mw", "pd", "p_d_mw"], "pd_mw");
    const qdMvar = readField(["qd_mvar", "q_load_mvar", "load_mvar", "qd", "q_d_mvar"], "qd_mvar");
    const pGenMw = readField(["p_gen_mw", "pg_mw", "gen_mw", "pgen_mw"], "p_gen_mw");
    const qGenMvar = readField(["q_gen_mvar", "qg_mvar", "gen_mvar", "qgen_mvar"], "q_gen_mvar");
    const vmPu = readField(["vm_pu", "vm", "v_pu", "voltage_pu", "v_mag_pu", "voltage"], "vm_pu");
    const vaDeg = readField(["va_deg", "va", "angle_deg", "voltage_angle_deg", "v_angle_deg", "va_degree"], "va_deg");

    const coords = readCoordinates(raw);
    for (const field of coords.invalidFields) {
      invalidFields.push(`坐标 ${field}`);
      anomalies.push({
        level: "warn",
        code: "non-finite",
        message: `节点 "${truncateText(id, 30)}" 的坐标 ${field} 不是有效有限数字，整图将改用自动布局。`,
      });
    }

    const typeRaw = getAliased(raw, ["type", "bus_type", "bustype", "kind"]);
    const parsedType = parseBusType(typeRaw.present ? typeRaw.value : undefined);
    if (parsedType.missing) {
      anomalies.push({ level: "info", code: "bus-type-unknown", message: `节点 "${truncateText(id, 30)}" 缺少 type，按未知类型显示。` });
    } else if (parsedType.invalid) {
      anomalies.push({
        level: "warn",
        code: "bus-type-unknown",
        message: `节点 "${truncateText(id, 30)}" 的 type 无法识别（${parsedType.raw ?? "空"}），按未知类型显示。`,
      });
    }

    if (vmPu === null && !invalidFields.includes("vm_pu")) {
      anomalies.push({ level: "info", code: "vm-missing", message: `节点 "${truncateText(id, 30)}" 缺少 vm_pu，按未知电压（灰色）显示。` });
    } else if (vmPu !== null && (vmPu <= 0 || vmPu > 3)) {
      anomalies.push({ level: "warn", code: "vm-range", message: `节点 "${truncateText(id, 30)}" 的电压 ${previewRaw(vmPu)} pu 超出常见范围，着色已按色带端点截断。` });
    }

    const name = readString(raw, ["name", "label", "title"], 60) ?? `节点 ${id}`;
    const areaRaw = getAliased(raw, ["area", "zone", "region"]);
    let area: string | null = null;
    if (areaRaw.present && areaRaw.value !== null && areaRaw.value !== undefined) {
      if (typeof areaRaw.value === "string" && areaRaw.value.trim() !== "") area = truncateText(areaRaw.value.trim(), 40);
      else if (typeof areaRaw.value === "number" && Number.isFinite(areaRaw.value)) area = String(areaRaw.value);
    }
    const flagRaw = getAliased(raw, ["limit_violation", "violation", "over_limit", "voltage_violation"]);
    const hasExplicitViolationFlag = flagRaw.present && flagRaw.value === true;

    const voltageState = classifyVoltage(vmPu, limits);
    const bus: Bus = {
      key: id,
      id,
      name,
      type: parsedType.type,
      typeRaw: parsedType.raw,
      pdMw,
      qdMvar,
      pGenMw,
      qGenMvar,
      vmPu,
      vaDeg,
      x: coords.x,
      y: coords.y,
      area,
      hasExplicitViolationFlag,
      voltageState,
      invalidFields,
      degree: 0,
      isolated: false,
    };
    buses.push(bus);
    busByKey.set(id, bus);
  }

  if (buses.length === 0) {
    return {
      kind: "incomplete",
      fileName,
      ...(byteSize !== undefined ? { byteSize } : {}),
      schema: input.schema,
      problems: ["buses 中没有有效节点：每个节点都需要有效 id（元素不是对象或缺少 id）。"],
      presentKeys,
    };
  }

  const branches: Branch[] = [];
  const branchByIndex = new Map<number, Branch>();
  for (let i = 0; i < input.rawBranches.length; i += 1) {
    const raw = input.rawBranches[i];
    if (!isRecord(raw)) {
      anomalies.push({ level: "warn", code: "branch-invalid", message: `支路 #${i + 1} 不是对象，已跳过。` });
      continue;
    }
    const fromKey = readEndpoint(raw, BRANCH_FROM_KEYS);
    const toKey = readEndpoint(raw, BRANCH_TO_KEYS);
    if (fromKey === null || toKey === null) {
      anomalies.push({ level: "warn", code: "branch-dangling", message: `支路 #${i + 1} 缺少 from/to 端点，已跳过。` });
      continue;
    }
    if (!busByKey.has(fromKey) || !busByKey.has(toKey)) {
      anomalies.push({
        level: "warn",
        code: "branch-dangling",
        message: `支路 #${i + 1}（${truncateText(fromKey, 24)} → ${truncateText(toKey, 24)}）引用了不存在的节点，已跳过。`,
      });
      continue;
    }
    if (fromKey === toKey) {
      anomalies.push({ level: "warn", code: "branch-self-loop", message: `支路 #${i + 1} 起止节点相同（${truncateText(fromKey, 24)}），已跳过。` });
      continue;
    }
    const invalidFields: string[] = [];
    const readField = (keys: string[], label: string): number | null => {
      const result = readNumber(raw, keys);
      if (result.invalid) {
        invalidFields.push(label);
        anomalies.push({
          level: "warn",
          code: "non-finite",
          message: `支路 #${i + 1} 的 ${label} 不是有效有限数字（原值：${previewRaw(result.raw)}），按缺失处理。`,
        });
      }
      return result.value;
    };

    const r = readField(["r", "r_pu", "resistance_pu", "resistance"], "r");
    const x = readField(["x", "x_pu", "reactance_pu", "reactance"], "x");
    const b = readField(["b", "b_pu", "shunt_b_pu", "susceptance_pu"], "b");
    let ratingMva = readField(["rating_mva", "rate_a_mva", "rate_a", "rating", "s_max_mva", "thermal_limit_mva", "limit_mva"], "rating_mva");
    if (ratingMva !== null && ratingMva <= 0) {
      anomalies.push({ level: "warn", code: "rating-invalid", message: `支路 #${i + 1} 的额定容量 <= 0，无法用于载荷率计算，按缺失处理。` });
      ratingMva = null;
    }
    let loadingPct = readField(["loading_pct", "loading_percent_pct", "loading_percent", "loading", "utilization_pct"], "loading_pct");
    if (loadingPct !== null && loadingPct < 0) {
      anomalies.push({ level: "warn", code: "loading-invalid", message: `支路 #${i + 1} 的 loading_pct 为负值（${previewRaw(loadingPct)}），按缺失处理。` });
      loadingPct = null;
    }
    const pFromMw = readField(["p_from_mw", "pf_mw", "p_from", "p_ij_mw"], "p_from_mw");
    const qFromMvar = readField(["q_from_mvar", "qf_mvar", "q_from", "q_ij_mvar"], "q_from_mvar");
    const pToMw = readField(["p_to_mw", "pt_mw", "p_to", "p_ji_mw"], "p_to_mw");
    const qToMvar = readField(["q_to_mvar", "qt_mvar", "q_to", "q_ji_mvar"], "q_to_mvar");
    const givenLossMw = readField(["loss_mw", "p_loss_mw", "losses_mw", "ploss_mw"], "loss_mw");
    const givenLossMvar = readField(["loss_mvar", "q_loss_mvar", "losses_mvar"], "loss_mvar");

    const sFromMva = pFromMw === null && qFromMvar === null ? null : Math.hypot(pFromMw ?? 0, qFromMvar ?? 0);
    const sToMva = pToMw === null && qToMvar === null ? null : Math.hypot(pToMw ?? 0, qToMvar ?? 0);
    let loadingSource: LoadingSource = "none";
    if (loadingPct !== null) {
      loadingSource = "given";
    } else {
      const sMax = Math.max(sFromMva ?? 0, sToMva ?? 0);
      const hasS = sFromMva !== null || sToMva !== null;
      if (ratingMva !== null && hasS) {
        loadingPct = (sMax / ratingMva) * 100;
        loadingSource = "computed";
      }
    }
    const lossMw = givenLossMw ?? (pFromMw !== null && pToMw !== null ? pFromMw + pToMw : null);
    const lossMvar = givenLossMvar ?? (qFromMvar !== null && qToMvar !== null ? qFromMvar + qToMvar : null);

    const fromBus = busByKey.get(fromKey)!;
    const toBus = busByKey.get(toKey)!;
    fromBus.degree += 1;
    toBus.degree += 1;

    const branch: Branch = {
      index: i,
      key: `edge-${i}`,
      fromKey,
      toKey,
      fromId: fromBus.id,
      toId: toBus.id,
      fromLabel: fromBus.name,
      toLabel: toBus.name,
      r,
      x,
      b,
      ratingMva,
      loadingPct,
      loadingSource,
      loadingState: classifyLoading(loadingPct, limits),
      pFromMw,
      qFromMvar,
      pToMw,
      qToMvar,
      sFromMva,
      sToMva,
      lossMw,
      lossMvar,
      invalidFields,
    };
    branches.push(branch);
    branchByIndex.set(i, branch);
  }

  const isolatedBusKeys: string[] = [];
  if (buses.length > 1) {
    for (const bus of buses) {
      if (bus.degree === 0) {
        bus.isolated = true;
        isolatedBusKeys.push(bus.key);
        anomalies.push({
          level: "warn",
          code: "isolated-bus",
          message: `节点 "${truncateText(bus.id, 30)}"（${truncateText(bus.name, 30)}）没有任何支路连接（孤立节点）。`,
        });
      }
    }
  }

  if (branches.length === 0 && input.rawBranches.length === 0) {
    anomalies.push({ level: "info", code: "no-branches", message: "输入未提供支路（branches），仅绘制节点。" });
  }

  let vMinPu: number | null = null;
  let vMaxPu: number | null = null;
  let vMinBusKey: string | null = null;
  let vMaxBusKey: string | null = null;
  for (const bus of buses) {
    if (bus.vmPu === null) continue;
    if (vMinPu === null || bus.vmPu < vMinPu) {
      vMinPu = bus.vmPu;
      vMinBusKey = bus.key;
    }
    if (vMaxPu === null || bus.vmPu > vMaxPu) {
      vMaxPu = bus.vmPu;
      vMaxBusKey = bus.key;
    }
  }
  const lowVoltageKeys = buses.filter((bus) => bus.voltageState === "low").map((bus) => bus.key);
  const highVoltageKeys = buses.filter((bus) => bus.voltageState === "high").map((bus) => bus.key);
  const flaggedBusKeys = buses
    .filter((bus) => bus.hasExplicitViolationFlag && bus.voltageState !== "low" && bus.voltageState !== "high")
    .map((bus) => bus.key);
  const violationBusKeys = buses
    .filter((bus) => bus.voltageState === "low" || bus.voltageState === "high" || bus.hasExplicitViolationFlag)
    .map((bus) => bus.key);
  const overloadBranchIndices = branches.filter((branch) => branch.loadingState === "overload").map((branch) => branch.index);
  const warnBranchIndices = branches.filter((branch) => branch.loadingState === "warn").map((branch) => branch.index);

  const sumOptional = (values: (number | null)[]): number | null => {
    let any = false;
    let total = 0;
    for (const value of values) {
      if (value !== null) {
        any = true;
        total += value;
      }
    }
    return any ? total : null;
  };
  const derived: DerivedSummary = {
    busCount: buses.length,
    branchCount: branches.length,
    loadMw: sumOptional(buses.map((bus) => bus.pdMw)),
    loadMvar: sumOptional(buses.map((bus) => bus.qdMvar)),
    genMw: sumOptional(buses.map((bus) => bus.pGenMw)),
    genMvar: sumOptional(buses.map((bus) => bus.qGenMvar)),
    lossMw: sumOptional(branches.map((branch) => branch.lossMw)),
    lossMvar: sumOptional(branches.map((branch) => branch.lossMvar)),
    vMinPu,
    vMaxPu,
    vMinBusKey,
    vMaxBusKey,
    lowVoltageKeys,
    highVoltageKeys,
    flaggedBusKeys,
    violationBusKeys,
    overloadBranchIndices,
    warnBranchIndices,
    isolatedBusKeys,
  };

  const declared = readDeclaredSummary(root, anomalies);

  const checkMismatch = (label: string, declaredValue: number | null, derivedValue: number | null, tolerance: number, unit: string) => {
    if (declaredValue === null || derivedValue === null) return;
    const tol = Math.max(tolerance, Math.abs(declaredValue) * 0.005);
    if (Math.abs(declaredValue - derivedValue) > tol) {
      anomalies.push({
        level: "warn",
        code: "summary-mismatch",
        message: `summary 中的 ${label}（${previewRaw(declaredValue)}${unit}）与逐项求和结果（${previewRaw(Number(derivedValue.toFixed(4)))}${unit}）不一致，界面以 summary 为准并同时列出推导值。`,
      });
    }
  };
  checkMismatch("total_load_mw", declared.totalLoadMw, derived.loadMw, 0.05, " MW");
  checkMismatch("total_load_mvar", declared.totalLoadMvar, derived.loadMvar, 0.05, " Mvar");
  checkMismatch("total_gen_mw", declared.totalGenMw, derived.genMw, 0.05, " MW");
  checkMismatch("total_gen_mvar", declared.totalGenMvar, derived.genMvar, 0.05, " Mvar");
  checkMismatch("loss_mw", declared.lossMw, derived.lossMw, 0.05, " MW");
  checkMismatch("loss_mvar", declared.lossMvar, derived.lossMvar, 0.05, " Mvar");
  checkMismatch("v_min_pu", declared.vMinPu, derived.vMinPu, 0.01, " pu");
  checkMismatch("v_max_pu", declared.vMaxPu, derived.vMaxPu, 0.01, " pu");
  const derivedViolationCount = violationBusKeys.length + overloadBranchIndices.length;
  if (declared.violationCount !== null && declared.violationCount !== derivedViolationCount) {
    anomalies.push({
      level: "warn",
      code: "summary-mismatch",
      message: `summary 中的 violation_count（${previewRaw(declared.violationCount)}）与逐项判定结果（${derivedViolationCount} = 电压/标记越限节点 ${violationBusKeys.length} + 过载支路 ${overloadBranchIndices.length}）不一致，界面以逐项判定为准。`,
    });
  }

  const layoutBusInputs: LayoutBusInput[] = buses.map((bus) => ({ key: bus.key, x: bus.x, y: bus.y, isSlack: bus.type === "slack" }));
  const layoutEdgeInputs: LayoutEdgeInput[] = branches.map((branch) => ({ fromKey: branch.fromKey, toKey: branch.toKey }));
  const layout = computeLayout(layoutBusInputs, layoutEdgeInputs);
  const geometry = buildGeometry(
    layout,
    buses.map((bus) => bus.key),
    branches.map((branch) => ({ index: branch.index, fromKey: branch.fromKey, toKey: branch.toKey })),
  );
  const anyCoord = buses.some((bus) => bus.x !== null || bus.y !== null);
  if (layout.mode === "auto") {
    if (layout.reason === "missing-coords") {
      anomalies.push({
        level: "info",
        code: "auto-layout",
        message: anyCoord
          ? "部分节点缺少 x/y 坐标，已改用稳定可重现的自动分层布局。"
          : "输入未提供节点 x/y 坐标，已使用稳定可重现的自动分层布局。",
      });
    } else if (layout.reason === "degenerate-coords") {
      anomalies.push({ level: "warn", code: "auto-layout", message: "所有节点坐标重合，已改用稳定可重现的自动分层布局。" });
    }
  }

  return {
    kind: "power-flow-result",
    fileName,
    ...(byteSize !== undefined ? { byteSize } : {}),
    truncated,
    schema: input.schema,
    schemaDeclared: input.schemaDeclared,
    title,
    caseName,
    baseMva: baseMva ?? DEFAULT_BASE_MVA,
    baseMvaDeclared,
    source,
    generatedAt,
    toolVersion,
    command,
    disclaimer,
    assumptions,
    limits,
    buses,
    busByKey,
    branches,
    branchByIndex,
    declared,
    derived,
    anomalies,
    layout,
    geometry,
  };
}

export function parseContent(text: string, meta: ParseMeta): ParsedContent {
  const fileName = meta.fileName;
  const byteSize = meta.byteSize;

  if (text.trim() === "") {
    return { kind: "empty", fileName, ...(byteSize !== undefined ? { byteSize } : {}) };
  }

  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      kind: "invalid-json",
      fileName,
      ...(byteSize !== undefined ? { byteSize } : {}),
      message,
      excerpt: boundedExcerpt(text, 600),
      truncated: meta.truncated === true,
    };
  }

  if (!isRecord(root)) {
    return {
      kind: "non-schema",
      fileName,
      ...(byteSize !== undefined ? { byteSize } : {}),
      reason: "not-object",
      valueType: jsonTypeOf(root),
      foundSchema: null,
      topKeys: [],
      keyCount: 0,
      excerpt: boundedJsonPreview(root, 800),
    };
  }

  const schemaHit = getAliased(root, ["schema", "$schema"]);
  const schemaRaw = schemaHit.present && typeof schemaHit.value === "string" ? schemaHit.value.trim() : "";
  const busesHit = getAliased(root, BUS_KEYS);
  const branchesHit = getAliased(root, BRANCH_KEYS);

  let schema: string;
  let schemaDeclared: boolean;
  if (schemaRaw !== "") {
    if (!isAcceptedSchema(schemaRaw)) {
      const keys = Object.keys(root);
      return {
        kind: "non-schema",
        fileName,
        ...(byteSize !== undefined ? { byteSize } : {}),
        reason: "schema-mismatch",
        valueType: "object",
        foundSchema: truncateText(schemaRaw, 120),
        topKeys: keys.slice(0, 30),
        keyCount: keys.length,
        excerpt: boundedJsonPreview(root),
      };
    }
    schema = EXPECTED_SCHEMA;
    schemaDeclared = true;
  } else {
    const looksLikePowerFlow =
      busesHit.present && Array.isArray(busesHit.value) && branchesHit.present && Array.isArray(branchesHit.value);
    if (!looksLikePowerFlow) {
      const keys = Object.keys(root);
      return {
        kind: "non-schema",
        fileName,
        ...(byteSize !== undefined ? { byteSize } : {}),
        reason: "missing-schema",
        valueType: "object",
        foundSchema: null,
        topKeys: keys.slice(0, 30),
        keyCount: keys.length,
        excerpt: boundedJsonPreview(root),
      };
    }
    schema = EXPECTED_SCHEMA;
    schemaDeclared = false;
  }

  const problems: string[] = [];
  if (!busesHit.present) problems.push("缺少 buses 数组（节点列表）。");
  else if (!Array.isArray(busesHit.value)) problems.push(`buses 应为数组（实际为 ${jsonTypeOf(busesHit.value)}）。`);
  else if (busesHit.value.length === 0) problems.push("buses 为空数组，没有可绘制的节点。");

  if (problems.length > 0) {
    return {
      kind: "incomplete",
      fileName,
      ...(byteSize !== undefined ? { byteSize } : {}),
      schema,
      problems,
      presentKeys: Object.keys(root).slice(0, 30),
    };
  }

  const rawBuses = busesHit.value as unknown[];
  let rawBranches: unknown[] = [];
  if (branchesHit.present && Array.isArray(branchesHit.value)) {
    rawBranches = branchesHit.value;
  }

  const result = buildResult({
    root,
    fileName,
    schema,
    schemaDeclared,
    rawBuses,
    rawBranches,
    ...(byteSize !== undefined ? { byteSize } : {}),
    truncated: meta.truncated === true,
  });

  if (result.kind === "power-flow-result" && !schemaDeclared) {
    result.anomalies.unshift({
      level: "warn",
      code: "missing-schema",
      message: `缺少 schema 字段，已按字段结构（buses + branches）识别为潮流结果；建议显式标注 "schema": "${EXPECTED_SCHEMA}"。`,
    });
  }
  if (result.kind === "power-flow-result") {
    if (branchesHit.present && !Array.isArray(branchesHit.value)) {
      result.anomalies.unshift({
        level: "warn",
        code: "branches-invalid",
        message: `branches 应为数组（实际为 ${jsonTypeOf(branchesHit.value)}），已按 0 条支路处理。`,
      });
    }
    if (meta.truncated) {
      result.anomalies.unshift({
        level: "warn",
        code: "read-truncated",
        message: "文件读取达到大小上限，内容可能被截断，以下结果仅基于已读取部分。",
      });
    }
  }
  return result;
}

export function busTypeLabel(type: BusType): string {
  switch (type) {
    case "slack":
      return "平衡节点（slack）";
    case "pv":
      return "PV 发电机节点";
    case "pq":
      return "PQ 负荷节点";
    case "isolated":
      return "孤立节点";
    default:
      return "未知类型";
  }
}

export function busTypeShortLabel(type: BusType): string {
  switch (type) {
    case "slack":
      return "平衡";
    case "pv":
      return "PV";
    case "pq":
      return "PQ";
    case "isolated":
      return "孤立";
    default:
      return "未知";
  }
}

export function describeBusState(bus: Bus): string {
  const parts = [voltageStateLabel(bus.voltageState)];
  if (bus.hasExplicitViolationFlag) parts.push("输入标记越限");
  if (bus.isolated) parts.push("孤立节点");
  return parts.join(" · ");
}

export function describeBranchState(branch: Branch): string {
  const parts = [loadingStateLabel(branch.loadingState)];
  if (branch.loadingSource === "computed") parts.push("载荷率由潮流/额定容量推算");
  else if (branch.loadingSource === "given") parts.push("载荷率为输入值");
  else parts.push("缺少载荷率与额定容量");
  return parts.join(" · ");
}
