// Keep approval requests in the shape expected by the existing Supabase RPC and legacy forms.
import { GENRES, SUBGENRES, VIBES, REPRESENTATION, SPICE_LEVELS, AGE_RANGES, FORMATS, KIDS_CATEGORIES } from "./submission-options";
export type FormRow=Record<string,any>;
export const retailerKeys=["website","amazon","barnes_noble","bookfunnel","kobo","apple_books","other"] as const;
export const profileLinkKeys=["website","amazon","instagram","facebook","tiktok","goodreads","substack","other_socials"] as const;
export const clean=(v:unknown)=>String(v??"").trim();
export const EXCLUSIVE_RULES = "To qualify, your book must be available only on your own website and no other platform (i.e., Amazon, B&N, Kobo, etc.). You must also promote it as a BLK Shelf Exclusive. Enter your direct book link below.";
export const isExclusive=(v:unknown)=>["true","yes"].includes(clean(v).toLowerCase());
function exclusiveHost(value:unknown):string{
  try{const u=new URL(clean(value));if(["http:","https:"].includes(u.protocol))return u.hostname.replace(/^www\./,"");}catch{}
  return "";
}
export function validateExclusiveRequest(v:FormRow):boolean{
  if(v.exclusive_requested!==true)return false;
  const links=v.retailer_links??{},host=exclusiveHost(links.website);
  if(!host)throw new Error("Enter a direct link to the book on your website to request BLK Shelf Exclusives.");
  if(["amazon","barnes_noble","bookfunnel","kobo","apple_books"].some(k=>clean(links[k])))throw new Error("Books available on other platforms do not qualify. Choose No for BLK Shelf Exclusives or correct the retailer links.");
  for(const link of [links.other, selectionList(v.available_formats).includes("Audiobook")?v.audio_link:""]){
    const domain=exclusiveHost(link);
    if(clean(link)&&domain!==host&&!domain.endsWith("."+host))throw new Error("For BLK Shelf Exclusives, other links and audiobook links must also point to your website.");
  }
  return true;
}
export function selectionList(v:unknown):string[]{
  if(Array.isArray(v))return [...new Set(v.map(clean).filter(Boolean))];
  const raw=clean(v);
  if(raw.startsWith("[")){try{const parsed=JSON.parse(raw);if(Array.isArray(parsed))return selectionList(parsed);}catch{}}
  return [...new Set(raw.split(/[,;|]/).map(clean).filter(Boolean))];
}
const optInt=(v:unknown,label:string,min=0)=>{if(clean(v)==="")return null;const n=Number(v);if(!Number.isSafeInteger(n)||n<min||n>2147483647)throw new Error(label+" must be a whole number"+(min?" of at least "+min:" of 0 or more")+".");return n;};
const need=(v:unknown,label:string)=>{const s=clean(v);if(!s)throw new Error(label+" is required.");return s;};
const url=(v:unknown,label:string)=>{const s=clean(v);if(!s)return "";try{const x=new URL(s);if(x.protocol==="https:"||x.protocol==="http:")return s;}catch{}throw new Error(label+" must be a valid website link.");};
function choose(v:unknown,options:readonly string[],label:string,legacy:unknown,required=false){
  const s=clean(v);if(required&&!s)throw new Error("Choose "+label+".");
  if(s&&!options.includes(s)&&s!==clean(legacy))throw new Error("Choose "+label+" from the list.");
  return s;
}
function chooseMany(v:unknown,options:readonly string[],label:string,legacy:unknown,min=0,max=Infinity){
  const selected=selectionList(v),existing=selectionList(legacy);
  if(selected.length<min)throw new Error("Choose at least "+min+" "+label+".");
  if(selected.length>max&&JSON.stringify(selected)!==JSON.stringify(existing))throw new Error("Choose up to "+max+" "+label+".");
  if(selected.some(x=>!options.includes(x)&&!existing.includes(x)))throw new Error("Choose "+label+" from the list.");
  return selected;
}
export function profileDefaults(author:FormRow):FormRow{
  return {author_name:author.name,email_address:author.email,bio:author.bio,genres:selectionList(author.genres),...Object.fromEntries(profileLinkKeys.map(k=>[k,author[k]??""]))};
}
export function normalizeContributors(v:unknown):FormRow[]{
  let arr:unknown=v;
  if(typeof v==="string"){try{arr=JSON.parse(v);}catch{arr=selectionList(v);}}
  if(!Array.isArray(arr))return [];
  return arr.map((x:any)=>typeof x==="string"?{name:clean(x),author_id:null,matched:false}:{name:clean(x?.name??x?.author_name),author_id:x?.author_id??x?.AUTHOR_ID??null,matched:!!(x?.matched||x?.author_id||x?.AUTHOR_ID)}).filter(x=>x.name);
}
export function bookDefaults(b:FormRow):FormRow{
  const contributors=normalizeContributors(b.Contributors);
  const formats=selectionList(b.Available_Formats??b.available_formats);
  if((b.Has_Audiobook===true||clean(b.Has_Audiobook).toLowerCase()==="yes")&&!formats.includes("Audiobook"))formats.push("Audiobook");
  return {book_id:b.Book_ID,exclusive_requested:isExclusive(b.BLK_Shelf_Exclusive),title:b.Title,description:b.Description,release_date:clean(b["Release/Expected_Release_Date"]).slice(0,10),
    primary_genre:b.Genre,sub_genres:selectionList(b.Sub_Genres??b.Subgenres??b.sub_genres),vibes:selectionList(b.Vibes??b.vibes),spice_level:b.Spice_Level,age_range:b.Age_Range,representation:selectionList(b.Representation??b.representation),available_formats:formats,
    word_count:b.Word_Count,page_count:b.Page_Count,series_name:b.Series_Name,series_number:b.Series_Number,book_length_label:b.Book_Length_Label??b.Book_Length??b.book_length_label??"",
    audio_narrators:b.Audiobook_Narrators,audio_link:b.Audiobook_Link,kids_category:b.Kids_Category,co_author_names:contributors.map(x=>x.name).join(", "),original_contributors:contributors,
    retailer_links:{website:b.Website_Link,amazon:b.Amazon_Link,barnes_noble:b.BN_Link,bookfunnel:b.Bookfunnel_Link,kobo:b.Kobo_Link,apple_books:b.Apple_Books_Link,other:b.Other_Link}};
}
export function profilePayload(v:FormRow,original:FormRow):FormRow{
  const email=need(v.email_address,"Contact email");if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new Error("Enter a valid contact email.");
  return {author_name:need(v.author_name,"Author name"),email_address:email,genres:chooseMany(v.genres,GENRES,"genres",original.genres,1),bio:need(v.bio,"Biography"),...Object.fromEntries(profileLinkKeys.map(k=>[k,url(v[k],k)]))};
}
export function bookPayload(v:FormRow,original:FormRow={}):FormRow{
  const formats=chooseMany(v.available_formats,FORMATS,"formats",original.available_formats,1);
  const date=need(v.release_date,"Release date");if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)throw new Error("Choose a valid release date.");
  const seriesName=clean(v.series_name),seriesNumber=optInt(v.series_number,"Series number",1);
  if(Boolean(seriesName)!==Boolean(seriesNumber))throw new Error("Enter both the series name and number, or leave both blank.");
  const coAuthors=selectionList(v.co_author_names).map(name=>normalizeContributors(original.original_contributors).find(x=>x.name.toLowerCase()===name.toLowerCase())??{name,author_id:null,matched:false});
  return {exclusive_requested:validateExclusiveRequest(v),title:need(v.title,"Book title"),description:need(v.description,"Description"),release_date:date,
    primary_genre:choose(v.primary_genre,GENRES,"a primary genre",original.primary_genre,true),
    sub_genres:chooseMany(v.sub_genres,SUBGENRES,"subgenres",original.sub_genres,0,3),
    vibes:chooseMany(v.vibes,VIBES,"vibes",original.vibes,1,3),
    spice_level:choose(v.spice_level,SPICE_LEVELS,"a spice level",original.spice_level,true),
    age_range:choose(v.age_range,AGE_RANGES,"an age range",original.age_range,true),
    representation:chooseMany(v.representation,REPRESENTATION,"representation options",original.representation),
    available_formats:formats,retailer_links:Object.fromEntries(retailerKeys.map(k=>[k,url(v.retailer_links?.[k],k)])),
    word_count:optInt(v.word_count,"Word count"),page_count:optInt(v.page_count,"Page count"),book_length_label:clean(original.book_length_label),
    series_name:seriesName,series_number:seriesNumber,
    audio:{has_audiobook:formats.includes("Audiobook"),narrators:formats.includes("Audiobook")?clean(v.audio_narrators):"",link:formats.includes("Audiobook")?url(v.audio_link,"Audiobook link"):""},
    kids:{category:choose(v.kids_category,KIDS_CATEGORIES,"a youth category",original.kids_category)},co_authors:coAuthors};
}