import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const source=readFileSync(new URL("../app/page.tsx",import.meta.url),"utf8");
const css=readFileSync(new URL("../app/globals.css",import.meta.url),"utf8");

test("home masthead renders both lines in the existing header, not the search section",()=>{
 const home=source.slice(source.indexOf("function homeScreen()"),source.indexOf("function discoverScreen("));
 const header=source.slice(source.indexOf('<header className={onHome?'),source.indexOf("</header>",source.indexOf('<header className={onHome?')));
 assert.ok(header.includes("Where Black indie stories get found."));
 assert.ok(header.includes("Black indie books, curated by mood"));
 assert.ok(header.includes("app-update-check")&&header.includes("NotificationInbox"));
 assert.ok(!home.includes("Where Black indie stories get found.")&&!home.includes("Black indie books, curated by mood"));
 assert.ok(home.indexOf('className="hero-search"')<home.indexOf('className="discover-more-button"'));
 assert.ok(home.indexOf('className="hero-stats"')<home.indexOf("Weekly rankings"));
 assert.match(css,/\.app-home-frame \.home-trending\s*\{\s*padding-top:\s*\.9rem/);
});
test("home accessibility options are below content; other screens retain settings near the header",()=>{
 const start=source.indexOf('  const onHome = view === "home";');
 const main=source.slice(start,source.indexOf('<nav className="bottom-nav"',start));
 assert.ok(main.includes('href="#accessibility-settings"'));
 assert.ok(main.indexOf('{!onHome && <AccessibilitySettings key="accessibility-settings" />}')<main.indexOf('id="app-content"'));
 assert.ok(main.indexOf('{onHome && <AccessibilitySettings key="accessibility-settings" />}')>main.indexOf('id="app-content"'));
 assert.ok(source.includes('<summary id="accessibility-settings">'));
 assert.match(css,/\.app-home-header[\s\S]*?\.home-brand-copy h1/);
});
