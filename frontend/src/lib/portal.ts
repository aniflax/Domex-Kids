import { mediaUrl } from "./strapi";

const STRAPI_URL = import.meta.env.VITE_STRAPI_URL;
const WORKER_API_URL = import.meta.env.VITE_WORKER_API_URL || "https://domex-kids-api.domexkidss.workers.dev";

export type AppRole = "customer" | "pending_staff" | "staff" | "admin" | "blocked";

export type PortalUser = {
  id: number;
  documentId: string;
  email: string;
  username: string;
  fullName: string | null;
  phone: string | null;
  picture: string | null;
  appRole: AppRole;
};

let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

// Use Worker API in production, proxy in development
const API_BASE = typeof window === "undefined"
  ? `${STRAPI_URL}/api`
  : (import.meta.env.PROD ? `${WORKER_API_URL}/api` : "/api/portal");

export async function portalRequest<T = any>(
  path: string,
  options: { method?: string; body?: any } = {},
): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: options.method ?? "GET",
    headers: {
      "Content-Type": "application/json",
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const raw = data?.error;
    const message =
      typeof raw === "string" ? raw : (raw?.message ?? `Request failed (${res.status})`);
    const err = new Error(message) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export const portalGet = <T = any>(path: string) => portalRequest<T>(path);
export const portalPost = <T = any>(path: string, body?: any) =>
  portalRequest<T>(path, { method: "POST", body });
export const portalPatch = <T = any>(path: string, body?: any) =>
  portalRequest<T>(path, { method: "PATCH", body });
export const portalDelete = <T = any>(path: string) => portalRequest<T>(path, { method: "DELETE" });

export async function portalUpload<T = any>(path: string, file: File): Promise<T> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: {
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    },
    body: form,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const raw = data?.error;
    const message =
      typeof raw === "string" ? raw : (raw?.message ?? `Upload failed (${res.status})`);
    const err = new Error(message) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export { mediaUrl };
export { STRAPI_URL };

export function formatPrice(price: number | null) {
  if (price === null || price === undefined) return "";
  return `₹${Number(price).toLocaleString("en-IN")}`;
}
