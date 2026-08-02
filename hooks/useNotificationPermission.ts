"use client";

import { useCallback, useEffect, useState } from "react";

export type NotifPermission = "default" | "granted" | "denied" | "unsupported";

export function useNotificationPermission() {
  const [permission, setPermission] = useState<NotifPermission>("default");

  useEffect(() => {
    // Reads an external system (the Notification API's permission state)
    // once on mount — not derivable during render.
    if (typeof window === "undefined" || !("Notification" in window)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPermission("unsupported");
      return;
    }
    setPermission(Notification.permission as NotifPermission);
  }, []);

  const request = useCallback(async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    try {
      const result = await Notification.requestPermission();
      setPermission(result as NotifPermission);
    } catch {
      // Some browsers reject if not called from a user gesture — the
      // button-driven callers here already satisfy that, but stay safe.
    }
  }, []);

  return { permission, request };
}
