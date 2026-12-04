/**
 * The view's side of MCP Apps (SEP-1865, the `io.modelcontextprotocol/ui`
 * extension): JSON-RPC 2.0 over `postMessage` with the host that framed
 * it. The spec says a view needs no SDK to speak it, and this one doesn't:
 * the SDK's View class with its schemas is about 540 KB, and the whole
 * view is served in every `resources/read`. web/tests/mcp-app-view.test.ts
 * holds this to the SDK's own host bridge (`AppBridge`), so the two agree
 * on the wire.
 */

/** The MCP Apps revision this view speaks. */
export const protocolVersion = "2026-01-26";

/** A JSON-RPC error, as a host answers a request it refuses. */
export class HostError extends Error {
  readonly code: number;
  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}

/** What a host may say about itself and the frame (McpUiHostContext). */
export interface HostContext {
  readonly theme?: "light" | "dark";
  readonly displayMode?: string;
  readonly availableDisplayModes?: ReadonlyArray<string>;
  readonly containerDimensions?: {
    readonly height?: number;
    readonly maxHeight?: number;
  };
  readonly platform?: "web" | "desktop" | "mobile";
  /** The reader's zone, as IANA names it ("America/New_York"). */
  readonly timeZone?: string;
  /** What the reader points with. */
  readonly deviceCapabilities?: {
    readonly touch?: boolean;
    readonly hover?: boolean;
  };
  /** How far, in CSS pixels, each edge of the frame is covered by the device. */
  readonly safeAreaInsets?: {
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
    readonly left: number;
  };
}

/** What a host can do for the view (McpUiHostCapabilities), as far as it's read. */
/** The kinds of content a host takes in a request, as it says them. */
export interface Modalities {
  readonly text?: object;
}

export interface HostCapabilities {
  readonly openLinks?: object;
  readonly serverTools?: object;
  readonly updateModelContext?: Modalities;
  readonly message?: Modalities;
  readonly downloadFile?: object;
}

/** The host's answer to `ui/initialize`. */
export interface Initialized {
  readonly hostCapabilities?: HostCapabilities;
  readonly hostContext?: HostContext;
}

type Params = Record<string, unknown>;

interface Message {
  readonly jsonrpc?: unknown;
  readonly id?: unknown;
  readonly method?: unknown;
  readonly params?: unknown;
  readonly result?: unknown;
  readonly error?: { readonly code?: unknown; readonly message?: unknown };
}

export interface Bridge {
  /**
   * Sends a request and resolves with its result, or rejects with a
   * HostError; once `signal` aborts, cancels it and rejects with an Error
   * whose cause is the signal's reason.
   */
  readonly request: (
    method: string,
    params: Params,
    signal?: AbortSignal,
  ) => Promise<unknown>;
  readonly notify: (method: string, params: Params) => void;
  /** Handles the host's notification `method`; the last handler set wins. */
  readonly on: (method: string, handler: (params: Params) => void) => void;
}

/**
 * Connects to `host`, the window that framed the view. Only its messages
 * are read: anything else posted to the view is ignored.
 */
export function connect(host: Window = window.parent): Bridge {
  let nextId = 1;
  const pending = new Map<
    number,
    { resolve: (result: unknown) => void; reject: (error: Error) => void }
  >();
  const handlers = new Map<string, (params: Params) => void>();
  const post = (message: Params) => host.postMessage(message, "*");

  window.addEventListener("message", (event: MessageEvent<unknown>) => {
    if (event.source !== host) return;
    const message = event.data as Message | null;
    if (message === null || typeof message !== "object") return;
    if (message.jsonrpc !== "2.0") return;
    const params =
      message.params !== null && typeof message.params === "object"
        ? (message.params as Params)
        : {};
    const { id, method } = message;
    if (typeof method === "string") {
      if (typeof id === "number" || typeof id === "string") {
        // A request from the host: teardown and ping are answered at once,
        // as the view keeps nothing a teardown could lose.
        if (method === "ui/resource-teardown" || method === "ping") {
          post({ jsonrpc: "2.0", id, result: {} });
        } else {
          post({
            jsonrpc: "2.0",
            id,
            error: { code: -32601, message: `${method} is not supported` },
          });
        }
        return;
      }
      handlers.get(method)?.(params);
      return;
    }
    if (typeof id !== "number") return;
    const waiting = pending.get(id);
    if (waiting === undefined) return;
    pending.delete(id);
    if (message.error !== undefined) {
      waiting.reject(
        new HostError(
          typeof message.error.code === "number" ? message.error.code : -32000,
          typeof message.error.message === "string"
            ? message.error.message
            : "The host refused the request",
        ),
      );
    } else {
      waiting.resolve(message.result);
    }
  });

  return {
    request: (method, params, signal) =>
      new Promise((resolve, reject) => {
        // What a cancelled request rejects with: an Error, with the
        // signal's reason as its cause.
        const cancelled = (): Error =>
          new Error("The reader moved on", { cause: signal?.reason });
        if (signal?.aborted === true) {
          reject(cancelled());
          return;
        }
        const id = nextId++;
        // A request the view stops wanting is cancelled as MCP cancels any
        // (`notifications/cancelled`): the host may stop its work, and an
        // answer that comes anyway is dropped.
        const cancel = (): void => {
          if (!pending.delete(id)) return;
          post({
            jsonrpc: "2.0",
            method: "notifications/cancelled",
            params: { requestId: id, reason: "The reader moved on" },
          });
          reject(cancelled());
        };
        signal?.addEventListener("abort", cancel, { once: true });
        const done = (): void => signal?.removeEventListener("abort", cancel);
        pending.set(id, {
          resolve: (result) => {
            done();
            resolve(result);
          },
          reject: (error) => {
            done();
            reject(error);
          },
        });
        post({ jsonrpc: "2.0", id, method, params });
      }),
    notify: (method, params) => post({ jsonrpc: "2.0", method, params }),
    on: (method, handler) => {
      handlers.set(method, handler);
    },
  };
}
