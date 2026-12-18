// Only notifications; never intercept or cache app requests.
self.addEventListener("push", event => {
  let data = {};
  try { data = event.data?.json() || {}; } catch {}
  // Fixed same-origin route, not an arbitrary URL sent by a payload.
  event.waitUntil(self.registration.showNotification("The BLK Shelf", {
    body: "A Draft Shelf project you follow has a new update. Tap to view it.",
    icon: "/blk-shelf-home-icon-192.png",
    badge: "/blk-shelf-home-icon-192.png",
    tag: typeof data.tag === "string" ? data.tag.slice(0,100) : "draft-update",
    data: { url: "/?draftNotifications=1" }
  }));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil((async () => {
    const url = new URL("/?draftNotifications=1", self.location.origin).href;
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin !== self.location.origin) continue;
      try { await client.navigate(url); await client.focus(); return; } catch {}
    }
    await self.clients.openWindow(url);
  })());
});
