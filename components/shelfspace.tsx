"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowUp, Check, ChevronRight, Copy, Heart, Pencil, Plus, Share2, X } from "lucide-react";
import { readerApi } from "@/lib/reader-api-client";
import type { ReaderSession } from "@/lib/reader-auth";
import { blank, palettes, patterns, fonts, music, linkFor, safeSettings, profileIssues, ProfileFieldError, type ProfileIssue, type Space, type Settings, type Owner, type Shared, type Mode } from "@/lib/shelfspace";
import { KinButton, ProfileKin } from "./shelf-social";
import { ReadingGoals, SharedReadingGoals } from "./reading-goals";
import "./shelfspace.css";

type Title = {id:string; title:string; author:string; authorId?:string; cover:string};
type Writer = {id:string; name:string; image:string};
type Catalog = {
  books:Title[]; authors:Writer[]; saved:Record<string,string>;
  onBook:(id:string)=>void; onAuthor:(id:string)=>void; want:(id:string)=>void;
};
const api = "/api/shelfspace";
const modes = { private:"Private", link:"Link only", public:"Public" };
const errorText = (e:unknown) => e instanceof Error ? e.message : "Please try again.";
const accents: Record<string, string> = { Espresso:"#f3c17c", Rosewood:"#ff9da7", Midnight:"#8ac6ff", Emerald:"#80dec6", Lavender:"#d6b1ff", "Blush":"#ffc6dc", "Hot Pink":"#ff72c8", "Cherry":"#ff8c91", "Plum":"#df9bff", "Royal Blue":"#a7b8ff", "Teal":"#8ce9e9", "Sage":"#d0edbb", "Terracotta":"#ffb18c", "Butter Yellow":"#ffe599", "Onyx":"#e7e4e3" };

function Song({url,title,preview=false}:{url:string;title?:string;preview?:boolean}) {
  const track = music(url);
  const [paused,setPaused] = useState(false);
  const [overflow,setOverflow] = useState(false);
  const viewport=useRef<HTMLSpanElement>(null);
  const text=useRef<HTMLSpanElement>(null);
  const trackName=title?.trim() || (track ? "Song on "+track.service : "Profile song");
  useEffect(()=>{
    const measure=()=>setOverflow(Boolean(viewport.current && text.current && text.current.getBoundingClientRect().width>viewport.current.clientWidth+1));
    measure();
    if(typeof ResizeObserver==="undefined")return;
    const observer=new ResizeObserver(measure);
    if(viewport.current)observer.observe(viewport.current);
    if(text.current?.parentElement)observer.observe(text.current.parentElement);
    return ()=>observer.disconnect();
  },[trackName]);
  if(!track)return null;
  const disc=<span className="ss-vinyl-disc" aria-hidden="true"><span className="ss-vinyl-label"><span>BLK</span><i/></span></span>;
  const motionStyle={"--ss-motion-state":paused?"paused":"running","--ss-ticker-time":Math.max(9,Math.min(28,trackName.length*.3))+"s"} as CSSProperties;
  return <>
    <style>{`
      @keyframes ssVinylTurn { to { transform: rotate(360deg); } }
      .ss-vinyl-header { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,clamp(90px,36%,144px)); align-items:start; gap:0 12px; }
      .ss-vinyl-header .ss-avatar { grid-column:1; grid-row:1; }
      .ss-vinyl-identity { grid-column:1/-1; grid-row:2; min-width:0; container-type:inline-size; }
      .ss-vinyl-header .ss-vinyl-song { grid-column:2; grid-row:1; }
      .ss-vinyl-identity h2 { font-size:clamp(1.35rem,6.5vw,2.6rem); font-size:clamp(1.2rem,calc(100cqi / var(--ss-name-factor,8)),2.6rem); overflow-wrap:anywhere; word-break:normal; }
      .ss-vinyl-identity .ss-handle { overflow-wrap:anywhere; word-break:normal; }
      .ss-vinyl-song { display:flex; flex-direction:column; align-items:center; min-width:0; padding:10px 0 0; text-align:center; }
      .ss-vinyl-disc { width:64px; aspect-ratio:1; border-radius:50%; position:relative; display:grid; place-items:center; overflow:hidden; border:1px solid #353535; background:repeating-radial-gradient(circle,#151515 0px,#222 1px,#0b0b0b 2px,#181818 3px); box-shadow:0 4px 10px #0008,inset 0 0 0 2px #080808; animation:ssVinylTurn 7s linear infinite; }
      .ss-vinyl-disc::before { content:""; position:absolute; inset:0; border-radius:50%; background:conic-gradient(from 40deg,transparent 0deg,#fff2 25deg,transparent 70deg,transparent 180deg,#fff2 206deg,transparent 254deg); }
      .ss-vinyl-label { z-index:1; width:38%; aspect-ratio:1; border-radius:50%; display:grid; place-items:center; color:#1a1410; background:var(--ss-accent,#f3c17c); border:1px solid #20150c; position:relative; }
      .ss-vinyl-label::after { content:""; position:absolute; width:12%; aspect-ratio:1; border-radius:50%; background:#171717; }
      .ss-vinyl-label span { position:absolute; top:11%; font:800 6px system-ui,sans-serif; letter-spacing:.025em; }
      .ss-vinyl-label i { position:absolute; bottom:16%; width:44%; height:1px; border-radius:1px; background:currentColor; }
      .ss .ss-vinyl-link { position:relative; display:grid; place-items:center; width:64px; height:64px; border-radius:50%; color:inherit; text-decoration:none; }
      .ss-vinyl-link-hint { position:absolute; right:-2px; bottom:-1px; width:17px; height:17px; background:var(--ss-accent,#f3c17c); color:#1a1410; border-radius:50%; border:1px solid var(--ss-base,#21140f); display:grid; place-items:center; font:800 10px/1 system-ui,sans-serif; }
      @media(max-width:350px) { .ss-vinyl-header { grid-template-columns:minmax(0,1fr) minmax(0,100px); gap:0 8px; } }

      .ss-vinyl-disc { animation-play-state:var(--ss-motion-state,running); }
      @keyframes ssVinylTicker { from { transform:translateX(0); } to { transform:translateX(-50%); } }
      .ss .ss-vinyl-ticker { display:flex; flex-direction:column; align-items:center; gap:2px; min-height:44px; width:100%; padding:4px 0 0; color:var(--ss-accent,#f3c17c); text-align:center; border-radius:6px; }
      .ss-vinyl-ticker-window { display:block; overflow:hidden; width:100%; min-width:0; }
      .ss-vinyl-ticker-line { display:inline-flex; width:max-content; max-width:none; align-items:center; white-space:nowrap; font-size:.79rem; font-weight:700; line-height:1.35; }
      .ss-vinyl-ticker-line[data-scroll=true] { animation:ssVinylTicker var(--ss-ticker-time,12s) linear infinite; animation-play-state:var(--ss-motion-state,running); }
      .ss-vinyl-ticker-line[data-scroll=true] > span { padding-right:1.3rem; }
      .ss-vinyl-ticker small { font-size:.66rem; line-height:1.3; color:inherit; }
      .ss-vinyl-ticker:hover .ss-vinyl-ticker-line,.ss-vinyl-ticker:focus-visible .ss-vinyl-ticker-line { animation-play-state:paused; }
      @media(prefers-reduced-motion:reduce) { .ss-vinyl-disc,.ss-vinyl-ticker-line[data-scroll=true] { animation:none!important; } .ss-vinyl-ticker-line { display:block; white-space:normal; width:100%; overflow-wrap:anywhere; } .ss-vinyl-ticker-line[data-scroll=true] > span { padding:0; } .ss-vinyl-ticker-copy { display:none; } }
    `}</style>
    <div className="ss-vinyl-song" role="group" aria-label="Profile song" style={motionStyle}>
      {preview?<span className="ss-vinyl-link" aria-hidden="true">{disc}</span>:<a className="ss-vinyl-link" href={track.href} target="_blank" rel="noopener noreferrer" aria-label={"Open "+trackName+" in "+track.service} title={"Open on "+track.service}>{disc}<span className="ss-vinyl-link-hint" aria-hidden="true">↗</span></a>}
      <button type="button" className="ss-vinyl-ticker" aria-pressed={paused} aria-label={(paused?"Resume":"Pause")+" record and title animation: "+trackName} title={trackName} onClick={()=>setPaused(v=>!v)}>
        <span className="ss-vinyl-ticker-window" ref={viewport}><span className="ss-vinyl-ticker-line" data-scroll={overflow}><span><span ref={text}>{trackName}</span></span>{overflow&&<span className="ss-vinyl-ticker-copy" aria-hidden="true">{trackName}</span>}</span></span>
        <small>{track.service} · {paused?"▶":"Ⅱ"}</small>
      </button>
    </div>
  </>;
}
export function SpaceCard({profile,catalog,visitor=false,preview=false,common=[],kin}:{
  profile:Shared; catalog:Catalog; visitor?:boolean; preview?:boolean; common?:string[]; kin?:ReactNode;
}) {
  const {handle,card:c}=profile;
  const [quote,setQuote]=useState(0);
  const quotes=c.quotes.filter(q=>q.text.trim());
  const spot=quote % Math.max(1,quotes.length);
  const findBook=(id:string)=>catalog.books.find(b=>b.id===id);
  const now=findBook(c.now);
  const font=c.font==="Editorial"?"Georgia,serif":c.font==="Modern"?"system-ui,sans-serif":"'Courier New', monospace";
  const style = {"--ss-accent":accents[c.theme],"--ss-face":font} as CSSProperties;
  function save(b:Title) {
    if (!visitor) return null;
    const status=catalog.saved[b.id];
    return <button type="button" className="ss-save" disabled={!!status} onClick={()=>catalog.want(b.id)}
      aria-label={(status?"On your shelf: ":"Add to Want to Read: ")+b.title}>{status?<Check size={14}/>:<Plus size={14}/>}
      {status === "Finished" ? "Read" : status || "Want to Read"}</button>;
  }
  return <article className="ss-card" data-theme={c.theme} style={style}>
    <div className="ss-cover" data-pattern={c.pattern}>
      {c.banner && <img alt="" src={c.banner}/>}
      <span className="ss-stamp">✦ &nbsp; THE BLK SHELF &nbsp; / &nbsp; MY SHELF</span>
    </div>
    <div className="ss-inner">
      <div className={c.song && music(c.song)?"ss-vinyl-header":undefined}>
        <div className="ss-avatar">{c.avatar ? <img alt="" src={c.avatar}/> : <span>{Array.from(c.name.trim()||"R")[0].toUpperCase()}</span>}</div>
        <div className="ss-vinyl-identity">
          {c.mood && <div className="ss-mood">✦ &nbsp;{c.mood}</div>}
          <h2 style={{"--ss-name-factor":Math.max(8,Array.from(c.name||"Your name").length*.67)} as CSSProperties}>{c.name||"Your name"}</h2><div className="ss-handle">@{handle||"yourhandle"}</div>
        </div>
        {c.song && <Song key={c.song} url={c.song} title={c.songTitle} preview={preview}/>}
      </div>
      {kin}
      {c.bio && <p className="ss-bio">{c.bio}</p>}
      <div className="ss-tags">{c.genres.split(",").map(s=>s.trim()).filter(Boolean).slice(0,8).map((g,i)=><span key={i}>{g}</span>)}</div>
      {now && <section className="ss-now"><button type="button" disabled={preview} onClick={()=>catalog.onBook(now.id)}>
        <img src={now.cover} alt=""/><span><small>Currently reading</small><strong>{now.title}</strong>{now.author}</span><ChevronRight size={18}/>
      </button>{save(now)}</section>}
      {common.length>0 && <p className="ss-match"><Heart size={16} fill="currentColor"/> You share {common.length} Top 5 {common.length===1?"pick":"picks"}!</p>}
      {c.books.length>0 && <section><h3>{c.booksTitle||blank.booksTitle}</h3>
        <div className="ss-shelf">{c.books.map((id,i)=>{
          const b=findBook(id);
          return <div key={id}>{b?<><button className="ss-book" type="button" disabled={preview} onClick={()=>catalog.onBook(id)}>
            <span className="ss-art"><img loading="lazy" src={b.cover} alt=""/><b>{i+1}</b></span>
            <strong>{b.title}</strong><span>{b.author}</span></button>{save(b)}</>:<small>#{i+1} · Unavailable</small>}</div>;
        })}</div></section>}
      {quotes.length>0 && <section><h3>{c.quotesTitle||blank.quotesTitle}</h3>
        <div className="ss-quote" aria-live="polite"><blockquote>“{quotes[spot].text}”</blockquote>
          {quotes[spot].source && <cite>— {quotes[spot].source}</cite>}
          {quotes.length>1 && <nav aria-label="Quotes">{quotes.map((_,i)=><button key={i} type="button" aria-label={"Quote "+(i+1)}
            aria-pressed={spot===i} onClick={()=>setQuote(i)}>{i+1}</button>)}</nav>}
        </div></section>}
      {c.authors.length>0 && <section><h3>{c.authorsTitle||blank.authorsTitle}</h3>
        <div className="ss-people">{c.authors.map((id,i)=>{
          const a=catalog.authors.find(a=>a.id===id);
          return a?<button type="button" disabled={preview} key={id} onClick={()=>catalog.onAuthor(id)}>
            <img loading="lazy" src={a.image} alt=""/>{a.name}</button>:<small key={id}>#{i+1} · Unavailable</small>;
        })}</div></section>}
      {c.extras.some(Boolean) && <section><h3>{c.extraTitle||blank.extraTitle}</h3>
        <ol className="ss-extra">{c.extras.filter(Boolean).map((entry,i)=><li key={i}>{entry}</li>)}</ol></section>}
    </div>
  </article>;
}

function Share({url}:{url:string}) {
  const [message,say]=useState("");
  async function share(copy:boolean) {
    say("");
    try {
      if (!copy && navigator.share) await navigator.share({title:"My Shelf • The BLK Shelf",text:"Come visit my shelf on The BLK Shelf!",url});
      else { await navigator.clipboard.writeText(url); say(copy?"Link copied.":"Link copied. Paste it into any social app or text message."); }
    } catch(e) {
      if (!(e instanceof Error && e.name==="AbortError")) say("Select and copy your link below.");
    }
  }
  return <div className="ss-tools">
    <button className="ss-btn" type="button" onClick={()=>void share(false)}><Share2 size={16}/> Share to socials</button>
    <a className="ss-btn" href={"sms:?body="+encodeURIComponent("Visit my shelf on The BLK Shelf! "+url)}>Text link</a>
    <button className="ss-btn" type="button" onClick={()=>void share(true)}><Copy size={15}/> Copy link</button>
    {message && <div role="status">{message}<input onFocus={e=>e.target.select()} readOnly aria-label="Share link" value={url}/></div>}
  </div>;
}
export function SharedSpace({address,session,catalog,profile,loading,loadError,login}:{
  address:{handle?:string;token?:string}; session:ReaderSession|null;catalog:Catalog;profile:()=>void;loading:boolean;loadError:boolean;login:()=>void
}) {
  const [data,setData]=useState<Shared|null>(null);
  const [error,say]=useState("");
  const [revision,retry]=useState(0);
  const [mine,setMine]=useState<Owner|null>(null);
  useEffect(()=>{
    let live=true;
    setData(null);say("");
    readerApi<Shared>(api,session,"POST",address).then(row=>{if(live)setData(row);})
      .catch(e=>{if(live)say(errorText(e));});
    return ()=>{live=false;};
  },[address.handle,address.token,session?.access_token,revision]);
  useEffect(()=>{
    let live=true;
    setMine(null);
    if(session) readerApi<Owner|null>(api,session).then(row=>{if(live)setMine(row);}).catch(()=>{});
    return ()=>{live=false;};
  },[session?.access_token]);
  const shared = mine && data && mine.handle!==data.handle ? data.card.books.filter(id=>mine.card.books.includes(id)) : [];
  return <section className="ss ss-public">
    {error?<><p role="alert">{error} <button className="ss-btn" onClick={()=>retry(v=>v+1)}>Try again</button></p>{address.handle&&<KinButton privateLookup handle={address.handle} session={session} owner={mine?.handle} login={login} onRefresh={()=>retry(v=>v+1)}/>}</>:
      !data || loading ? <p role="status">Opening profile…</p>:
      <>{loadError && <p>Some books may not be available right now.</p>}
        <SpaceCard profile={data} visitor catalog={catalog} common={shared} kin={<ProfileKin session={session} address={address} owner={mine?.handle} login={login}/>}/>
        <SharedReadingGoals address={address}/>
      </>}
    <button type="button" className="ss-btn ss-primary" onClick={profile}>Go to my profile <ChevronRight size={16}/></button>
  </section>;
}

type Option = { id:string; label:string; picture:string };
function Picker({options,chosen,change,title,limit=5}:{options:Option[];chosen:string[];change:(ids:string[])=>void;title:string;limit?:number}) {
  const [term,set]=useState("");
  const choices=options.filter(o=>!chosen.includes(o.id)&&o.label.toLowerCase().includes(term.trim().toLowerCase())).slice(0,7);
  function move(i:number) {
    const ids=[...chosen]; [ids[i-1],ids[i]]=[ids[i],ids[i-1]];change(ids);
  }
  return <div className="ss-pick"><div className="ss-caption">{title} · {chosen.length}/{limit}</div>
    {chosen.map((id,i)=>{
      const o=options.find(o=>o.id===id);
      return <div className="ss-line" key={id}>
        {o && <img src={o.picture} alt=""/>}<span>{i+1}. {o?.label||"Unavailable"}</span>
        {i>0 && <button type="button" aria-label={"Move up "+o?.label} onClick={()=>move(i)}><ArrowUp size={16}/></button>}
        <button type="button" aria-label={"Remove "+o?.label} onClick={()=>change(chosen.filter(x=>x!==id))}><X size={16}/></button>
      </div>;
    })}
    {chosen.length<limit && <><input type="search" aria-label={"Find: "+title} placeholder="Search the catalog…" value={term} onChange={e=>set(e.target.value)}/>
      {term.trim() && <div className="ss-results">{choices.length?choices.map(o=><button key={o.id} type="button" className="ss-line"
        onClick={()=>{change([...chosen,o.id]);set("");}}><img src={o.picture} alt=""/><span>{o.label}</span><Plus size={16}/></button>):<p>No matches yet.</p>}</div>}</>}
  </div>;
}

async function crop(file:File,wide:boolean) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size>12582912) throw Error("Pick a JPG, PNG or WebP under 12 MB.");
  const img=new Image();
  const url=URL.createObjectURL(file);
  try {
    img.src=url; await img.decode();
    const canvas=document.createElement("canvas");
    canvas.width=wide?1120:360; canvas.height=wide?420:360;
    const ctx=canvas.getContext("2d");
    if(!ctx) throw Error("Can't resize this image.");
    const scale=Math.max(canvas.width/img.naturalWidth,canvas.height/img.naturalHeight);
    const w=img.naturalWidth*scale,h=img.naturalHeight*scale;
    ctx.drawImage(img,(canvas.width-w)/2,(canvas.height-h)/2,w,h);
    for (const quality of [0.86,0.72,0.56,0.36]) {
      const jpeg=canvas.toDataURL("image/jpeg",quality);
      if (jpeg.length<=(wide?240000:110000)) return jpeg;
    }
    throw Error("Try a smaller or simpler image.");
  } finally {URL.revokeObjectURL(url);}
}

function Editor({catalog,original,session,done,cancel}:{catalog:Catalog;original:Owner|null;session:ReaderSession;done:(row:Owner)=>void;cancel:()=>void}) {
  const [draft,update]=useState<Settings>(original||{handle:"",visibility:"private",card:blank});
  const [busy,setBusy]=useState(false);
  const [problem,show]=useState("");
  const [issues,setIssues]=useState<ProfileIssue[]>([]);
  const [focusKey,setFocusKey]=useState("");
  const editor=useRef<HTMLDivElement>(null);
  const [rotate,rotateLink]=useState(false);
  const [preview,toggle]=useState(false);
  const c=draft.card;
  function clear(key:string) { setIssues(prev=>prev.filter(issue=>issue.field!==key && !issue.field.startsWith(key+"."))); }
  function edit(changes:Partial<Space>, changedKey?:string) {
    if(changedKey) clear(changedKey); else Object.keys(changes).forEach(clear);
    update(d=>({...d,card:{...d.card,...changes}}));
  }
  function issueFor(key:string) { return issues.find(issue=>issue.field===key); }
  function fieldAttrs(key:string) { return {"data-profile-field":key,"aria-invalid":Boolean(issueFor(key)),"aria-describedby":issueFor(key)?"ss-error-"+key:undefined}; }
  function mark(key:string) { return issueFor(key)?<span className="ss-error-star" aria-hidden="true"> *</span>:null; }
  function hint(key:string) { const issue=issueFor(key); return issue?<span className="ss-field-error" id={"ss-error-"+key}>{issue.message}</span>:null; }
  function group(key:string,label:string,children:ReactNode) { if(!children && !issueFor(key)) return null; return <div {...fieldAttrs(key)} role="group" aria-label={label} tabIndex={-1}>{mark(key)}{hint(key)}{children}</div>; }
  function report(next:ProfileIssue[]) { setIssues(next); show(""); toggle(false); setFocusKey(next[0]?.field||""); }
  useEffect(()=>{
    if (!focusKey || busy || preview) return;
    const target=Array.from(editor.current?.querySelectorAll<HTMLElement>("[data-profile-field]")||[]).find(el=>el.dataset.profileField===focusKey);
    if (target) {
      for(let parent=target.parentElement;parent;parent=parent.parentElement) if(parent instanceof HTMLDetailsElement) parent.open=true;
      target.focus({preventScroll:true});
      target.scrollIntoView({block:"center",behavior:"auto"});
    }
    setFocusKey("");
  },[focusKey,busy,preview]);
  const books=catalog.books.map(b=>({id:b.id,label:b.title+" · "+b.author,picture:b.cover}));
  const authors=catalog.authors.map(a=>({id:a.id,label:a.name,picture:a.image}));
  function textField(key:"name"|"bio"|"mood"|"genres"|"song"|"booksTitle"|"quotesTitle"|"authorsTitle"|"extraTitle",label:string,max=50,placeholder="") {
    const props={...fieldAttrs(key),value:c[key],maxLength:max,placeholder,onChange:(e:{target:{value:string}})=>edit({[key]:e.target.value})};
    return <label>{label}{mark(key)}{key==="bio"?<textarea rows={3} {...props}/>:<input {...props}/>} {hint(key)}</label>;
  }
  async function choose(file:File,key:"avatar"|"banner") {
    setBusy(true);show("");
    try {edit({[key]:await crop(file,key==="banner")});}
    catch(e){report([{field:key,message:(key==="avatar"?"Profile picture: ":"Custom banner: ")+errorText(e)}]);}finally{setBusy(false);}
  }
  async function save() {
    show("");
    const invalid=profileIssues(draft);
    if(invalid.length){report(invalid);return;}
    setIssues([]);setBusy(true);
    try {
      const settings=safeSettings(draft);
      const result=await readerApi<Owner>(api,session,"PUT",{...settings,revision:original?.revision??0,rotate});
      done(result);
    } catch(e){
      if(e instanceof ProfileFieldError || (e instanceof Error && "field" in e && typeof e.field==="string")) report([{field:e.field as string,message:errorText(e)}]);
      else show("Could not save your profile. "+errorText(e));
    }finally{setBusy(false);}
  }
  const heading=preview?"Visitor preview":"Design My Shelf";
  return <div className="ss-edit" ref={editor}>
    <style>{`
      .ss-edit .ss-error-star { color:#ff9b9b; font-weight:800; }
      .ss-edit .ss-field-error { display:block;color:#ffb1b1;font-size:.82rem;font-weight:600;line-height:1.45;margin:.35rem 0 .2rem; }
      .ss-edit input[aria-invalid="true"],.ss-edit textarea[aria-invalid="true"],.ss-edit select[aria-invalid="true"],.ss-edit [role="group"][aria-invalid="true"] { border:2px solid #ff9292!important; border-radius:.7rem; }
      .ss-edit [role="group"][aria-invalid="true"] { padding:.45rem; }
      .ss-edit [data-profile-field] { scroll-margin:6rem 0 11rem; }
      .ss-edit .ss-error-summary { border:1px solid #ff9292; border-radius:.8rem; padding:.8rem; margin:.8rem 0; color:#ffb1b1; }
      .ss-edit .ss-error-summary p { color:inherit;margin:0 0 .4rem;font-weight:700; }
      .ss-edit .ss-error-summary ul { margin:0;padding-left:1.2rem; }
      .ss-edit .ss-error-summary button { background:none; border:0; text-align:left; color:inherit; text-decoration:underline; padding:.35rem 0; font:inherit; cursor:pointer; }
    `}</style>
    <h2>{heading}</h2>
    {preview && <p>Preview only. Links and shelf actions are disabled until you leave the editor.</p>}
    {preview && <SpaceCard catalog={catalog} profile={draft} preview/>}
    <form onSubmit={e=>e.preventDefault()}>
      <fieldset disabled={busy} hidden={preview}>
        <section className="ss-box">
          {textField("name","Profile name",40,"Your reader name")}
          <label>Username{mark("handle")}<input {...fieldAttrs("handle")} autoCapitalize="none" autoComplete="off" spellCheck={false} maxLength={24} placeholder="yourhandle" value={draft.handle} onChange={e=>{clear("handle");update(d=>({...d,handle:e.target.value.replace(/^@/,"").toLowerCase()}));}}/>{hint("handle")}</label>
          <small>3–24 letters, numbers or underscores. Your unique @username is case-insensitive, including private profiles. Your display name is separate.</small>
          {textField("bio","About me",260,"The kind of reader who…")}
          {textField("mood","Reading mood",64,"One more chapter")}
          {textField("genres","Favorite genres, separated by commas",100,"Romance, Fantasy")}
        </section>
        <details open className="ss-box"><summary>Make it yours</summary>
          <div className="ss-caption">Profile color</div>
          <div className="ss-swatches" role="group" aria-label="Profile color" tabIndex={-1} {...fieldAttrs("theme")}>{palettes.map(t=><button type="button" aria-pressed={c.theme===t} key={t} onClick={()=>edit({theme:t})}><i style={{background:accents[t]}}/>{t}</button>)}</div>{mark("theme")}{hint("theme")}
          <div className="ss-pair">
            <label>Lettering{mark("font")}<select {...fieldAttrs("font")} value={c.font} onChange={e=>edit({font:e.target.value as Space["font"]})}>{fonts.map(f=><option key={f}>{f}</option>)}</select>{hint("font")}</label>
            <label>Banner pattern{mark("pattern")}<select {...fieldAttrs("pattern")} value={c.pattern} onChange={e=>edit({pattern:e.target.value as Space["pattern"]})}>{patterns.map(p=><option key={p}>{p}</option>)}</select>{hint("pattern")}</label>
          </div>
          <div className="ss-card ss-appearance-preview" data-theme={c.theme} style={{"--ss-accent":accents[c.theme]} as CSSProperties}>
            <div className="ss-cover" data-pattern={c.pattern} aria-label={c.theme+" / "+c.pattern+" banner preview"}>
              <span className="ss-stamp">BANNER PREVIEW</span>
            </div>
          </div>
          {c.banner && <small>Your custom banner is displayed on your profile instead of the selected pattern. Remove it to use the pattern.</small>}
          {(["avatar","banner"] as const).map(k=><div key={k}>
            <label>{k==="avatar"?"Profile picture":"Custom banner"}{mark(k)}<input {...fieldAttrs(k)} type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{
              const file=e.target.files?.[0]; if(file)void choose(file,k); e.target.value="";
            }}/>{hint(k)}</label>
            {c[k] && <div className="ss-line"><img src={c[k]} alt={k}/><button type="button" onClick={()=>edit({[k]:""})}>Remove {k}</button></div>}
          </div>)}
          <label>Profile song · Spotify or Apple Music{mark("song")}<input {...fieldAttrs("song")} value={c.song} maxLength={1000} placeholder="Paste a song’s share link" onChange={e=>edit({song:e.target.value,...(music(e.target.value)?.href===music(c.song)?.href ? {} : {songTitle:""})})}/>{hint("song")}</label>
        {c.song && <label>Track title & performer{mark("songTitle")}<input {...fieldAttrs("songTitle")} value={c.songTitle||""} maxLength={120} placeholder="Song title · Artist" onChange={e=>edit({songTitle:e.target.value})}/>{hint("songTitle")}</label>}
          <small>Enter the song title and performer together; they scroll below the record. Tap the record to open the song in your music app.</small>
        </details>
        <details className="ss-box"><summary>Currently reading & Top 5 books</summary>
          {group("now","Currently reading",<Picker title="Currently reading" options={books} chosen={c.now?[c.now]:[]} limit={1} change={ids=>edit({now:ids[0]||""})}/>)}
          {textField("booksTitle","Section title")}
          {group("books","Top books",<Picker title="Top books" options={books} chosen={c.books} change={ids=>edit({books:ids})}/>)}
        </details>
        <details className="ss-box"><summary>Top 5 authors</summary>
          {textField("authorsTitle","Section title")}
          {group("authors","Top authors",<Picker title="Top authors" options={authors} chosen={c.authors} change={ids=>edit({authors:ids})}/>)}
        </details>
        <details className="ss-box"><summary>Funniest quotes{mark("quotes")}</summary>{group("quotes","Funniest quotes",null)}
          {textField("quotesTitle","Section title")}
          {c.quotes.map((q,i)=>{
            const change=(v:typeof q,key:"text"|"source")=>edit({quotes:c.quotes.map((o,j)=>j===i?v:o)},"quotes."+i+"."+key);
            return <div key={i} className="ss-entry">
              <label>Quote {i+1}{mark("quotes."+i+".text")}<textarea {...fieldAttrs("quotes."+i+".text")} rows={2} value={q.text} maxLength={200} onChange={e=>change({...q,text:e.target.value},"text")}/>{hint("quotes."+i+".text")}</label>
              <label>Book & author{mark("quotes."+i+".source")}<input {...fieldAttrs("quotes."+i+".source")} value={q.source} maxLength={90} onChange={e=>change({...q,source:e.target.value},"source")}/>{hint("quotes."+i+".source")}</label>
              <button type="button" className="ss-btn" onClick={()=>edit({quotes:c.quotes.filter((_,j)=>i!==j)})}>Remove quote</button>
            </div>;
          })}
          {c.quotes.length<5 && <button type="button" className="ss-btn" onClick={()=>edit({quotes:[...c.quotes,{text:"",source:""}]})}>+ Add quote</button>}
        </details>
        <details className="ss-box"><summary>Your own Top 5{mark("extras")}</summary>{group("extras","Your own Top 5",null)}
          {textField("extraTitle","Category")}
          {Array.from({length:5},(_,i)=><label key={i}>#{i+1}{mark("extras."+i)}<input {...fieldAttrs("extras."+i)} value={c.extras[i]||""} maxLength={90} onChange={e=>edit({extras:Array.from({length:5},(_,j)=>j===i?e.target.value:c.extras[j]||"")},"extras."+i)}/>{hint("extras."+i)}</label>)}
        </details>
      </fieldset>
      <fieldset className="ss-box" disabled={busy}>
        <label>Who can see your profile?{mark("visibility")}
          <select {...fieldAttrs("visibility")} value={draft.visibility} onChange={e=>{clear("visibility");update(d=>({...d,visibility:e.target.value as Mode}));}}>
            {Object.entries(modes).map(([value,label])=><option key={value} value={value}>{label}</option>)}
          </select>{hint("visibility")}
        </label>
        <p>{draft.visibility==="private"?"Only you and approved Krew. People must request access by exact username; changing from public requires existing Krew to request approval.":draft.visibility==="public"?
          "Anyone can view your profile by username and signed-in readers can add you as Krew instantly.": "Anyone with the link can view and forward it. Your handle alone won’t open it."}</p>
        {original?.visibility==="link" && draft.visibility==="link" && <label className="ss-check"><input type="checkbox" checked={rotate} onChange={e=>rotateLink(e.target.checked)}/> Replace my link and disable the old one on save</label>}
        <small>Your full shelf, account email and review history stay off this page. Only book and review counts are shown. Only include details and photos you want to share.</small>
      </fieldset>
      {issues.length>0 && <div role="alert" className="ss-error-summary"><p>Review {issues.length===1?"the highlighted field":issues.length+" highlighted fields"} before saving.</p><ul>{issues.map(issue=><li key={issue.field}><button type="button" onClick={()=>{toggle(false);setFocusKey(issue.field);}}>{issue.message}</button></li>)}</ul></div>}
      {problem && <p role="alert">{problem}</p>}
      <div className="ss-actions">
        <button className="ss-btn" type="button" disabled={busy} onClick={cancel}>Cancel</button>
        <button className="ss-btn" type="button" disabled={busy} onClick={e=>{const top=e.currentTarget.closest(".ss-edit");toggle(!preview);requestAnimationFrame(()=>top?.scrollIntoView({block:"start"}));}}>{preview?"Edit":"Preview"}</button>
        <button className="ss-btn ss-primary" type="button" disabled={busy} onClick={()=>void save()}>{busy?"Working…":draft.visibility==="private"?"Save private":draft.visibility==="public"?"Publish":"Save link"}</button>
      </div>
    </form>
  </div>;
}

export function MySpace({session,catalog,openReader}:{session:ReaderSession;catalog:Catalog;openReader:(handle:string)=>void}) {
  const [data,setData]=useState<Owner|null|undefined>(undefined);
  const [editing,edit]=useState(false);
  const [error,say]=useState("");
  const [revision,retry]=useState(0);
  const [notice,notify]=useState("");
  useEffect(()=>{
    let active=true;
    say("");
    readerApi<Owner|null>(api,session).then(row=>{if(active)setData(row);})
      .catch(e=>{if(active)say(errorText(e));});
    return ()=>{active=false;};
  },[session.user.id,revision]);
  const url=data ? linkFor(data) : "";
  return <section className="ss" aria-label="My Shelf">
    {error ? <p role="alert">{error} <button type="button" className="ss-btn" onClick={()=>retry(v=>v+1)}>Try again</button></p>:
      data===undefined?<p role="status">Opening profile…</p>:
      editing?<Editor original={data} catalog={catalog} session={session} cancel={()=>edit(false)} done={v=>{
        setData(v);edit(false);notify(v.visibility==="private"?"Saved privately.":"Saved. Your link is ready.");
        window.scrollTo({top:0,behavior:"instant"});
      }}/>:
      <>
        <div className="ss-heading"><div><p className="eyebrow">{data?modes[data.visibility]:"Private by default"}</p>
          <h2>My Shelf</h2></div>
          <button className="ss-btn ss-primary" type="button" onClick={()=>{notify("");edit(true);}}><Pencil size={15}/>{data?"Edit":"Create"}</button>
        </div>
        {notice && <p role="status">{notice}</p>}
        {url && <Share key={url} url={url}/>}
        {data ? <SpaceCard profile={data} catalog={catalog} kin={<ProfileKin session={session} own open={openReader}/>}/> :
          <div className="ss-intro"><span>✦</span><h3>Give your shelf a soundtrack.</h3>
            <p>Pick your five books, the quotes that made you laugh out loud, and a song to play when someone stops by.</p>
            <button className="ss-btn" type="button" onClick={()=>edit(true)}>Design my page <ChevronRight size={16}/></button>
          </div>}
      </>}
    {!editing&&<ReadingGoals session={session} books={catalog.books} saved={catalog.saved}/>}
  </section>;
}
