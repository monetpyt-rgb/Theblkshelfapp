import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';

const source=stripTypeScriptTypes(readFileSync(new URL('../supabase/functions/author-email-link/index.ts',import.meta.url),'utf8').replace('await import("npm:nodemailer@10.6.7")','await fakeImport()'));

function setup(settings, {reject=false}={}) {
 let handler, sent, transportOptions, requests=[], cancelled=false;
 const env={SUPABASE_URL:'https://test.invalid',SUPABASE_SERVICE_ROLE_KEY:'fake-service-key',SUPABASE_ANON_KEY:'fake-anon-key',...settings};
 const fetch=async(url,options)=>{
  requests.push([url,options]);
  if(url.endsWith('/auth/v1/user'))return Response.json({id:'test-user',email_confirmed_at:'2026-12-18T00:00:00Z'});
  if(url.endsWith('_begin')||url.endsWith('_begin_for'))return Response.json('send');
  if(url.endsWith('_cancel')){cancelled=true;return Response.json(null);}
  if(url==='https://api.resend.com/emails')return Response.json({id:'test-mail'});
  throw new Error('unexpected request');
 };
 const context={Deno:{env:{get:k=>env[k]},serve:h=>{handler=h}},fetch,Response,Request,AbortSignal,crypto,TextEncoder,
  fakeImport:async()=>({default:{createTransport:opts=>{transportOptions=opts;return {sendMail:async message=>{sent=message;return reject?{accepted:[],rejected:['approved@example.invalid']}:{accepted:['approved@example.invalid'],rejected:[]};}};}}})};
 vm.runInNewContext(source,context);
 return {send:(authorId)=>handler(new Request('https://test.invalid',{method:'POST',headers:{authorization:'Bearer fake'},body:JSON.stringify({action:'send',email:'approved@example.invalid',...(authorId?{author_id:authorId}:{})})})),get sent(){return sent},get transport(){return transportOptions},get requests(){return requests},get cancelled(){return cancelled}};
}

test('Gmail SMTP uses TLS, branded sender, approved address and six-digit code',async()=>{
 const stub=setup({AUTHOR_LINK_SMTP_USER:'test@example.invalid',AUTHOR_LINK_SMTP_PASSWORD:'aaaa bbbb cccc dddd',RESEND_API_KEY:'unused',AUTHOR_LINK_FROM:'unused'});
 const res=await stub.send();
 assert.equal(res.status,200);
 assert.equal(stub.transport.host,'smtp.gmail.com');
 assert.equal(stub.transport.port,465);
 assert.equal(stub.transport.secure,true);
 assert.equal(stub.transport.tls.rejectUnauthorized,true);
 assert.equal(stub.transport.auth.pass,'aaaabbbbccccdddd');
 assert.equal(stub.sent.from.address,'test@example.invalid');
 assert.equal(stub.sent.from.name,'The BLK Shelf');
 assert.equal(stub.sent.to,'approved@example.invalid');
 assert.match(stub.sent.text,/\bis \d{6}\./);
 const body=await res.json();
 assert.ok(body.challenge);
 assert.equal('code' in body,false);
 assert.equal(stub.requests.some(([url])=>url==='https://api.resend.com/emails'),false);
});
test('SMTP failure cancels the challenge without exposing credentials or retrying via another provider',async()=>{
 const stub=setup({AUTHOR_LINK_SMTP_USER:'test@example.invalid',AUTHOR_LINK_SMTP_PASSWORD:'fake-password',RESEND_API_KEY:'unused',AUTHOR_LINK_FROM:'unused'},{reject:true});
 const res=await stub.send();
 assert.equal(res.status,503);
 assert.equal(stub.cancelled,true);
 assert.doesNotMatch(await res.text(),/fake-password/);
 assert.equal(stub.requests.some(([url])=>url==='https://api.resend.com/emails'),false);
});
test('Resend delivery remains supported and a missing SMTP config cannot expose any code',async()=>{
 const resend=setup({RESEND_API_KEY:'fake-key',AUTHOR_LINK_FROM:'The BLK Shelf <test@example.invalid>'});
 assert.equal((await resend.send()).status,200);
 assert.ok(resend.requests.some(([url])=>url==='https://api.resend.com/emails'));
 const unconfigured=setup({AUTHOR_LINK_SMTP_USER:'test@example.invalid'});
 assert.equal((await unconfigured.send()).status,503);
 assert.equal(unconfigured.requests.length,1);
});

test('targeted verification binds the request to the selected approved author ID',async()=>{
 const stub=setup({RESEND_API_KEY:'fake-key',AUTHOR_LINK_FROM:'The BLK Shelf <test@example.invalid>'});
 const res=await stub.send('approved-pen-2');
 assert.equal(res.status,200);
 const call=stub.requests.find(([url])=>url.endsWith('_begin_for'));
 assert.ok(call);
 const data=JSON.parse(call[1].body);
 assert.equal(data.p_author,'approved-pen-2');
 assert.equal(data.p_reader,'test-user');
 assert.equal(data.p_email,'approved@example.invalid');
 assert.match(data.p_hash,/^[a-f0-9]{64}$/);
 assert.ok(!('code' in await res.json()));
});
