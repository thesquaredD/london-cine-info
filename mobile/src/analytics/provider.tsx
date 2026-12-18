import { useEffect, useSyncExternalStore } from "react";
import { useSession } from "@/session/provider";
import { analytics, consent } from "./instance";
import type { ConsentState } from "./consent";

/**
 * Loads the stored analytics choice once and keeps the analytics identity in step with the
 * session: a new authentication generation (sign-in, sign-out, another account, expiry)
 * starts a new anonymous ID. Renders nothing.
 */
export function AnalyticsSession() {
  const { user, authGeneration } = useSession();
  const userId = user?.id ?? null;
  useEffect(() => {
    void consent.load();
  }, []);
  useEffect(() => {
    analytics.setAccount(userId ? `${authGeneration}` : null);
  }, [userId, authGeneration]);
  return null;
}

export function useConsent(): ConsentState {
  return useSyncExternalStore(consent.subscribe, consent.getState);
}
