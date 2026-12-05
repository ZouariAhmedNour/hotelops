// src/features/services/utils/media.ts
import { api } from "../api/http";

function getServerOrigin(): string {
  const base = api.defaults.baseURL ?? "";
  const origin = base.replace(/\/api\/?$/, "");
  return origin;
}

export function resolvePhotoUrl(path: string | null | undefined): string | undefined {
  if (!path) return undefined;
  if (path.startsWith("http")) return path;
  const url = `${getServerOrigin()}${path}`;
  return url;
}