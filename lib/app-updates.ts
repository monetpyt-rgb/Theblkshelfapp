import { APP_RELEASE } from "./app-release";

export type UpdateStatus = "checking" | "current" | "available" | "offline" | "unavailable";

export function watchAppUpdates({ canRefresh, refreshContent, onAvailable = () => {}, onStatus = () => {} }: {
  canRefresh: () => boolean;
  refreshContent: () => void;
  onAvailable?: (version: string | null) => void;
  onStatus?: (status: UpdateStatus) => void;
}) {
  let stopped = false;
  let checking = false;
  let refreshPending = false;
  let manualPending = false;
  let pendingRelease: string | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let controller: AbortController | undefined;

  function scheduleRetry() {
    if (retryTimer || stopped || document.visibilityState !== "visible") return;
    retryTimer = setTimeout(() => {
      retryTimer = undefined;
      if (pendingRelease) applyUpdate();
      else if (refreshPending) refreshIfSafe();
    }, 1500);
  }

  function applyUpdate(force = false) {
    if (stopped || !pendingRelease || !navigator.onLine) return false;
    if (!force && (document.visibilityState !== "visible" || !canRefresh())) {
      scheduleRetry(); return false;
    }
    const destination = new URL(window.location.href);
    // If this exact release already failed to replace the old document, avoid
    // an automatic reload loop. The manual button can fetch a unique URL.
    if (!force && destination.searchParams.get("_app_release") === pendingRelease) return false;
    destination.searchParams.set("_app_release", pendingRelease);
    if (force) destination.searchParams.set("_app_reload", String(Date.now()));
    stopped = true;
    clearTimeout(retryTimer);
    window.location.replace(destination.href);
    return true;
  }

  function refreshIfSafe() {
    if (!refreshPending || stopped || document.visibilityState !== "visible" || !navigator.onLine) return;
    if (!canRefresh()) { scheduleRetry(); return; }
    refreshPending = false;
    refreshContent();
  }

  async function check(refresh = false, manual = false) {
    refreshPending ||= refresh;
    manualPending ||= manual;
    if (stopped) return;
    if (!navigator.onLine) {
      if (manualPending) { manualPending = false; onStatus("offline"); }
      return;
    }
    if (document.visibilityState !== "visible" && !manual) return;
    if (manual) onStatus("checking");
    if (checking) return;
    checking = true;
    controller = new AbortController();
    const timeout = setTimeout(() => controller?.abort(), 8000);
    try {
      // Discover releases even while a profile form is open. Only navigation
      // and data replacement need to wait for unsaved edits or an active save.
      const response = await fetch(`/api/app-version?check=${Date.now()}`, {
        cache: "no-store", signal: controller.signal,
      });
      if (!response.ok) throw new Error("Update check unavailable");
      const { version } = await response.json();
      if (stopped) return;
      if (typeof version !== "string" || !version || version === "development") throw new Error("Release unavailable");
      if (APP_RELEASE !== "development" && version !== APP_RELEASE) {
        if (pendingRelease !== version) { pendingRelease = version; onAvailable(version); }
        if (manualPending) onStatus("available");
        applyUpdate();
      } else {
        if (pendingRelease) { pendingRelease = null; onAvailable(null); }
        if (manualPending) onStatus("current");
        refreshIfSafe();
      }
    } catch {
      // Offline and failed checks keep the current app usable.
      if (!stopped && manualPending) onStatus("unavailable");
    } finally {
      manualPending = false;
      clearTimeout(timeout);
      checking = false;
    }
  }

  const resume = () => { void check(true); };
  const onVisible = () => { if (document.visibilityState === "visible") resume(); };
  // iOS may resume an installed web app without firing one particular event.
  // Cover focus, page restore and foreground polling as well as visibility.
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("pageshow", resume);
  window.addEventListener("focus", resume);
  window.addEventListener("online", resume);
  const poll = setInterval(() => { if (document.visibilityState === "visible") void check(); }, 30000);
  void check();

  function stop() {
    stopped = true;
    clearTimeout(retryTimer);
    clearInterval(poll);
    controller?.abort();
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("pageshow", resume);
    window.removeEventListener("focus", resume);
    window.removeEventListener("online", resume);
  }
  // Keep the original callable cleanup contract for clients built during rollout.
  return Object.assign(stop, {
    checkNow: () => check(false, true),
    applyUpdate: () => applyUpdate(true),
    stop,
  });
}
