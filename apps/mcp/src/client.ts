/** Error returned by the Vidar API, with the parsed body kept for relaying. */
export class VidarApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: unknown
  ) {
    super(`Vidar API ${status}`);
    this.name = "VidarApiError";
  }
}

export type QueryValue = string | number | boolean | undefined;

/**
 * Thin HTTP client for the Vidar API. Authentication is a long-lived API token
 * (scopes enforced server-side); callers get the parsed JSON or a VidarApiError.
 */
export class VidarClient {
  private readonly baseUrl: string;

  constructor(
    baseUrl: string,
    private readonly token: string,
    private readonly fetchImpl: typeof fetch = fetch
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  async get<T>(path: string, query: Record<string, QueryValue> = {}): Promise<T> {
    return this.request<T>("GET", path, { query });
  }

  async post<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>("POST", path, { body });
  }

  async request<T>(
    method: "GET" | "POST",
    path: string,
    options: { query?: Record<string, QueryValue>; body?: unknown } = {}
  ): Promise<T> {
    const url = new URL(`${this.baseUrl}${path}`);
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }

    const response = await this.fetchImpl(url, {
      method,
      headers: {
        authorization: `Bearer ${this.token}`,
        ...(options.body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });

    const text = await response.text();
    const parsed = text.length > 0 ? safeJson(text) : null;
    if (!response.ok) throw new VidarApiError(response.status, parsed);
    return parsed as T;
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
