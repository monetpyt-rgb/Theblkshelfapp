// Only notifications; never intercept or cache app requests.
self.addEventListener("install",event=>event.waitUntil(self.skipWaiting()));
self.addEventListener("activate",event=>event.waitUntil(self.clients.claim()));
self.addEventListener("push", event => {
  let data = {};
  try { data = event.data?.json() || {}; } catch {}
  const care = data.kind === "shelfling-care";
  // Fixed same-origin route, not an arbitrary URL sent by a payload.
  event.waitUntil(self.registration.showNotification("The BLK Shelf", {
    body: care ? "Time to care for your Shelfling! Tap to open My Shelf." : "A Draft Shelf project you follow has a new update. Tap to view it.",
    icon: "/blk-shelf-home-icon-192.png",
    badge: "/blk-shelf-home-icon-192.png",
    tag: typeof data.tag === "string" ? data.tag.slice(0,100) : "draft-update",
    data: { care }
  }));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil((async () => {
    const url = new URL(event.notification.data?.care ? "/?shelflingReminder=1" : "/?draftNotifications=1", self.location.origin).href;
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin !== self.location.origin) continue;
      try { await client.navigate(url); await client.focus(); return; } catch {}
    }
    await self.clients.openWindow(url);
  })());
});
