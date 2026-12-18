import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const html=readFileSync(new URL('../public/mirror/library.html',import.meta.url),'utf8');
const source=html.slice(html.indexOf('function shelfColumns('),html.indexOf('let allBooks = []'));
const {shelfColumns,shelfGroups}=vm.runInNewContext(source+'\n({shelfColumns,shelfGroups})');
test('Library columns are based on the usable shelf width, including embedded mobile frames',()=>{
  for(const [width,cols] of [[200,1],[259,1],[260,2],[300,2],[350,2],[400,2],[509,2],[510,3],[700,3],[739,3],[740,4],[1000,4],[1380,4]]) {
    assert.equal(shelfColumns(width),cols,'usable width '+width);
  }
  assert.match(html,/grid-template-columns: repeat\(var\(--shelf-columns, 2\), minmax\(0, 1fr\)\)/);
  assert.match(html,/#bookshelf-inject \.book \{[^]*?min-width: 0;/);
  assert.match(html,/grid-template-columns: 320px minmax\(0, 1fr\)/);
  assert.match(html,/new ResizeObserver\(resizeShelves\)\.observe\(shelfContainer\)/);
});
test('Changing row count never drops, duplicates, reorders, or changes the page of books',()=>{
  const books=Array.from({length:50},(_,i)=>i+1);
  for(const width of [200,320,600,900]){
    const columns=shelfColumns(width);
    const rows=shelfGroups(books,columns);
    assert.deepEqual(Array.from(rows.flat()),books);
    assert.equal(rows.length,Math.ceil(50/columns));
    assert.ok(rows.every(row=>row.length<=columns));
  }
  assert.match(html,/const booksPerCase = 50;/);
  assert.match(html,/for \(const shelfBooks of shelfGroups\(caseBooks, booksPerShelf\)\)/);
  assert.match(html,/container.clientWidth > 0/);
});
