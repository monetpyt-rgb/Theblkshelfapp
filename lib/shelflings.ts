export const collections = [
 {id:"jungle",name:"The Jungle",models:[["elephant","Elephant"],["panther","Panther"],["leopard","Leopard"],["zebra","Zebra"]]},
 {id:"fantasy",name:"Fantasy",models:[["dragon","Dragon"],["griffin","Griffin"],["phoenix","Phoenix"],["unicorn","Unicorn"]]},
 {id:"classic",name:"Classic",models:[["cat","Cat"],["plant","Plant"],["dog","Dog"],["bunny","Bunny"]]},
 {id:"garage",name:"The Garage",models:[["bike","Bike"],["car","Car"]]},
 {id:"yard",name:"The Yard",models:[["yorkie","Yorkie"],["pitbull","Pitbull"],["rottweiler","Rottweiler"],["cane-corso","Cane Corso"]]}
] as const;
export type GoalOption={kind:string;period:string;label:string;current_value:number;target:number};
export type Shelfling={goal_kind:string;goal_period:string;species:string;name:string;goal_label:string;progress:number;created_at:string;completed_at:string|null};
export type ShelflingDashboard={options:GoalOption[];pets:Shelfling[]};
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
