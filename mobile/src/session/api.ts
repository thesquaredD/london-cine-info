import { AccountError } from "@readograph/core/account";

export type AccountRequestOptions = { signal?: AbortSignal };
/** Callers discard cancelled/obsolete resource work without displaying a failure. */
export class AccountRequestCancelled extends Error {
  constructor() {
    super("Account request cancelled.");
    this.name = "AbortError";
  }
}
export type AnalyticsHeaders = () => { "X-Analytics-Enabled": "0" | "1" };

export type AccountApi = <T>(
  path: string,
  method?: string,
  body?: unknown,
  session?: string | null,
  options?: AccountRequestOptions,
) => Promise<T>;

/** Native requests use bearer auth only. Public writes still need the service's Origin. */
export function createAccountApi(
  origin: string,
  fetcher: typeof fetch = fetch,
  analyticsHeaders: AnalyticsHeaders = () => ({ "X-Analytics-Enabled": "0" }),
): AccountApi {
  return async <T>(
    path: string,
    method = "GET",
    body?: unknown,
    session?: string | null,
    options?: AccountRequestOptions,
  ) => {
    if (options?.signal?.aborted) throw new AccountRequestCancelled();
    const controller = new AbortController();
    const cancel = () => controller.abort();
    options?.signal?.addEventListener("abort", cancel, { once: true });
    const timeout = setTimeout(() => controller.abort(), 20000);
    let response: Response;
    let data: Record<string, unknown>;
    try {
      response = await fetcher(new URL(path, origin).href, {
        method,
        signal: controller.signal,
        credentials: "omit",
        redirect: "error",
        headers: {
          ...analyticsHeaders(),
          ...(session ? { Authorization: `Bearer ${session}` } : { Origin: origin }),
          ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      try {
        data = await response.json();
        if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error();
      } catch {
        throw new AccountError(
          "The account service returned an unexpected response. Please try again later.",
          response.status,
        );
      }
    } catch (error) {
      if (options?.signal?.aborted) throw new AccountRequestCancelled();
      if (error instanceof AccountError) throw error;
      throw new AccountError(
        "We could not reach the account service. Check your connection and try again.",
      );
    } finally {
      clearTimeout(timeout);
      options?.signal?.removeEventListener("abort", cancel);
    }
    if (options?.signal?.aborted) throw new AccountRequestCancelled();
    if (!response.ok) {
      const retry = response.headers.get("Retry-After");
      const retryAt = retry
        ? /^\d+$/.test(retry)
          ? Date.now() / 1000 + Number(retry)
          : Date.parse(retry) / 1000
        : null;
      throw new AccountError(
        response.status === 401
          ? "Your session has expired. Please sign in again."
          : typeof data.error === "string"
            ? data.error
            : "The request failed. Please try again later.",
        response.status,
        retryAt && Number.isFinite(retryAt) ? retryAt : null,
      );
    }
    return data as T;
  };
}
