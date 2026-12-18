import type { FileReference, RenderRequest, WidgetContext } from "@dp-bohrium/widget-sdk";
import type { ReadFn } from "./core/file-reader.ts";
import { readFileText } from "./core/file-reader.ts";
import type { Branch, Bus, ParsedContent } from "./core/model.ts";
import { isPowerFlowResult, parseContent } from "./core/model.ts";
import {
  renderBranchDetailHtml,
  renderBranchTooltipHtml,
  renderBusDetailHtml,
  renderLoadingHtml,
  renderNodeTooltipHtml,
  renderParsedHtml,
  renderReadErrorHtml,
  renderUnsupportedRequestHtml,
  safeColor,
  WIDGET_CSS,
} from "./core/render.ts";

const CHUNK_BYTES = 65536;
const MAX_BYTES = 4_000_000;
const RETRY_ATTEMPTS = 1;
const RETRY_DELAY_MS = 150;
const DETAIL_PLACEHOLDER =
  '<div class="pf-detail-empty">点击单线图中的节点或支路，这里会显示完整明细（电压、相角、注入功率、支路潮流、载荷率等）。</div>';

interface CacheEntry {
  key: string;
  parsed: ParsedContent;
}

type Hit =
  | { kind: "node"; key: string; bus: Bus; element: Element }
  | { kind: "edge"; index: number; branch: Branch; element: Element };

function activate(context: WidgetContext) {
  const style = document.createElement("style");
  style.textContent = WIDGET_CSS;
  document.head.append(style);
  context.subscriptions.add(() => style.remove());

  const root = document.createElement("div");
  root.className = "pf-root";
  document.body.replaceChildren(root);
  context.subscriptions.add(() => root.remove());

  let seq = 0;
  let resized = false;
  let currentRequest: RenderRequest | null = null;
  let cache: CacheEntry | null = null;
  let currentModel: ParsedContent | null = null;

  const paint = (html: string): void => {
    if (root.innerHTML !== html) root.innerHTML = html;
  };

  const applyTheme = (request: RenderRequest): void => {
    const tokens = request.context?.theme?.tokens;
    root.style.setProperty("--pf-bg", safeColor(tokens?.background, "#ffffff"));
    root.style.setProperty("--pf-fg", safeColor(tokens?.foreground, "#17212b"));
    root.style.setProperty("--pf-muted", safeColor(tokens?.muted, "#f3f5f8"));
    root.style.setProperty("--pf-muted-fg", safeColor(tokens?.mutedForeground, "#5b6673"));
    root.style.setProperty("--pf-border", safeColor(tokens?.border, "#dbe1e8"));
    root.style.setProperty("--pf-primary", safeColor(tokens?.primary, "#0b6bcb"));
    root.style.setProperty("--pf-danger", safeColor(tokens?.danger, "#c0392b"));
  };

  const makeReadFn = (file: FileReference): ReadFn => {
    return (input) =>
      context.files.read(
        {
          file,
          offset: input.offset,
          length: input.length,
          encoding: input.encoding,
          ...(input.expectedRevision !== undefined ? { expectedRevision: input.expectedRevision } : {}),
        },
        { signal: context.signal },
      );
  };

  const load = async (mySeq: number, file: FileReference, fileName: string, key: string): Promise<void> => {
    const sizeHint = typeof file.size === "number" && Number.isFinite(file.size) ? file.size : undefined;
    let outcome;
    try {
      outcome = await readFileText(makeReadFn(file), file, {
        chunkBytes: CHUNK_BYTES,
        maxBytes: MAX_BYTES,
        ...(sizeHint !== undefined ? { sizeHint } : {}),
        retryAttempts: RETRY_ATTEMPTS,
        retryDelayMs: RETRY_DELAY_MS,
      });
    } catch (error) {
      if (mySeq !== seq) return;
      currentModel = null;
      const message = error instanceof Error ? error.message : String(error);
      paint(renderReadErrorHtml({ fileName, reason: "exception", message, canRetry: true }));
      return;
    }
    if (mySeq !== seq) return;
    if (!outcome.ok) {
      currentModel = null;
      const canRetry =
        outcome.retryable || outcome.reason === "timeout" || outcome.reason === "internal-error" || outcome.reason === "exception";
      paint(
        renderReadErrorHtml({
          fileName,
          reason: outcome.reason,
          message: outcome.message,
          retryable: outcome.retryable,
          canRetry,
        }),
      );
      return;
    }
    const parsed = parseContent(outcome.text, {
      fileName,
      ...(sizeHint !== undefined ? { byteSize: sizeHint } : {}),
      truncated: outcome.truncated,
    });
    cache = { key, parsed };
    currentModel = parsed;
    paint(renderParsedHtml(parsed));
  };

  const handleRender = (request: RenderRequest): void => {
    applyTheme(request);
    if (!resized) {
      resized = true;
      try {
        context.resize(760, 660);
      } catch {
        // 旧 Host 或已填充布局的宿主可能不支持尺寸请求，忽略。
      }
    }
    currentRequest = request;
    const mySeq = ++seq;

    if (request.contribution !== "file-preview") {
      currentModel = null;
      paint(renderUnsupportedRequestHtml("当前内容类型不是 file-preview，无法按文件预览渲染。"));
      return;
    }
    const content = request.content;
    const file: FileReference | undefined = content && typeof content === "object" ? content.file : undefined;
    if (!file || typeof file.id !== "string" || file.kind !== "file") {
      currentModel = null;
      paint(renderUnsupportedRequestHtml("预览请求缺少有效的文件引用（file）。"));
      return;
    }
    const fileName = typeof file.name === "string" && file.name !== "" ? file.name : "未命名.json";

    if (request.state === "loading") {
      paint(renderLoadingHtml(fileName));
      return;
    }
    if (request.state === "error") {
      currentModel = null;
      paint(renderReadErrorHtml({ fileName, reason: "render-state-error" }));
      return;
    }

    const key = [
      file.id,
      typeof file.revision === "string" ? file.revision : "",
      typeof file.size === "number" ? String(file.size) : "",
      String(request.revision ?? ""),
      request.state ?? "",
    ].join("|");
    if (cache && cache.key === key) {
      currentModel = cache.parsed;
      paint(renderParsedHtml(cache.parsed));
      return;
    }

    currentModel = null;
    paint(renderLoadingHtml(fileName));
    void load(mySeq, file, fileName, key);
  };

  const hitFromEvent = (event: Event): Hit | null => {
    if (!currentModel || !isPowerFlowResult(currentModel)) return null;
    const target = event.target as Element | null;
    if (!target || typeof target.closest !== "function") return null;
    const nodeEl = target.closest("[data-pf-node]");
    if (nodeEl) {
      const key = nodeEl.getAttribute("data-pf-node");
      if (key === null) return null;
      const bus = currentModel.busByKey.get(key);
      return bus ? { kind: "node", key, bus, element: nodeEl } : null;
    }
    const edgeEl = target.closest("[data-pf-edge]");
    if (edgeEl) {
      const raw = edgeEl.getAttribute("data-pf-edge");
      if (raw === null) return null;
      const index = Number(raw);
      if (!Number.isInteger(index)) return null;
      const branch = currentModel.branchByIndex.get(index);
      return branch ? { kind: "edge", index, branch, element: edgeEl } : null;
    }
    return null;
  };

  const showTooltip = (event: Event, model: ParsedContent, hit: Hit): void => {
    if (!isPowerFlowResult(model)) return;
    const wrap = root.querySelector(".pf-graph-wrap") as HTMLElement | null;
    const tip = root.querySelector("#pf-tooltip") as HTMLElement | null;
    if (!wrap || !tip) return;
    tip.innerHTML = hit.kind === "node" ? renderNodeTooltipHtml(model, hit.bus) : renderBranchTooltipHtml(model, hit.branch);
    tip.style.display = "block";
    const rect = wrap.getBoundingClientRect();
    const mouse = event as MouseEvent;
    const clientX = typeof mouse.clientX === "number" ? mouse.clientX : rect.left + 12;
    const clientY = typeof mouse.clientY === "number" ? mouse.clientY : rect.top + 12;
    let x = clientX - rect.left + 14 + wrap.scrollLeft;
    const y = clientY - rect.top + 14 + wrap.scrollTop;
    const maxX = wrap.clientWidth - tip.offsetWidth - 6 + wrap.scrollLeft;
    if (x > maxX) x = Math.max(4, clientX - rect.left - tip.offsetWidth - 14 + wrap.scrollLeft);
    tip.style.left = `${Math.max(4, Math.round(x))}px`;
    tip.style.top = `${Math.max(4, Math.round(y))}px`;
  };

  const hideTooltip = (): void => {
    const tip = root.querySelector("#pf-tooltip") as HTMLElement | null;
    if (tip) tip.style.display = "none";
  };

  const clearSelection = (): void => {
    for (const el of root.querySelectorAll(".is-selected")) el.classList.remove("is-selected");
    const detail = root.querySelector("#pf-detail") as HTMLElement | null;
    if (detail) detail.innerHTML = DETAIL_PLACEHOLDER;
  };

  const onClick = (event: Event): void => {
    const target = event.target as Element | null;
    if (!target || typeof target.closest !== "function") return;
    const trigger = target.closest("[data-pf-action]");
    if (trigger && trigger.getAttribute("data-pf-action") === "retry" && currentRequest) {
      cache = null;
      handleRender(currentRequest);
      return;
    }
    const model = currentModel;
    if (!model || !isPowerFlowResult(model)) return;
    const hit = hitFromEvent(event);
    if (!hit) {
      if (target.closest(".pf-graph-wrap")) clearSelection();
      return;
    }
    const detail = root.querySelector("#pf-detail") as HTMLElement | null;
    if (detail) {
      detail.innerHTML = hit.kind === "node" ? renderBusDetailHtml(model, hit.bus) : renderBranchDetailHtml(model, hit.branch);
    }
    for (const el of root.querySelectorAll(".is-selected")) el.classList.remove("is-selected");
    if (hit.kind === "node") {
      hit.element.classList.add("is-selected");
    } else {
      for (const el of root.querySelectorAll(`[data-pf-edge="${hit.index}"]`)) el.classList.add("is-selected");
    }
    hideTooltip();
  };

  const onMouseOver = (event: Event): void => {
    const model = currentModel;
    if (!model) return;
    const hit = hitFromEvent(event);
    if (!hit) return;
    showTooltip(event, model, hit);
  };

  const onMouseMove = (event: Event): void => {
    const model = currentModel;
    if (!model) return;
    const hit = hitFromEvent(event);
    if (!hit) return;
    showTooltip(event, model, hit);
  };

  const onMouseOut = (event: Event): void => {
    const target = event.target as Element | null;
    if (!target || typeof target.closest !== "function") return;
    const hitEl = target.closest("[data-pf-node],[data-pf-edge]");
    if (!hitEl) return;
    const related = (event as MouseEvent).relatedTarget as Node | null;
    if (related && hitEl.contains(related)) return;
    hideTooltip();
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === "Escape") {
      hideTooltip();
      clearSelection();
    }
  };

  root.addEventListener("click", onClick);
  root.addEventListener("mouseover", onMouseOver);
  root.addEventListener("mousemove", onMouseMove);
  root.addEventListener("mouseout", onMouseOut);
  window.addEventListener("keydown", onKeyDown);
  context.subscriptions.add(() => root.removeEventListener("click", onClick));
  context.subscriptions.add(() => root.removeEventListener("mouseover", onMouseOver));
  context.subscriptions.add(() => root.removeEventListener("mousemove", onMouseMove));
  context.subscriptions.add(() => root.removeEventListener("mouseout", onMouseOut));
  context.subscriptions.add(() => window.removeEventListener("keydown", onKeyDown));
  context.subscriptions.add(() => {
    seq += 1;
  });

  context.render((request) => {
    handleRender(request);
  });
}

export { activate };
