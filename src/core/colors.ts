export interface LimitThresholds {
  vMinPu: number;
  vMaxPu: number;
  loadingWarnPct: number;
  loadingOverPct: number;
}

export const DEFAULT_LIMITS: LimitThresholds = {
  vMinPu: 0.9,
  vMaxPu: 1.1,
  loadingWarnPct: 80,
  loadingOverPct: 100,
};

export type ValueState = "ok" | "low" | "high" | "warn" | "overload" | "unknown";
export type VoltageState = "ok" | "low" | "high" | "unknown";
export type LoadingState = "ok" | "warn" | "overload" | "unknown";

export interface VoltageStop {
  value: number;
  color: string;
  rgb: readonly [number, number, number];
}

export const VOLTAGE_DOMAIN = { min: 0.85, max: 1.15 } as const;

export const VOLTAGE_STOPS: readonly VoltageStop[] = [
  { value: 0.85, color: "#1d4ed8", rgb: [29, 78, 216] },
  { value: 0.9, color: "#3b82f6", rgb: [59, 130, 246] },
  { value: 0.95, color: "#06b6d4", rgb: [6, 182, 212] },
  { value: 1.0, color: "#22c55e", rgb: [34, 197, 94] },
  { value: 1.05, color: "#eab308", rgb: [234, 179, 8] },
  { value: 1.1, color: "#f97316", rgb: [249, 115, 22] },
  { value: 1.15, color: "#dc2626", rgb: [220, 38, 38] },
];

export const UNKNOWN_VOLTAGE_COLOR = "#9ca3af";
export const LOADING_COLORS: Record<"ok" | "warn" | "overload" | "unknown", string> = {
  ok: "#16a34a",
  warn: "#d97706",
  overload: "#dc2626",
  unknown: "#6b7280",
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function classifyVoltage(vmPu: number | null | undefined, limits: LimitThresholds = DEFAULT_LIMITS): VoltageState {
  if (typeof vmPu !== "number" || !Number.isFinite(vmPu)) return "unknown";
  if (vmPu < limits.vMinPu) return "low";
  if (vmPu > limits.vMaxPu) return "high";
  return "ok";
}

export function classifyLoading(pct: number | null | undefined, limits: LimitThresholds = DEFAULT_LIMITS): LoadingState {
  if (typeof pct !== "number" || !Number.isFinite(pct)) return "unknown";
  if (pct > limits.loadingOverPct) return "overload";
  if (pct > limits.loadingWarnPct) return "warn";
  return "ok";
}

export function voltageRgb(vmPu: number | null | undefined): readonly [number, number, number] | null {
  if (typeof vmPu !== "number" || !Number.isFinite(vmPu)) return null;
  const first = VOLTAGE_STOPS[0];
  const last = VOLTAGE_STOPS[VOLTAGE_STOPS.length - 1];
  if (vmPu <= first.value) return first.rgb;
  if (vmPu >= last.value) return last.rgb;
  for (let i = 0; i < VOLTAGE_STOPS.length - 1; i += 1) {
    const a = VOLTAGE_STOPS[i];
    const b = VOLTAGE_STOPS[i + 1];
    if (vmPu >= a.value && vmPu <= b.value) {
      const t = (vmPu - a.value) / (b.value - a.value);
      return [
        Math.round(a.rgb[0] + (b.rgb[0] - a.rgb[0]) * t),
        Math.round(a.rgb[1] + (b.rgb[1] - a.rgb[1]) * t),
        Math.round(a.rgb[2] + (b.rgb[2] - a.rgb[2]) * t),
      ];
    }
  }
  return last.rgb;
}

export function rgbToHex(rgb: readonly [number, number, number]): string {
  return `#${rgb.map((c) => clamp(Math.round(c), 0, 255).toString(16).padStart(2, "0")).join("")}`;
}

export function luminanceOfRgb(rgb: readonly [number, number, number]): number {
  const linear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(rgb[0]) + 0.7152 * linear(rgb[1]) + 0.0722 * linear(rgb[2]);
}

export function voltageColor(vmPu: number | null | undefined): string {
  const rgb = voltageRgb(vmPu);
  return rgb === null ? UNKNOWN_VOLTAGE_COLOR : rgbToHex(rgb);
}

export function inkColorForRgb(rgb: readonly [number, number, number] | null): string {
  if (rgb === null) return "#ffffff";
  return luminanceOfRgb(rgb) > 0.3 ? "#111827" : "#ffffff";
}

export function voltageInkColor(vmPu: number | null | undefined): string {
  return inkColorForRgb(voltageRgb(vmPu));
}

export function loadingColor(pct: number | null | undefined, limits: LimitThresholds = DEFAULT_LIMITS): string {
  return LOADING_COLORS[classifyLoading(pct, limits)];
}

export function loadingStrokeWidth(pct: number | null | undefined): number {
  if (typeof pct !== "number" || !Number.isFinite(pct)) return 1.6;
  const width = 1.6 + (2.4 * clamp(pct, 0, 150)) / 100;
  return Math.round(width * 100) / 100;
}

export function voltageStateLabel(state: VoltageState): string {
  switch (state) {
    case "low":
      return "电压偏低（越限）";
    case "high":
      return "电压偏高（越限）";
    case "ok":
      return "电压正常";
    default:
      return "电压未知";
  }
}

export function loadingStateLabel(state: LoadingState): string {
  switch (state) {
    case "overload":
      return "过载";
    case "warn":
      return "偏高";
    case "ok":
      return "正常";
    default:
      return "未知";
  }
}

export interface GradientStopOffset {
  offsetPct: number;
  color: string;
  value: number;
}

export function voltageGradientStops(): GradientStopOffset[] {
  const span = VOLTAGE_DOMAIN.max - VOLTAGE_DOMAIN.min;
  return VOLTAGE_STOPS.map((stop) => ({
    offsetPct: Math.round(((stop.value - VOLTAGE_DOMAIN.min) / span) * 1000) / 10,
    color: stop.color,
    value: stop.value,
  }));
}

export interface LegendTick {
  value: number;
  offsetPct: number;
  label: string;
}

export function voltageLegendTicks(limits: LimitThresholds = DEFAULT_LIMITS): LegendTick[] {
  const values = [0.85, 0.9, 0.95, 1.0, 1.05, 1.1, 1.15];
  const span = VOLTAGE_DOMAIN.max - VOLTAGE_DOMAIN.min;
  const result: LegendTick[] = values.map((value) => ({
    value,
    offsetPct: Math.round(((value - VOLTAGE_DOMAIN.min) / span) * 1000) / 10,
    label: value.toFixed(2),
  }));
  return result;
}
