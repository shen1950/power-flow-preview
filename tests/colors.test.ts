import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyLoading,
  classifyVoltage,
  DEFAULT_LIMITS,
  inkColorForRgb,
  LOADING_COLORS,
  loadingColor,
  loadingStateLabel,
  loadingStrokeWidth,
  luminanceOfRgb,
  UNKNOWN_VOLTAGE_COLOR,
  voltageColor,
  voltageGradientStops,
  voltageInkColor,
  voltageLegendTicks,
  voltageRgb,
  voltageStateLabel,
  VOLTAGE_DOMAIN,
  VOLTAGE_STOPS,
} from "../src/core/colors.ts";

test("classifyVoltage 按默认阈值 0.90/1.10 判定越限边界", () => {
  assert.equal(classifyVoltage(0.8999), "low");
  assert.equal(classifyVoltage(0.9), "ok");
  assert.equal(classifyVoltage(1.0), "ok");
  assert.equal(classifyVoltage(1.1), "ok");
  assert.equal(classifyVoltage(1.1001), "high");
  assert.equal(classifyVoltage(0.861), "low");
  assert.equal(classifyVoltage(1.118), "high");
  assert.equal(classifyVoltage(null), "unknown");
  assert.equal(classifyVoltage(undefined), "unknown");
  assert.equal(classifyVoltage(NaN), "unknown");
});

test("classifyVoltage 支持自定义阈值", () => {
  const limits = { ...DEFAULT_LIMITS, vMinPu: 0.95, vMaxPu: 1.05 };
  assert.equal(classifyVoltage(0.94, limits), "low");
  assert.equal(classifyVoltage(1.06, limits), "high");
  assert.equal(classifyVoltage(1.0, limits), "ok");
});

test("classifyLoading 按默认阈值 80/100 判定", () => {
  assert.equal(classifyLoading(-1), "ok");
  assert.equal(classifyLoading(80), "ok");
  assert.equal(classifyLoading(80.1), "warn");
  assert.equal(classifyLoading(100), "warn");
  assert.equal(classifyLoading(100.1), "overload");
  assert.equal(classifyLoading(null), "unknown");
  assert.equal(classifyLoading(undefined), "unknown");
  assert.equal(classifyLoading(NaN), "unknown");
  assert.equal(classifyLoading(95, { ...DEFAULT_LIMITS, loadingWarnPct: 90 }), "warn");
  assert.equal(classifyLoading(91, { ...DEFAULT_LIMITS, loadingOverPct: 90, loadingWarnPct: 70 }), "overload");
});

test("voltageRgb 在色带端点插值并截断越界值", () => {
  assert.deepEqual(voltageRgb(0.85), VOLTAGE_STOPS[0].rgb);
  assert.deepEqual(voltageRgb(0.5), VOLTAGE_STOPS[0].rgb);
  assert.deepEqual(voltageRgb(1.0), [34, 197, 94]);
  assert.deepEqual(voltageRgb(1.15), VOLTAGE_STOPS[VOLTAGE_STOPS.length - 1].rgb);
  assert.deepEqual(voltageRgb(2.0), VOLTAGE_STOPS[VOLTAGE_STOPS.length - 1].rgb);
  assert.equal(voltageRgb(null), null);
  assert.equal(voltageRgb(NaN), null);
  const mid = voltageRgb(0.925);
  assert.ok(mid !== null);
  assert.equal(mid.length, 3);
});

test("voltageColor 输出十六进制颜色，未知电压为灰色", () => {
  assert.equal(voltageColor(1.0), "#22c55e");
  assert.equal(voltageColor(0.85), "#1d4ed8");
  assert.equal(voltageColor(1.15), "#dc2626");
  assert.match(voltageColor(0.988), /^#[0-9a-f]{6}$/);
  assert.equal(voltageColor(null), UNKNOWN_VOLTAGE_COLOR);
  assert.equal(voltageColor(NaN), UNKNOWN_VOLTAGE_COLOR);
});

test("节点符号对比度根据填充色亮度切换黑白", () => {
  assert.equal(voltageInkColor(1.0), "#111827");
  assert.equal(voltageInkColor(0.85), "#ffffff");
  assert.equal(voltageInkColor(null), "#ffffff");
  assert.equal(inkColorForRgb([255, 255, 255]), "#111827");
  assert.equal(inkColorForRgb([0, 0, 0]), "#ffffff");
  assert.ok(luminanceOfRgb([255, 255, 255]) > luminanceOfRgb([0, 0, 0]));
});

test("loadingColor 与线宽随载荷率分档增大", () => {
  assert.equal(loadingColor(20), LOADING_COLORS.ok);
  assert.equal(loadingColor(90), LOADING_COLORS.warn);
  assert.equal(loadingColor(120), LOADING_COLORS.overload);
  assert.equal(loadingColor(null), LOADING_COLORS.unknown);
  assert.equal(loadingStrokeWidth(null), 1.6);
  assert.equal(loadingStrokeWidth(0), 1.6);
  assert.equal(loadingStrokeWidth(50), 2.8);
  assert.equal(loadingStrokeWidth(100), 4);
  assert.equal(loadingStrokeWidth(200), 5.2);
  assert.ok(loadingStrokeWidth(50) > loadingStrokeWidth(20));
  assert.ok(loadingStrokeWidth(120) > loadingStrokeWidth(95));
});

test("图例刻度与渐变色标偏移与域 0.85–1.15 一致", () => {
  assert.equal(VOLTAGE_DOMAIN.min, 0.85);
  assert.equal(VOLTAGE_DOMAIN.max, 1.15);
  assert.equal(voltageGradientStops().length, VOLTAGE_STOPS.length);
  assert.equal(voltageGradientStops()[0].offsetPct, 0);
  assert.equal(voltageGradientStops()[voltageGradientStops().length - 1].offsetPct, 100);
  const ticks = voltageLegendTicks();
  assert.equal(ticks.length, 7);
  assert.equal(ticks[0].label, "0.85");
  assert.equal(ticks[3].label, "1.00");
  assert.equal(ticks[6].label, "1.15");
  assert.equal(ticks[3].offsetPct, 50);
});

test("状态文案覆盖所有枚举", () => {
  assert.equal(voltageStateLabel("low"), "电压偏低（越限）");
  assert.equal(voltageStateLabel("high"), "电压偏高（越限）");
  assert.equal(voltageStateLabel("ok"), "电压正常");
  assert.equal(voltageStateLabel("unknown"), "电压未知");
  assert.equal(loadingStateLabel("overload"), "过载");
  assert.equal(loadingStateLabel("warn"), "偏高");
  assert.equal(loadingStateLabel("ok"), "正常");
  assert.equal(loadingStateLabel("unknown"), "未知");
});
