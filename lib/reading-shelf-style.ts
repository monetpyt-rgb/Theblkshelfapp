export const shelfSections = ["Favorites", "Want to Read", "Reading", "Finished"] as const;
export type ShelfSection = typeof shelfSections[number];
export const finishes = ["Walnut", "Espresso", "White oak", "Blush", "Black", "Rose satin", "Lilac", "Honey oak", "Emerald", "Midnight plum", "Ivory", "Cognac walnut", "Graphite", "Industrial oak", "Deep forest"] as const;
export const walls = ["Warm wood", "Cream", "Olive", "Botanical", "Midnight", "Rose floral", "Lavender floral", "Amber weave", "Tropical leaves", "Starry sky", "Natural linen", "Cognac leather", "Slate concrete", "Red brick", "Sand linen"] as const;
export const trims = ["Classic", "Pearl ribbon", "Lavender arch", "Rattan", "Gold inlay", "Celestial", "Cottage curve", "Antique brass", "Brushed steel", "Industrial rivets", "Heritage frame"] as const;
export const lightStyles = ["Warm fairy", "Pearl globes", "Pink hearts", "Golden stars", "Warm strip", "Cool blue strip", "Vintage amber"] as const;
export const originalDecor = ["Plant", "Candle", "Bookend", "Frame", "Blanket"] as const;
export const treasureDecor = ["Satin bow", "Peonies", "Iced coffee", "Bookish mug", "Teddy bear", "Moon lamp", "Crystal", "Perfume", "Mini record player", "Tiny tote", "Candle trio", "Butterfly", "Snow globe", "Book stack", "Golden bookend", "Trailing ivy"] as const;
export const collectorDecor = ["Mini sneaker", "Leather armchair", "Headphone stand", "Chess pieces", "Basketball", "Classic car", "Watch stand", "Vintage camera", "Amber glass", "Brass desk lamp", "Vintage globe", "Travel tumbler", "Leather chest", "Black mug", "Vinyl records", "Cologne"] as const;
export const decorKinds = [...originalDecor, ...treasureDecor, ...collectorDecor] as const;
export const decorLimit = decorKinds.length * shelfSections.length;
export type DecorKind = typeof decorKinds[number];
export type Placement = {kind:DecorKind; section:ShelfSection; side:"left"|"right"};
export type ShelfStyle = {
  version:1;
  finish:typeof finishes[number]; wall:typeof walls[number];
  trim:typeof trims[number]; lightStyle:typeof lightStyles[number];
  lights:boolean; view:"shelf"|"list";
  decor:Placement[];
  order:Partial<Record<ShelfSection,string[]>>;
  pet:{key:string; section:ShelfSection; side:"left"|"right"}|null;
};
export const shelfLooks = [
 {name:"The Study",finish:"Cognac walnut",wall:"Cognac leather",trim:"Antique brass",lightStyle:"Warm strip"},
 {name:"Midnight Club",finish:"Graphite",wall:"Slate concrete",trim:"Brushed steel",lightStyle:"Cool blue strip"},
 {name:"The Garage",finish:"Industrial oak",wall:"Red brick",trim:"Industrial rivets",lightStyle:"Vintage amber"},
 {name:"The Gentleman",finish:"Deep forest",wall:"Sand linen",trim:"Heritage frame",lightStyle:"Warm strip"},
] as const satisfies readonly ({name:string}&Pick<ShelfStyle,"finish"|"wall"|"trim"|"lightStyle">)[];
export type ShelfLook = typeof shelfLooks[number];
export function applyShelfLook(style:ShelfStyle,look:ShelfLook):ShelfStyle {
 // Style only: the reader's books, ornaments, preferences and Shelfling are never replaced.
 return {...style,finish:look.finish,wall:look.wall,trim:look.trim,lightStyle:look.lightStyle,lights:true};
}
export const defaultShelfStyle: ShelfStyle = {
  version:1,finish:"Walnut",wall:"Warm wood",trim:"Classic",lightStyle:"Warm fairy",lights:true,view:"shelf",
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
 if(Array.isArray(x.decor)) for(const entry of x.decor.slice(0,decorLimit)){
  const d=obj(entry);
  if(!decorKinds.includes(d.kind as DecorKind)||!section(d.section)) continue;
  const p:Placement={kind:d.kind as DecorKind,section:d.section,side:d.side==="right"?"right":"left"};
  if(!decor.some(i=>i.kind===p.kind&&i.section===p.section)) decor.push(p);
 }
 const p=obj(x.pet);
 const pet=typeof p.key==="string"&&p.key.length>0&&p.key.length<=250&&section(p.section)?{key:p.key,section:p.section,side:p.side==="right"?"right" as const:"left" as const}:null;
 return {version:1,finish:pick(x.finish,finishes,defaultShelfStyle.finish),wall:pick(x.wall,walls,defaultShelfStyle.wall),
  trim:pick(x.trim,trims,defaultShelfStyle.trim),lightStyle:pick(x.lightStyle,lightStyles,defaultShelfStyle.lightStyle),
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

// Actual alpha bounds in each atlas; the crop removes invisible margins so each item rests on the wood.
const originalBounds = [[21,165,400,400,17],[511,207,293,336,0],[930,166,323,386,0],[1337,172,322,379,0],[1739,233,412,303,0]] as const;
const treasureBounds = [[23,56,269,235,0],[327,18,289,287,0],[690,41,189,253,0],[967,66,270,224,0],[41,332,245,285,0],[352,327,241,291,0],[643,348,283,253,0],[982,322,247,287,0],[21,648,276,276,0],[340,638,261,284,0],[653,651,262,274,0],[960,659,278,261,0],[43,956,229,280,0],[314,1003,312,198,0],[649,971,263,243,0],[941,954,304,278,31]] as const;
// Each collector crop uses the measured alpha bounds of its isolated object.
const collectorBounds = [[23,86,271,192,0],[336,60,269,238,0],[678,34,213,272,0],[992,41,213,255,0],[51,350,212,258,0],[315,408,312,163,0],[677,335,219,271,0],[956,391,282,189,0],[61,691,198,227,0],[362,637,238,289,0],[688,637,200,291,0],[1024,648,149,273,0],[19,1015,279,191,0],[358,1002,252,219,0],[646,970,271,262,0],[1000,968,200,261,0]] as const;
const collectorAtlasSize = 1254;
export function decorSprite(kind:DecorKind) {
 const i=decorKinds.indexOf(kind);
 const original=i<originalDecor.length,collector=i>=originalDecor.length+treasureDecor.length;
 const [x,y,width,height,overhang]=(original?originalBounds[i]:collector?collectorBounds[i-originalDecor.length-treasureDecor.length]:treasureBounds[i-originalDecor.length])??originalBounds[0];
 return {src:original?"/reading-shelf-decor.png":collector?"/reading-shelf-collectors.png":"/reading-shelf-treasures.png",atlasWidth:original?2172:collector?collectorAtlasSize:1254,atlasHeight:original?724:collector?collectorAtlasSize:1254,x,y,width,height,overhang};
}
export const textureWalls = ["Rose floral","Lavender floral","Amber weave","Tropical leaves","Starry sky","Natural linen"] as const;
export const collectorWalls = ["Cognac leather","Slate concrete","Red brick","Sand linen"] as const;
export function wallTexture(wall:ShelfStyle["wall"]) {
 const index=textureWalls.indexOf(wall as typeof textureWalls[number]);
 if(index>=0)return {src:"/reading-shelf-wallpapers.png",cols:2,rows:3,col:index%2,row:Math.floor(index/2)};
 const collector=collectorWalls.indexOf(wall as typeof collectorWalls[number]);
 return collector<0?null:{src:"/reading-shelf-collector-walls.png",cols:2,rows:2,col:collector%2,row:Math.floor(collector/2)};
}
