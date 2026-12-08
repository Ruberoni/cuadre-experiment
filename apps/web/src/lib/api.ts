import type {
  ApiError,
  CreateProductRequest,
  CurrentUser,
  ListProductsResponse,
  ProductResponse,
  UpdateProductRequest,
} from "@cuadre/contracts";

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;
  readonly issues: readonly { field: string; code: string }[] | undefined;

  constructor(status: number, code: string, issues?: readonly { field: string; code: string }[]) {
    super(code);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
    this.issues = issues;
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiRequestError(0, "NETWORK_ERROR");
  }

  if (!response.ok) {
    let payload: ApiError | null = null;
    try {
      payload = (await response.json()) as ApiError;
    } catch {
      payload = null;
    }
    const code =
      payload?.error ??
      (response.status === 401
        ? "UNAUTHORIZED"
        : response.status === 403
          ? "FORBIDDEN"
          : "UNKNOWN_ERROR");
    throw new ApiRequestError(response.status, code, payload?.issues);
  }

  return (await response.json()) as T;
}

export async function signInWithEmail(email: string, password: string): Promise<void> {
  let response: Response;
  try {
    response = await fetch("/api/auth/sign-in/email", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
  } catch {
    throw new ApiRequestError(0, "NETWORK_ERROR");
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 400) {
      throw new ApiRequestError(response.status, "INVALID_CREDENTIALS");
    }
    throw new ApiRequestError(response.status, "UNKNOWN_ERROR");
  }
}

export async function signOutSession(): Promise<void> {
  await fetch("/api/auth/sign-out", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
}

export async function fetchCurrentUser(): Promise<CurrentUser | null> {
  try {
    const data = await requestJson<{ user: CurrentUser }>("/api/me");
    return data.user;
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 401) {
      return null;
    }
    throw error;
  }
}

export async function fetchProducts(search?: string): Promise<ListProductsResponse> {
  const params = new URLSearchParams();
  if (search && search.trim().length > 0) {
    params.set("search", search.trim());
  }
  const qs = params.toString();
  return requestJson<ListProductsResponse>(qs ? `/api/products?${qs}` : "/api/products");
}

export async function createProductApi(input: CreateProductRequest): Promise<ProductResponse> {
  return requestJson<ProductResponse>("/api/products", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updateProductApi(
  id: string,
  input: UpdateProductRequest,
): Promise<ProductResponse> {
  return requestJson<ProductResponse>(`/api/products/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}
