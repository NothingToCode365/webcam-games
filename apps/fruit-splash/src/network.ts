/** True when `url` (absolute or relative to `origin`) stays on that origin. */
export function isSameOrigin(url: string, origin: string): boolean {
  try {
    return new URL(url, origin).origin === origin;
  } catch {
    return false;
  }
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

/**
 * Camera pixels and the pose model stay in the browser. MediaPipe's task
 * runtime also queues a usage POST to odml.pa.googleapis.com; refusing every
 * cross-origin fetch and XHR keeps that (and any CDN) from leaving the page.
 */
export function installSameOriginGuard(origin: string): void {
  const originalFetch = globalThis.fetch.bind(globalThis);
  globalThis.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = requestUrl(input);
    if (!isSameOrigin(url, origin)) {
      return Promise.reject(new TypeError(`Blocked cross-origin request: ${url}`));
    }
    return originalFetch(input, init);
  };

  if (typeof XMLHttpRequest === "undefined") return;

  const originalOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function open(
    this: XMLHttpRequest,
    method: string,
    url: string | URL,
    async?: boolean,
    username?: string | null,
    password?: string | null,
  ): void {
    if (!isSameOrigin(String(url), origin)) {
      throw new TypeError(`Blocked cross-origin request: ${String(url)}`);
    }
    originalOpen.call(this, method, url, async ?? true, username, password);
  };
}
