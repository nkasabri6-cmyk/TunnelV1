"use client";
import { useEffect } from "react";
import { registerDevice } from "@/lib/actions/devices";

type Plugins = {
  PushNotifications?: {
    checkPermissions(): Promise<{ receive: string }>; requestPermissions(): Promise<{ receive: string }>; register(): Promise<void>;
    addListener(e: "registration", cb: (t: { value: string }) => void): Promise<unknown>;
    addListener(e: "pushNotificationActionPerformed", cb: (a: { notification: { data?: { link?: string } } }) => void): Promise<unknown>;
  };
};
type Cap = { isNativePlatform?: () => boolean; getPlatform?: () => string; Plugins?: Plugins };

/**
 * Inside the iOS/Android app (Capacitor): ask for notification permission once the person is signed in, save the
 * device token, and open the right page when a notification is tapped. In a normal browser this does nothing.
 */
export function NativeBridge({ signedIn }: { signedIn: boolean }) {
  useEffect(() => {
    const cap = (window as unknown as { Capacitor?: Cap }).Capacitor;
    const push = cap?.Plugins?.PushNotifications;
    if (!signedIn || !cap?.isNativePlatform?.() || !push) return;
    const platform = cap.getPlatform?.() === "ios" ? "ios" : "android";
    void (async () => {
      try {
        let perm = await push.checkPermissions();
        if (perm.receive === "prompt") perm = await push.requestPermissions();
        if (perm.receive !== "granted") return;
        await push.addListener("registration", (t) => { void registerDevice({ platform, token: t.value }); });
        await push.addListener("pushNotificationActionPerformed", (a) => {
          const link = a.notification.data?.link;
          if (link && link.startsWith("/")) window.location.assign(link);
        });
        await push.register(); // fails quietly until Firebase / APNs are configured
      } catch { /* no push service yet */ }
    })();
  }, [signedIn]);
  return null;
}
