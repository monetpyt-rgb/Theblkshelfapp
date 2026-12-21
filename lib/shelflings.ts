export const collections = [
 {id:"jungle",name:"The Jungle",models:[["elephant","Elephant"],["panther","Panther"],["leopard","Leopard"],["zebra","Zebra"]]},
 {id:"fantasy",name:"Fantasy",models:[["dragon","Dragon"],["griffin","Griffin"],["phoenix","Phoenix"],["unicorn","Unicorn"]]},
 {id:"classic",name:"Classic",models:[["cat","Cat"],["plant","Plant"],["dog","Dog"],["bunny","Bunny"]]},
 {id:"garage",name:"The Garage",models:[["bike","Bike"],["car","Car"]]},
 {id:"yard",name:"The Yard",models:[["yorkie","Yorkie"],["pitbull","Pitbull"],["rottweiler","Rottweiler"],["cane-corso","Cane Corso"]]}
] as const;
export type GoalOption={kind:string;period:string;label:string;current_value:number;target:number};
export type Shelfling={goal_kind:string;goal_period:string;species:string;name:string;goal_label:string;progress:number;created_at:string;completed_at:string|null;awakened_at?:string|null;last_fed_on?:string|null;fed_today?:boolean;feed_count?:number;legacy_goal?:boolean};
export type DailyCare={day:string;complete:boolean;target:number;value:number;rest_day?:boolean};
export type ShelflingDashboard={options:GoalOption[];pets:Shelfling[];care?:DailyCare};
export type ShelflingFood={label:string;emoji:string;action:string};
const plantFood={label:"Leafy greens",emoji:"🥬",action:"Fed"};
const meatFood={label:"Meat",emoji:"🍖",action:"Fed"};
const dogFood={label:"Meaty kibble",emoji:"🍖",action:"Fed"};
const oilFood={label:"Oil can",emoji:"",action:"Oiled"};
export const foods:Record<string,ShelflingFood>={
 elephant:plantFood,panther:meatFood,leopard:meatFood,zebra:{label:"Fresh grass",emoji:"🌿",action:"Fed"},
 dragon:meatFood,griffin:meatFood,phoenix:{label:"Fire berries",emoji:"🍒",action:"Fed"},unicorn:{label:"Apple",emoji:"🍎",action:"Fed"},
 cat:{label:"Fish",emoji:"🐟",action:"Fed"},plant:{label:"Water",emoji:"💧",action:"Watered"},dog:dogFood,bunny:{label:"Carrot",emoji:"🥕",action:"Fed"},
 bike:oilFood,car:oilFood,yorkie:dogFood,pitbull:dogFood,rottweiler:dogFood,"cane-corso":dogFood
};
export function foodFor(species:string):ShelflingFood{return foods[species]||meatFood;}
export function petAppearance(pet:Shelfling) {
 const stage=stageFor(pet.progress);
 // Old server responses remain displayable during a deployment; null means explicitly asleep.
 const awake=pet.awakened_at===undefined?stage>0:!!pet.awakened_at;
 const garage=pet.species==="car"||pet.species==="bike";
 return {stage,awake,garage,modelStage:!awake?0:stage===0&&!garage?1:stage,mini:awake&&stage===0&&!garage};
}
export const stages=["Starting out","Growing","Halfway there","Almost there","Fully evolved"] as const;
export function goalPercent(value:number, target:number):number { return target>0&&Number.isFinite(value)&&Number.isFinite(target)?Math.max(0,Math.min(100,Math.floor(100*value/target))):0; }
export function stageFor(progress:number):number {return Math.max(0,Math.min(4,Math.floor((Number.isFinite(progress)?progress:0)/25)));}
export function modelFor(species:string) {
 for(const collection of collections){const row=collection.models.findIndex(m=>m[0]===species);if(row>=0)return {id:collection.id,name:collection.models[row][1],row,rows:collection.models.length};}
 return null;
}
export const optionKey=(kind:string,period:string)=>kind+"|"+period;
export function validWords(value:string,allowBlank=false):number {
 if(allowBlank&&value.trim()==="")return 0;
 if(!/^\d+$/.test(value))throw new Error("Enter a whole number of words.");
 const n=Number(value);if(!Number.isSafeInteger(n)||n<0||n>1000000)throw new Error("Enter between 0 and 1,000,000 words.");
 return n;
}

export const SHELFLING_CARE_CHANGED="blk-shelfling-care-changed";
