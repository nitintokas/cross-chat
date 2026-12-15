export class ApiError extends Error {
  status: number;
  fieldErrors: Record<string, string>;

  constructor(status: number, message: string, fieldErrors: Record<string, string> = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

type ValidationIssue = { loc?: (string | number)[]; msg?: string; type?: string };

function cleanMessage(issue: ValidationIssue): string {
  const msg = (issue.msg ?? "Invalid value").replace(/^Value error, /, "");
  if (issue.type === "string_pattern_mismatch") return "Use 3 to 32 letters, numbers, or underscores";
  return msg;
}

function parseError(status: number, body: unknown, fallback: string): ApiError {
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (typeof detail === "string") return new ApiError(status, detail);
  if (Array.isArray(detail)) {
    const fieldErrors: Record<string, string> = {};
    const sentences: string[] = [];
    for (const issue of detail as ValidationIssue[]) {
      const field = String(issue.loc?.[issue.loc.length - 1] ?? "value");
      const message = cleanMessage(issue);
      fieldErrors[field] ??= message;
      sentences.push(`${field}: ${message}`);
    }
    return new ApiError(status, sentences.join(". "), fieldErrors);
  }
  return new ApiError(status, fallback || "Something went wrong");
}

/** Calls the API through the same-origin /api proxy. Throws ApiError on any failure. */
export async function api<T = void>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
    });
  } catch {
    throw new ApiError(0, "Cannot reach the server. Check your connection and try again.");
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) throw parseError(response.status, data, response.statusText);
  return data as T;
}

export const apiGet = <T,>(path: string) => api<T>("GET", path);
export const apiPost = <T = void,>(path: string, body?: unknown) => api<T>("POST", path, body);
export const apiPatch = <T,>(path: string, body: unknown) => api<T>("PATCH", path, body);
