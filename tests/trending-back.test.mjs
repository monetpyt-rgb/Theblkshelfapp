import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import vm from "node:vm";

const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
function run(start, end, value, context) {
  const offset = page.indexOf(start);
  const last = page.indexOf(end, offset);
  assert.ok(offset >= 0 && last > offset);
  return vm.runInNewContext(stripTypeScriptTypes(page.slice(offset, last)) + "\n" + value, context);
}

test("See all uses only the newest week, including books after the first 500", async () => {
  const rows = Array.from({length: 517}, (_, i) => ({ Book_ID: String(i + 1), Rank: i + 1 }));
  const books = rows.map(row => ({id: row.Book_ID}));
  books.push({id:"not-ranked"});
  const ranges = [];
  const {latestRankings,matchRankings} = run("async function fetchPaged", "function dateValue",
    "({ latestRankings, matchRankings })", {
      SUPABASE_URL:"https://test.invalid", SUPABASE_ANON_KEY:"test",
      async fetch(url, {headers}) {
        const params = new URL(url).searchParams;
        if (params.get("select")==="Week_Key") {
          assert.equal(params.get("order"),"Week_Key.desc");
          return Response.json([{Week_Key:"2026-12-14"}]);
        }
        assert.equal(params.get("Week_Key"),"eq.2026-12-14");
        assert.equal(params.get("order"),"Rank.asc,Book_ID.asc");
        ranges.push(headers.Range);
        const [a,b] = headers.Range.split("-").map(Number);
        return Response.json(rows.slice(a, b+1));
      }
    });
  const ranked = matchRankings([...(await latestRankings()), rows[0], {Book_ID:"deleted",Rank:518}], books);
  assert.deepEqual(ranges, ["0-499","500-999"]);
  assert.equal(ranked.length, 517);
  assert.equal(ranked.at(-1).book.id, "517");
  assert.match(page, /title="Trending now" action=\{\{ label: "See all", onClick: \(\) => setView\("trending"\)/);
  assert.match(page, /full \? rankedBooks : rankedBooks\.slice\(0, 10\)/);
  assert.match(page, /case "trending": return trendingScreen\(\)/);
  assert.match(page, /function trendingScreen\(\)[^]*?renderTrending\(true\)/);
});

// Lightweight hook harness: local navigation only, no React or network needed.
function trail(href="https://test.invalid/") {
  const stack = [{}], hooks = [];
  const scrollRow = {scrollLeft:0}, sheet = {scrollTop:0};
  let next = 0, listener, pos = 0, mounted = false;
  const location = new URL(href);
  const window = {
    crypto: {randomUUID:()=>"session"}, location, scrollY:0,
    scrollTo({top}) { this.scrollY = top; },
    addEventListener(name, cb) { if (name==="popstate") listener=cb; },
    history: {
      get state() { return stack[pos].state; },
      replaceState(state, _, url) {
        if (url) location.href = new URL(url, location).href;
        stack[pos] = {state, url:location.href};
      },
      pushState(state, _, url) {
        stack.splice(++pos);
        this.replaceState(state, _, url);
      },
      back() {
        location.href=stack[--pos].url;
        listener({state:this.state});
      }
    }
  };
  const useTrail = run("function useReadingTrail", "function connectReaderLinks", "useReadingTrail", {
    window, document:{querySelector:()=>sheet, querySelectorAll:()=>[scrollRow]},
    useRef(value) { return hooks[next++] ??= {current:value}; },
    useState(value) {
      const i=next++;
      hooks[i] ??= value;
      return [hooks[i], v => { hooks[i]=v; }];
    },
    useEffect(cb) { if (!mounted) cb(); },
    useLayoutEffect(cb) { cb(); },
    requestAnimationFrame(cb) { cb(); return 1; },
  });
  return {window, sheet, scrollRow, render() {
    next = 0;
    const result=useTrail();
    mounted=true;
    return result;
  }};
}

test("Back and browser Back unwind author → book → Trending → Home, restoring scroll", () => {
  const app=trail();
  const {visit,back} = app.render();
  app.window.scrollY=350;
  app.scrollRow.scrollLeft=91;
  visit({view:"trending"});
  assert.equal(app.render().current.view,"trending");
  app.window.scrollY=790;
  visit({view:"trending", book:{id:"abc"}});
  app.render();
  app.sheet.scrollTop=184;
  visit({view:"webpage",page:{title:"Author",url:"/mirror/author.html?id=xyz"}});
  assert.equal(app.render().previous.book.id,"abc");
  app.sheet.scrollTop=0;
  back();
  assert.equal(app.render().current.book.id,"abc");
  assert.equal(app.sheet.scrollTop,184);
  app.window.history.back();
  assert.equal(app.render().current.view,"trending");
  assert.equal(app.window.scrollY,790);
  back();
  assert.equal(app.render().current.view,"home");
  assert.equal(app.window.scrollY,350);
  assert.equal(app.scrollRow.scrollLeft,91);
});

test("Back from a shared pick returns to the same profile, then a clean Home URL", () => {
  const app=trail("https://test.invalid/#space=test-link");
  const {visit,back}=app.render();
  visit({view:"space",address:{token:"test-link"}});
  app.render();
  assert.ok(!JSON.stringify(app.window.history.state).includes("test-link"));
  visit({view:"space",book:{id:"abc"}});
  app.render();
  back();
  assert.equal(app.render().current.address.token,"test-link");
  assert.equal(app.window.location.hash,"#space=test-link");
  back();
  assert.equal(app.render().current.view,"home");
  assert.equal(app.window.location.href,"https://test.invalid/");
});
