export const shelfSections = ["Favorites", "Want to Read", "Reading", "Finished"] as const;
export type ShelfSection = typeof shelfSections[number];
export const finishes = ["Walnut", "Espresso", "White oak", "Blush", "Black"] as const;
export const walls = ["Warm wood", "Cream", "Olive", "Botanical", "Midnight"] as const;
export const decorKinds = ["Plant", "Candle", "Bookend", "Frame", "Blanket"] as const;
export type DecorKind = typeof decorKinds[number];
export type Placement = {kind:DecorKind; section:ShelfSection; side:"left"|"right"};
export type ShelfStyle = {
  version:1;
  finish:typeof finishes[number]; wall:typeof walls[number];
  lights:boolean; view:"shelf"|"list";
  decor:Placement[];
  order:Partial<Record<ShelfSection,string[]>>;
  pet:{key:string; section:ShelfSection; side:"left"|"right"}|null;
};
export const defaultShelfStyle: ShelfStyle = {
  version:1,finish:"Walnut",wall:"Warm wood",lights:true,view:"shelf",
  decor:[{kind:"Plant",section:"Favorites",side:"left"},{kind:"Candle",section:"Want to Read",side:"right"}],
  order:{},pet:null,
};
function obj(v:unknown):Record<string,unknown> {
 return v && typeof v==="object" && !Array.isArray(v) ? v as Record<string,unknown> : {};
}
function pick<T extends string>(v:unknown,items:readonly T[],fallback:T):T {
 return items.includes(v as T)?v as T:fallback;
}
function section(v:unknown):v is ShelfSection { return shelfSections.includes(v as ShelfSection); }
export function cleanShelfStyle(v:unknown):ShelfStyle {
 const x=obj(v), raw=obj(x.order), order:ShelfStyle["order"]={};
 for(const key of shelfSections) if(Array.isArray(raw[key])) {
  order[key]=Array.from(new Set((raw[key] as unknown[]).filter((id):id is string=>typeof id==="string"&&id.length>0&&id.length<=160))).slice(0,1500);
 }
 const decor:Placement[]=[];
 if(Array.isArray(x.decor)) for(const entry of x.decor.slice(0,12)){
  const d=obj(entry);
  if(!decorKinds.includes(d.kind as DecorKind)||!section(d.section)) continue;
  const p:Placement={kind:d.kind as DecorKind,section:d.section,side:d.side==="right"?"right":"left"};
  if(!decor.some(i=>i.kind===p.kind&&i.section===p.section)) decor.push(p);
 }
 const p=obj(x.pet);
 const pet=typeof p.key==="string"&&p.key.length>0&&p.key.length<=250&&section(p.section)?{key:p.key,section:p.section,side:p.side==="right"?"right" as const:"left" as const}:null;
 return {version:1,finish:pick(x.finish,finishes,defaultShelfStyle.finish),wall:pick(x.wall,walls,defaultShelfStyle.wall),
  lights:typeof x.lights==="boolean"?x.lights:defaultShelfStyle.lights,view:x.view==="list"?"list":"shelf",
  decor:Array.isArray(x.decor)?decor:defaultShelfStyle.decor,order,pet};
}
export function orderBooks<T extends {id:string}>(books:readonly T[],preferred:readonly string[]=[]):T[] {
 const ranks=new Map(preferred.map((id,index)=>[id,index]));
 return [...books].sort((a,b)=>(ranks.get(a.id)??Number.MAX_SAFE_INTEGER)-(ranks.get(b.id)??Number.MAX_SAFE_INTEGER));
}
export function moveBook(ids:readonly string[],from:string,to:string):string[] {
 const next=[...ids],i=next.indexOf(from),j=next.indexOf(to);
 if(i<0||j<0||i===j)return next;
 next.splice(i,1); next.splice(j,0,from); return next;
}
