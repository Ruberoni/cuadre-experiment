import type {
  ApiError,
  CreateGoodsReceiptRequest,
  CreatePartnerRequest,
  CreateProductRequest,
  CreatePurchaseOrderRequest,
  CurrentUser,
  ExchangeRateResponse,
  GoodsReceiptResponse,
  KardexResponse,
  ListExchangeRatesResponse,
  ListGoodsReceiptsResponse,
  ListPartnersResponse,
  ListProductsResponse,
  ListPurchaseOrdersResponse,
  ListStockBalancesResponse,
  PartnerResponse,
  PartnerType,
  ProductResponse,
  PurchaseOrderResponse,
  RecordExchangeRateRequest,
  UpdateExchangeRateRequest,
  UpdateGoodsReceiptRequest,
  UpdatePartnerRequest,
  UpdateProductRequest,
  UpdatePurchaseOrderRequest,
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

// Auth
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

// Products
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

// Exchange Rates
export async function fetchExchangeRates(): Promise<ListExchangeRatesResponse> {
  return requestJson<ListExchangeRatesResponse>("/api/exchange-rates");
}

export async function recordExchangeRateApi(
  input: RecordExchangeRateRequest,
): Promise<ExchangeRateResponse> {
  return requestJson<ExchangeRateResponse>("/api/exchange-rates", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updateExchangeRateApi(
  id: string,
  input: UpdateExchangeRateRequest,
): Promise<ExchangeRateResponse> {
  return requestJson<ExchangeRateResponse>(`/api/exchange-rates/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

// Partners
export async function fetchPartners(filters?: {
  search?: string;
  type?: PartnerType;
}): Promise<ListPartnersResponse> {
  const params = new URLSearchParams();
  if (filters?.search && filters.search.trim().length > 0) {
    params.set("search", filters.search.trim());
  }
  if (filters?.type) {
    params.set("type", filters.type);
  }
  const qs = params.toString();
  return requestJson<ListPartnersResponse>(qs ? `/api/partners?${qs}` : "/api/partners");
}

export async function createPartnerApi(input: CreatePartnerRequest): Promise<PartnerResponse> {
  return requestJson<PartnerResponse>("/api/partners", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updatePartnerApi(
  id: string,
  input: UpdatePartnerRequest,
): Promise<PartnerResponse> {
  return requestJson<PartnerResponse>(`/api/partners/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

// Inventory
export async function fetchStockBalances(): Promise<ListStockBalancesResponse> {
  return requestJson<ListStockBalancesResponse>("/api/inventory/balances");
}

export async function fetchProductKardex(productId: string): Promise<KardexResponse> {
  return requestJson<KardexResponse>(`/api/inventory/kardex/${productId}`);
}

// Purchase Orders
export async function fetchPurchaseOrders(): Promise<ListPurchaseOrdersResponse> {
  return requestJson<ListPurchaseOrdersResponse>("/api/purchase-orders");
}

export async function createPurchaseOrderApi(
  input: CreatePurchaseOrderRequest,
): Promise<PurchaseOrderResponse> {
  return requestJson<PurchaseOrderResponse>("/api/purchase-orders", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updatePurchaseOrderApi(
  id: string,
  input: UpdatePurchaseOrderRequest,
): Promise<PurchaseOrderResponse> {
  return requestJson<PurchaseOrderResponse>(`/api/purchase-orders/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export async function deletePurchaseOrderApi(id: string): Promise<{ deleted: true }> {
  return requestJson<{ deleted: true }>(`/api/purchase-orders/${id}`, {
    method: "DELETE",
  });
}

export async function issuePurchaseOrderApi(id: string): Promise<PurchaseOrderResponse> {
  return requestJson<PurchaseOrderResponse>(`/api/purchase-orders/${id}/issue`, {
    method: "POST",
  });
}

// Goods Receipts
export async function fetchGoodsReceipts(): Promise<ListGoodsReceiptsResponse> {
  return requestJson<ListGoodsReceiptsResponse>("/api/goods-receipts");
}

export async function createGoodsReceiptApi(
  input: CreateGoodsReceiptRequest,
): Promise<GoodsReceiptResponse> {
  return requestJson<GoodsReceiptResponse>("/api/goods-receipts", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updateGoodsReceiptApi(
  id: string,
  input: UpdateGoodsReceiptRequest,
): Promise<GoodsReceiptResponse> {
  return requestJson<GoodsReceiptResponse>(`/api/goods-receipts/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export async function deleteGoodsReceiptApi(id: string): Promise<{ deleted: true }> {
  return requestJson<{ deleted: true }>(`/api/goods-receipts/${id}`, {
    method: "DELETE",
  });
}

export async function issueGoodsReceiptApi(id: string): Promise<GoodsReceiptResponse> {
  return requestJson<GoodsReceiptResponse>(`/api/goods-receipts/${id}/issue`, {
    method: "POST",
  });
}
