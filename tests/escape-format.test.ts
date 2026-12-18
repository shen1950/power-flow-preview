import test from "node:test";
import assert from "node:assert/strict";
import { escapeHtml } from "../src/core/escape.ts";
import {
  fixedNumber,
  fmtBytes,
  fmtDeg,
  fmtPct,
  fmtPu,
  fmtUnit,
  isPresent,
  toFiniteNumber,
  trimNumber,
  truncateText,
} from "../src/core/format.ts";

test("escapeHtml 转义全部 HTML 关键字符", () => {
  assert.equal(escapeHtml(`<script>alert("x&'y")</script>`), "&lt;script&gt;alert(&quot;x&amp;&#39;y&quot;)&lt;/script&gt;");
  assert.equal(escapeHtml("<img src=x onerror=alert(1)>"), "&lt;img src=x onerror=alert(1)&gt;");
  assert.equal(escapeHtml(null), "");
  assert.equal(escapeHtml(undefined), "");
  assert.equal(escapeHtml(42), "42");
});

test("toFiniteNumber 只接受有限数字与数字字符串", () => {
  assert.equal(toFiniteNumber(1.5), 1.5);
  assert.equal(toFiniteNumber(0), 0);
  assert.equal(toFiniteNumber(-3), -3);
  assert.equal(toFiniteNumber(" 1.25 "), 1.25);
  assert.equal(toFiniteNumber("1e-3"), 0.001);
  assert.equal(toFiniteNumber(".5"), 0.5);
  assert.equal(toFiniteNumber("+8"), 8);
  assert.equal(toFiniteNumber(NaN), undefined);
  assert.equal(toFiniteNumber(Infinity), undefined);
  assert.equal(toFiniteNumber(-Infinity), undefined);
  assert.equal(toFiniteNumber("NaN"), undefined);
  assert.equal(toFiniteNumber("Infinity"), undefined);
  assert.equal(toFiniteNumber("0x10"), undefined);
  assert.equal(toFiniteNumber("1,234"), undefined);
  assert.equal(toFiniteNumber(""), undefined);
  assert.equal(toFiniteNumber("   "), undefined);
  assert.equal(toFiniteNumber(null), undefined);
  assert.equal(toFiniteNumber(undefined), undefined);
  assert.equal(toFiniteNumber(true), undefined);
  assert.equal(toFiniteNumber({}), undefined);
});

test("isPresent 区分缺失、null 与空白字符串", () => {
  assert.equal(isPresent(0), true);
  assert.equal(isPresent(false), true);
  assert.equal(isPresent("x"), true);
  assert.equal(isPresent(null), false);
  assert.equal(isPresent(undefined), false);
  assert.equal(isPresent("   "), false);
});

test("trimNumber 与 fixedNumber 处理舍入、负零与非有限值", () => {
  assert.equal(trimNumber(1.23456, 2), "1.23");
  assert.equal(trimNumber(1.235, 2), "1.24");
  assert.equal(trimNumber(-0.0001, 2), "0");
  assert.equal(trimNumber(0, 4), "0");
  assert.equal(trimNumber(NaN, 2), "—");
  assert.equal(trimNumber(Infinity, 2), "—");
  assert.equal(fixedNumber(1.2, 3), "1.200");
  assert.equal(fixedNumber(-0.5, 2), "-0.50");
  assert.equal(fixedNumber(Infinity, 2), "—");
});

test("单位格式化处理缺失与非有限值", () => {
  assert.equal(fmtPu(1.005, 3), "1.005 pu");
  assert.equal(fmtPu(null), "—");
  assert.equal(fmtPu(NaN), "—");
  assert.equal(fmtDeg(0, 2), "0°");
  assert.equal(fmtDeg(-0.001, 2), "0°");
  assert.equal(fmtDeg(-1.8, 2), "-1.80°");
  assert.equal(fmtDeg(undefined), "—");
  assert.equal(fmtUnit(12.345, "MW", 2), "12.35 MW");
  assert.equal(fmtUnit(null, "MW"), "—");
  assert.equal(fmtPct(54.24, 1), "54.2%");
  assert.equal(fmtPct(null), "—");
});

test("fmtBytes 与 truncateText", () => {
  assert.equal(fmtBytes(512), "512 B");
  assert.equal(fmtBytes(2048), "2.0 KiB");
  assert.equal(fmtBytes(1024 * 1024 * 2), "2.00 MiB");
  assert.equal(fmtBytes(null), "");
  assert.equal(truncateText("abcdef", 4), "abc…");
  assert.equal(truncateText("abc", 4), "abc");
});
