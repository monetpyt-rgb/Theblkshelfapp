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
// Complete presets reuse the original shelf materials and artwork. Materials are global;
// the two coordinated ornaments replace only the currently selected section's decor.
export const shelfThemes = [
 {name:"Coquette Corner",finish:"Rose satin",wall:"Rose floral",trim:"Pearl ribbon",lightStyle:"Pink hearts",decor:["Satin bow","Peonies"]},
 {name:"Lavender Haze",finish:"Lilac",wall:"Lavender floral",trim:"Lavender arch",lightStyle:"Pearl globes",decor:["Butterfly","Crystal"]},
 {name:"Golden Hour",finish:"Honey oak",wall:"Amber weave",trim:"Rattan",lightStyle:"Warm fairy",decor:["Amber glass","Iced coffee"]},
 {name:"Emerald Escape",finish:"Emerald",wall:"Tropical leaves",trim:"Gold inlay",lightStyle:"Warm strip",decor:["Plant","Golden bookend"]},
 {name:"Midnight Muse",finish:"Midnight plum",wall:"Starry sky",trim:"Celestial",lightStyle:"Golden stars",decor:["Moon lamp","Crystal"]},
 {name:"Cream & Cozy",finish:"Ivory",wall:"Natural linen",trim:"Cottage curve",lightStyle:"Warm fairy",decor:["Blanket","Bookish mug"]},
 {...shelfLooks[0],decor:["Leather armchair","Brass desk lamp"]},
 {...shelfLooks[1],decor:["Headphone stand","Vinyl records"]},
 {...shelfLooks[2],decor:["Classic car","Mini sneaker"]},
 {...shelfLooks[3],decor:["Chess pieces","Vintage globe"]},
] as const satisfies readonly ({name:string;decor:readonly [DecorKind,DecorKind]}&Pick<ShelfStyle,"finish"|"wall"|"trim"|"lightStyle">)[];
export type ShelfTheme = typeof shelfThemes[number];
export function applyShelfTheme(style:ShelfStyle,theme:ShelfTheme,section:ShelfSection):ShelfStyle {
 return {...style,finish:theme.finish,wall:theme.wall,trim:theme.trim,lightStyle:theme.lightStyle,lights:true,
  decor:[...style.decor.filter(d=>d.section!==section),{kind:theme.decor[0],section,side:"left"},{kind:theme.decor[1],section,side:"right"}]};
}
export function isShelfTheme(style:ShelfStyle,theme:ShelfTheme,section:ShelfSection):boolean {
 const decor=style.decor.filter(d=>d.section===section);
 return style.finish===theme.finish&&style.wall===theme.wall&&style.trim===theme.trim&&style.lightStyle===theme.lightStyle&&style.lights&&
  decor.length===2&&decor.some(d=>d.kind===theme.decor[0]&&d.side==="left")&&decor.some(d=>d.kind===theme.decor[1]&&d.side==="right");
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
// Relative linear scale on a shelf and on its shared image; the original crop stays intact.
export function decorScale(kind:DecorKind):number {
 return kind==="Candle"?0.52:kind==="Candle trio"?0.65:1;
}
export const lavenderGarlandSrc = "/reading-shelf-lavender-garland.webp";
export const textureWalls = ["Rose floral","Lavender floral","Amber weave","Tropical leaves","Starry sky","Natural linen"] as const;
export const collectorWalls = ["Cognac leather","Slate concrete","Red brick","Sand linen"] as const;
export function wallTexture(wall:ShelfStyle["wall"]) {
 const index=textureWalls.indexOf(wall as typeof textureWalls[number]);
 if(index>=0)return {src:"/reading-shelf-wallpapers.png",cols:2,rows:3,col:index%2,row:Math.floor(index/2)};
 const collector=collectorWalls.indexOf(wall as typeof collectorWalls[number]);
 return collector<0?null:{src:"/reading-shelf-collector-walls.png",cols:2,rows:2,col:collector%2,row:Math.floor(collector/2)};
}

// Calibrated alpha crops for all ninety shelf-only growth stages and their beds or pads.
type ShelfPetAtlas={width:number;height:number;bounds:readonly (readonly [number,number,number,number])[]};
const shelfPetAtlases:Record<string,ShelfPetAtlas>={"classic":{"width":1402,"height":1122,"bounds":[[22,133,254,144],[297,75,261,202],[579,48,262,229],[861,20,248,256],[1130,11,251,265],[63,405,160,145],[353,370,158,181],[626,335,172,214],[890,306,192,242],[1137,302,252,246],[16,691,257,144],[296,636,254,199],[574,600,267,234],[861,582,244,252],[1125,569,262,264],[15,961,259,148],[294,921,261,188],[573,892,265,217],[857,864,249,245],[1125,851,267,258]]},"fantasy":{"width":1402,"height":1122,"bounds":[[17,62,230,203],[295,52,237,214],[578,63,226,201],[843,35,247,231],[1128,22,261,244],[12,340,247,205],[282,321,261,225],[570,317,242,229],[841,302,254,245],[1122,298,274,248],[18,613,231,199],[291,595,245,217],[569,593,239,218],[841,579,260,234],[1122,581,273,232],[13,910,244,185],[289,846,243,249],[564,842,243,253],[841,842,251,253],[1124,842,264,254]]},"yard":{"width":1402,"height":1122,"bounds":[[16,137,252,138],[295,61,238,214],[562,35,248,240],[841,15,260,260],[1125,18,266,257],[12,406,262,145],[295,331,246,220],[561,303,263,248],[841,300,269,251],[1125,305,267,245],[10,683,267,152],[289,608,254,227],[561,585,263,249],[841,576,273,258],[1122,579,274,253],[4,955,274,156],[292,886,252,225],[561,863,262,249],[841,854,272,257],[1122,859,278,252]]},"garage":{"width":1984,"height":793,"bounds":[[20,55,366,315],[417,59,364,310],[812,44,360,325],[1204,46,365,323],[1601,54,370,315],[19,474,368,259],[416,482,366,251],[810,495,364,238],[1202,503,369,230],[1599,501,375,232]]},"jungle":{"width":1402,"height":1122,"bounds":[[12,113,243,164],[296,70,234,207],[574,50,246,227],[849,46,243,231],[1131,25,259,252],[17,381,236,164],[293,353,244,192],[569,333,250,210],[846,329,259,213],[1125,315,265,228],[11,670,241,155],[294,626,237,198],[565,602,248,221],[846,590,257,230],[1128,591,264,229],[16,936,237,167],[298,882,230,221],[570,860,236,243],[844,855,245,248],[1125,853,263,250]]}};
export function shelfPetSprite(model:{id:string;row:number},stage:number){
 const atlas=shelfPetAtlases[model.id],crop=atlas?.bounds[model.row*5+stage];
 if(!atlas||!crop||stage<0||stage>4||!Number.isInteger(stage))return null;
 const [x,y,width,height]=crop;return {src:"/reading-shelf-pet-"+model.id+".webp",atlasWidth:atlas.width,atlasHeight:atlas.height,x,y,width,height};
}
export function shelfPetScale(stage:number,mini=false){return mini ? 0.7 : ([0.75,0.82,0.9,0.95,1][stage]??1);}
