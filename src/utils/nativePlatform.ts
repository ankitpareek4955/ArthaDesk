import { Capacitor } from "@capacitor/core";
import { Browser } from "@capacitor/browser";

const DEFAULT_NATIVE_API_BASE = "https://arthadesk.vercel.app";

/**
 * Returns true when running inside the Capacitor Android/iOS native shell.
 */
export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/**
 * Resolves the API base URL for serverless routes (`/api/chat`, `/api/proof`).
 * Web uses relative `""` so same-origin Vercel/Vite proxies work transparently.
 * Native APK resolves to the deployed Vercel backend (or `VITE_API_BASE_URL`).
 */
export function getServerApiBase(): string {
  if (!isNativeApp()) {
    return "";
  }
  const configured =
    typeof import.meta !== "undefined" &&
    typeof import.meta.env?.VITE_API_BASE_URL === "string"
      ? import.meta.env.VITE_API_BASE_URL.trim()
      : "";
  const base = configured || DEFAULT_NATIVE_API_BASE;
  return base.replace(/\/+$/, "");
}

/**
 * Opens an external URL in an in-app Chrome Custom Tab on Android (or new tab on web).
 */
export async function openExternalUrl(url: string): Promise<void> {
  if (!url) return;
  if (isNativeApp()) {
    try {
      await Browser.open({
        url,
        toolbarColor: "#080D16",
      });
      return;
    } catch {
      // Fallback to standard browser navigation if plugin fails
    }
  }
  if (typeof window !== "undefined") {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}
