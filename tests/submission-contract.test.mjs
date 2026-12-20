import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {PGlite} from '@electric-sql/pglite';
import {localModule} from './module-loader.mjs';
const {bookPayload,profilePayload,bookDefaults,profileDefaults}=await import(localModule('lib/submission-contract.ts'));
const {GENRES,SUBGENRES,VIBES,SPICE_LEVELS,AGE_RANGES,FORMATS,REPRESENTATION,KIDS_CATEGORIES}=await import(localModule('lib/submission-options.ts'));
const schemas=JSON.parse(readFileSync(new URL('./submission-schema-fixture.json',import.meta.url),'utf8'));
const sqlType=t=>t==='ARRAY'?'text[]':t;
const book={title:'Sample test book',description:'A fictional test description.',release_date:'2027-01-03',primary_genre:'Romance',sub_genres:['Dark Romance','Mafia Romance'],vibes:['Dark & Twisted'],spice_level:'🌶️🌶️🌶️ Cayenne',age_range:'Adult',representation:['Plus Size Lead'],available_formats:['Ebook','Audiobook'],word_count:'79000',page_count:'310',series_name:'Test series',series_number:'2',audio_narrators:'Sample narrator',audio_link:'https://example.invalid/audio',kids_category:'',co_author_names:'Test author',retailer_links:{amazon:'https://example.invalid/book'}};
const profile={author_name:'Test author',email_address:'test@example.invalid',genres:['Romance','Fantasy'],bio:'Test biography',website:'https://example.invalid'};
const html=name=>readFileSync(new URL('../public/mirror/'+name+'.html',import.meta.url),'utf8');
function matchesSchema(table,payload){for(const [k,v] of Object.entries(payload)){assert.ok(schemas[table][k],table+'.'+k+' is not a schema column');if(v==null)continue;const t=schemas[table][k];if(t==='text')assert.equal(typeof v,'string',k);if(t==='integer')assert.ok(Number.isInteger(v),k);if(t==='boolean')assert.equal(typeof v,'boolean',k);if(t==='ARRAY')assert.ok(Array.isArray(v),k);if(t==='jsonb')assert.equal(typeof v,'object',k);}}
test('preset choices match the legacy form exactly and allow only selections',()=>{
 const source=html('submit-book');
 for(const [name,options] of [['SUBGENRE_OPTIONS',SUBGENRES],['VIBE_OPTIONS',VIBES],['REPRESENTATION_OPTIONS',REPRESENTATION]]){const arr=source.match(new RegExp('const '+name+'\\s*=\\s*(\\[[\\s\\S]*?\\]);'))[1];assert.deepEqual(Array.from(vm.runInNewContext(arr)),Array.from(options));}
 assert.deepEqual([...html('submit-author').matchAll(/name="genres" value="([^"]+)"/g)].map(m=>m[1]),Array.from(GENRES));
 for(const [id,options] of [['primaryGenre',GENRES],['spiceLevel',SPICE_LEVELS],['ageRange',AGE_RANGES],['kidsCategory',KIDS_CATEGORIES]]){const select=source.match(new RegExp('<select id="'+id+'"[^>]*>([\\s\\S]*?)</select>'))[1];assert.deepEqual([...select.matchAll(/<option(?: [^>]*)?>([^<]*)<\/option>/g)].slice(1).map(m=>m[1]),Array.from(options));}
 assert.deepEqual([...source.matchAll(/name="formats" value="([^"]+)"/g)].map(m=>m[1]),Array.from(FORMATS));
 assert.throws(()=>bookPayload({...book,primary_genre:'made up'}),/list/);
 assert.throws(()=>bookPayload({...book,vibes:[]}),/at least/);
 assert.throws(()=>bookPayload({...book,vibes:VIBES.slice(0,4)}),/up to 3/);
 assert.throws(()=>bookPayload({...book,series_number:'2.5'}),/whole number/);
 assert.throws(()=>bookPayload({...book,release_date:'2027-02-30'}),/valid release date/);
 assert.throws(()=>bookPayload({...book,available_formats:[]}),/at least/);
 assert.throws(()=>profilePayload({...profile,genres:['Invalid']},{}),/list/);
});
test('book payload preserves existing choices, numeric values, links and JSON structures',()=>{
 const p=bookPayload(book);
 assert.equal(p.word_count,79000);assert.equal(p.page_count,310);assert.equal(p.series_number,2);
 assert.deepEqual(p.sub_genres,book.sub_genres);assert.deepEqual(p.audio,{has_audiobook:true,narrators:'Sample narrator',link:'https://example.invalid/audio'});
 assert.deepEqual(p.kids,{category:''});assert.deepEqual(p.co_authors,[{name:'Test author',author_id:null,matched:false}]);
 const existing=bookDefaults({Book_ID:'b1',Title:'Old',Genre:'Old genre',Subgenres:'["Dark Romance"]',Spice_Level:'N/A',Age_Range:'Adult',Available_Formats:'Ebook',Contributors:'[{"name":"Test author","author_id":"a2"}]',Word_Count:30000,Book_Length_Label:'Novella'});
 assert.deepEqual(existing.sub_genres,['Dark Romance']);assert.equal(existing.original_contributors[0].author_id,'a2');
 const edited=bookPayload({...book,primary_genre:'Old genre'},existing);assert.equal(edited.book_length_label,'Novella');assert.equal(edited.co_authors[0].author_id,'a2');
 assert.equal(bookPayload({...book,available_formats:['Ebook']}).audio.link,'');
 assert.deepEqual(profilePayload(profile,{}).genres,profile.genres);
});
test('all five schema contracts accept the exact typed submissions; event form does not send hidden vendor fields',async()=>{
 const db=new PGlite();
 try{
  // Data types are built directly from the five user-supplied CSV schemas, not guessed.
  for(const [table,cols] of Object.entries(schemas))await db.exec('create table '+table+'('+Object.entries(cols).map(([k,t])=>'"'+k+'" '+sqlType(t)).join(',')+')');
  const b=bookPayload(book),a=profilePayload(profile,{});
  const newBook={submission_id:'TEST-BS',author_id:'a1',author_name:profile.author_name,email:profile.email_address,account_id:'reader1',...b,sub_genres:JSON.stringify(b.sub_genres),vibes:JSON.stringify(b.vibes),representation:JSON.stringify(b.representation),cover_path:'pending/test.jpg',submission_status:'pending',submission_source:'approved_author_book_form'};
  const updateBook={request_id:'TEST-BU',book_id:'b1',author_id:'a1',author_name:profile.author_name,email:profile.email_address,proposed_data:b,replacement_cover_path:'pending/cover.jpg',request_status:'pending',submission_source:'approved_author_book_form'};
  const newAuthor={submission_id:'TEST-AS',author_name:profile.author_name,pen_name:profile.author_name,email:profile.email_address,bio:profile.bio,genres:a.genres.join(', '),website:a.website,author_photo_path:'pending/test.jpg',submission_status:'pending',submission_source:'blk_shelf_author_form',is_additional_pen_name:false,has_previous_books:false,possible_legacy_book_ids:[],selected_legacy_book_ids:[]};
  const updateAuthor={request_id:'TEST-AU',author_id:'a1',author_name:profile.author_name,email:profile.email_address,proposed_data:a,replacement_photo_path:'pending/headshot.jpg',request_status:'pending',submission_source:'approved_author_book_form'};
  const eventData={event_name:'Test signing',event_format:'In-Person',description:'Test',start_date:'2027-01-03',end_date:'2027-01-04',start_time:'10:00',end_time:'12:00',timezone:'Eastern',organizer_name:'Test organizer',organizer_email:'organizer@example.invalid',vendor_available:'false',vendor_fee:'99',vendor_deadline:'2027-01-01',vendor_application_link:'https://example.invalid/vendor',virtual_link:'https://example.invalid/room',free_event:'true',ticket_price:'$5',family_friendly:'true',repeat_frequency:'No'};
  const ev=html('submit-event').match(/function collectFormData\(\) \{[\s\S]*?\n\}/)[0];
  const payload=vm.runInNewContext(ev+'\ncollectFormData()', {document:{getElementById:()=>({})},FormData:class{get(k){return eventData[k]??null;}},getCheckedValues(k){return {event_types:['Author Signing','Book Fair'],audiences:['Adult'],genres:['Romance'],event_focus:['Black Authors']}[k]||[];}});
  assert.equal(payload.event_type,'Author Signing');assert.equal(payload.vendor_fee,null);assert.equal(payload.vendor_deadline,null);assert.equal(payload.virtual_link,null);assert.equal(payload.ticket_price,null);assert.equal(payload.free_event,true);
  for(const [table,row] of Object.entries({book_submissions:newBook,book_update_requests:updateBook,author_submissions:newAuthor,author_update_requests:updateAuthor,event_submissions:payload})){
   matchesSchema(table,row);
   // PostgreSQL itself validates each field type. jsonb and arrays are passed in their native representations.
   const keys=Object.keys(row),params=keys.map(k=>schemas[table][k]==='jsonb'&&row[k]!=null?JSON.stringify(row[k]):row[k]);
   await db.query('insert into '+table+'('+keys.join(',')+') values('+keys.map((_,i)=>'$'+(i+1)).join(',')+')',params);
   const saved=(await db.query('select * from '+table)).rows[0];assert.ok(saved);
   if(table==='book_submissions'){assert.equal(saved.word_count,79000);assert.deepEqual(saved.available_formats,['Ebook','Audiobook']);assert.deepEqual(JSON.parse(saved.sub_genres),book.sub_genres);}
   if(table==='author_update_requests')assert.deepEqual(saved.proposed_data.genres,profile.genres);
   if(table==='event_submissions')assert.deepEqual(saved.event_types,['Author Signing','Book Fair']);
  }
 }finally{await db.close();}
});
