import test from "node:test";
import assert from "node:assert/strict";
import { readFileText, type FileReadInputLike, type FileReadResultLike, type ReadFn } from "../src/core/file-reader.ts";

function bytesOf(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

test("分块 base64 读取能拼接多字节 UTF-8 字符", async () => {
  const text = "潮流结果⚡单线图".repeat(240);
  const bytes = bytesOf(text);
  const calls: FileReadInputLike[] = [];
  const read: ReadFn = async (input) => {
    calls.push(input);
    const slice = bytes.subarray(input.offset, input.offset + input.length);
    const next = input.offset + slice.length;
    return {
      ok: true,
      data: {
        content: Buffer.from(slice).toString("base64"),
        encoding: "base64",
        offset: input.offset,
        bytesRead: slice.length,
        nextOffset: next,
        eof: next >= bytes.length,
      },
    };
  };
  const outcome = await readFileText(read, { id: "f1", kind: "file", size: bytes.length }, { chunkBytes: 1024, maxBytes: 1_000_000 });
  assert.equal(outcome.ok, true);
  if (!outcome.ok) return;
  assert.equal(outcome.text, text);
  assert.equal(outcome.truncated, false);
  assert.ok(outcome.chunks > 2);
  assert.equal(calls[0].encoding, "base64");
  assert.equal(calls[1].offset, 1024);
});

test("旧 Host 单次 utf8 响应按整份文件兼容", async () => {
  const text = "{\"schema\":\"power-flow-result/v1\"}";
  let calls = 0;
  const read: ReadFn = async () => {
    calls += 1;
    return { ok: true, data: { content: text, encoding: "utf8" } };
  };
  const outcome = await readFileText(read, { id: "f2", kind: "file" });
  assert.equal(outcome.ok, true);
  if (!outcome.ok) return;
  assert.equal(outcome.text, text);
  assert.equal(outcome.chunks, 1);
  assert.equal(calls, 1);
});

test("首块遇到 resource-limit 时自动减半块长", async () => {
  const text = "x".repeat(3000);
  const bytes = bytesOf(text);
  const lengths: number[] = [];
  const read: ReadFn = async (input) => {
    lengths.push(input.length);
    if (input.length > 2048) return { ok: false, reason: "resource-limit", message: "too large", retryable: false };
    const slice = bytes.subarray(input.offset, input.offset + input.length);
    const next = input.offset + slice.length;
    return {
      ok: true,
      data: {
        content: Buffer.from(slice).toString("base64"),
        encoding: "base64",
        bytesRead: slice.length,
        nextOffset: next,
        eof: next >= bytes.length,
      },
    };
  };
  const outcome = await readFileText(read, { id: "f3", kind: "file" }, { chunkBytes: 4096, maxBytes: 100_000 });
  assert.equal(outcome.ok, true);
  if (!outcome.ok) return;
  assert.equal(outcome.text, text);
  assert.equal(lengths[0], 4096);
  assert.equal(lengths[1], 2048);
});

test("可重试失败自动重试一次并成功", async () => {
  let calls = 0;
  let retried = 0;
  const read: ReadFn = async () => {
    calls += 1;
    if (calls === 1) return { ok: false, reason: "timeout", message: "slow", retryable: true };
    return { ok: true, data: { content: "ok", encoding: "utf8" } };
  };
  const outcome = await readFileText(read, { id: "f4", kind: "file" }, { retryAttempts: 1, retryDelayMs: 0, onRetry: () => (retried += 1) });
  assert.equal(outcome.ok, true);
  if (!outcome.ok) return;
  assert.equal(outcome.text, "ok");
  assert.equal(calls, 2);
  assert.equal(retried, 1);
});

test("permission-denied 不重试", async () => {
  let calls = 0;
  const read: ReadFn = async () => {
    calls += 1;
    return { ok: false, reason: "permission-denied", message: "denied", retryable: true };
  };
  const outcome = await readFileText(read, { id: "f5", kind: "file" }, { retryAttempts: 3, retryDelayMs: 0 });
  assert.equal(outcome.ok, false);
  if (outcome.ok) return;
  assert.equal(outcome.reason, "permission-denied");
  assert.equal(calls, 1);
});

test("不断抛出异常时重试后返回 exception", async () => {
  let calls = 0;
  const read: ReadFn = async () => {
    calls += 1;
    throw new Error("boom");
  };
  const outcome = await readFileText(read, { id: "f6", kind: "file" }, { retryAttempts: 1, retryDelayMs: 0 });
  assert.equal(outcome.ok, false);
  if (outcome.ok) return;
  assert.equal(outcome.reason, "exception");
  assert.equal(outcome.retryable, true);
  assert.equal(outcome.message, "boom");
  assert.equal(calls, 2);
});

test("文件超过 maxBytes 时只嗅探首块并标记截断", async () => {
  const calls: FileReadInputLike[] = [];
  const read: ReadFn = async (input) => {
    calls.push(input);
    const payload = Buffer.alloc(input.length, 65).toString("base64");
    return { ok: true, data: { content: payload, encoding: "base64", bytesRead: input.length, nextOffset: input.offset + input.length, eof: false } };
  };
  const outcome = await readFileText(read, { id: "f7", kind: "file", size: 50_000_000 }, { chunkBytes: 4096, maxBytes: 1_000_000 });
  assert.equal(outcome.ok, true);
  if (!outcome.ok) return;
  assert.equal(outcome.truncated, true);
  assert.equal(outcome.chunks, 1);
  assert.equal(calls.length, 1);
  assert.ok(outcome.bytes <= 4096);
});

test("多块累计超过 maxBytes 时截断", async () => {
  const total = 10_000;
  const read: ReadFn = async (input) => {
    const remaining = Math.max(0, total - input.offset);
    const len = Math.min(input.length, remaining);
    if (len === 0) return { ok: true, data: { content: "", encoding: "base64", bytesRead: 0, nextOffset: input.offset, eof: true } };
    const payload = Buffer.alloc(len, 97).toString("base64");
    return { ok: true, data: { content: payload, encoding: "base64", bytesRead: len, nextOffset: input.offset + len, eof: input.offset + len >= total } };
  };
  const outcome = await readFileText(read, { id: "f8", kind: "file" }, { chunkBytes: 1024, maxBytes: 2048 });
  assert.equal(outcome.ok, true);
  if (!outcome.ok) return;
  assert.equal(outcome.truncated, true);
  assert.equal(outcome.bytes, 2048);
  assert.equal(outcome.chunks, 2);
  assert.equal(outcome.text.length, 2048);
});

test("首块返回的 revision 作为后续块的 expectedRevision", async () => {
  const calls: FileReadInputLike[] = [];
  const read: ReadFn = async (input) => {
    calls.push(input);
    if (input.offset === 0) {
      const payload = Buffer.alloc(input.length, 97).toString("base64");
      return { ok: true, data: { content: payload, encoding: "base64", bytesRead: input.length, nextOffset: input.length, eof: false, revision: "rev-7" } };
    }
    return { ok: true, data: { content: "", encoding: "base64", bytesRead: 0, nextOffset: input.offset, eof: true, revision: "rev-7" } };
  };
  const outcome = await readFileText(read, { id: "f9", kind: "file", revision: "rev-0" }, { chunkBytes: 1024, maxBytes: 4096 });
  assert.equal(outcome.ok, true);
  assert.equal(calls[0].expectedRevision, "rev-0");
  assert.equal(calls[1].expectedRevision, "rev-7");
});

test("非法 base64 返回 invalid-encoding 且不重试", async () => {
  let calls = 0;
  const read: ReadFn = async () => {
    calls += 1;
    return { ok: true, data: { content: "!!!not-base64!!!", encoding: "base64" } } as FileReadResultLike;
  };
  const outcome = await readFileText(read, { id: "f10", kind: "file" }, { retryAttempts: 2, retryDelayMs: 0 });
  assert.equal(outcome.ok, false);
  if (outcome.ok) return;
  assert.equal(outcome.reason, "invalid-encoding");
  assert.equal(calls, 1);
});
