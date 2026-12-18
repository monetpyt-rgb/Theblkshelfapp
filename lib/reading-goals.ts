/** Private reading goals; only the aggregate snapshot is eligible for sharing. */
export type Goals = {
  monthlyBooks: number; yearlyBooks: number;
  monthlyAuthors: number; yearlyAuthors: number; shared: boolean;
};
export type Completion = { bookId: string; completedOn: string | null };
export type GoalBook = { id: string; title: string; authorId?: string; author: string };
export type GoalSummary = {
  goals: Goals;
  monthlyBooks: number; yearlyBooks: number;
  monthlyAuthors: number; yearlyAuthors: number;
  topAuthors: { name: string; count: number }[];
  undatedBooks: number;
};
export type GoalData = { goals: Goals; completions: Completion[] };
export const emptyGoals: Goals = { monthlyBooks:0, yearlyBooks:0, monthlyAuthors:0, yearlyAuthors:0, shared:false };
export const goalLimits = { monthlyBooks:1000, yearlyBooks:10000, monthlyAuthors:1000, yearlyAuthors:10000 } as const;
export const goalKeys = ["monthlyBooks","yearlyBooks","monthlyAuthors","yearlyAuthors"] as const;
export function localDay(date = new Date()) {
  return [date.getFullYear(), date.getMonth()+1, date.getDate()].map((n,i)=>String(n).padStart(i===0?4:2,"0")).join("-");
}
export function validDay(value: unknown, max = new Date().toISOString().slice(0,10)): value is string {
  if(typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "1900-01-01" || value > max) return false;
  const date = new Date(value+"T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10)===value;
}
export function safeGoals(value: unknown): Goals {
  if(!value || typeof value!=="object" || Array.isArray(value)) throw Error("Choose your reading goals.");
  const row=value as Record<string,unknown>;
  const goals={...emptyGoals};
  for(const key of goalKeys) {
    const n=row[key];
    if(typeof n!=="number" || !Number.isSafeInteger(n) || n<0 || n>goalLimits[key]) throw Error("Enter a whole number within the goal limits.");
    goals[key]=n;
  }
  if(typeof row.shared!=="boolean") throw Error("Choose whether your stats are shared.");
  goals.shared=row.shared;
  return goals;
}
export function readingSummary(data:GoalData, books:GoalBook[], today=localDay()):GoalSummary {
  const month=today.slice(0,7), year=today.slice(0,4);
  const result:GoalSummary={goals:data.goals,monthlyBooks:0,yearlyBooks:0,monthlyAuthors:0,yearlyAuthors:0,topAuthors:[],undatedBooks:0};
  const catalog=new Map(books.map(b=>[b.id,b]));
  const authors=new Map<string,{name:string;count:number;first:string|null;unknown:boolean}>();
  const seen=new Set<string>();
  for(const row of data.completions) {
    if(seen.has(row.bookId)) continue;
    seen.add(row.bookId);
    const day=validDay(row.completedOn,today)?row.completedOn:null;
    if(!day) result.undatedBooks++;
    else {
      if(day.startsWith(month)) result.monthlyBooks++;
      if(day.startsWith(year)) result.yearlyBooks++;
    }
    const book=catalog.get(row.bookId);
    const name=book?.author?.trim();
    if(!book || !name || name==="Independent Author") continue;
    const key=book.authorId?.trim() || name.toLocaleLowerCase();
    const author=authors.get(key)||{name,count:0,first:null,unknown:false};
    author.count++;
    if(!day) author.unknown=true;
    else if(!author.first || day<author.first) author.first=day;
    authors.set(key,author);
  }
  for(const author of authors.values()) {
    // An undated earlier read means a first-read month cannot be established.
    if(!author.first || author.unknown) continue;
    if(author.first.startsWith(month)) result.monthlyAuthors++;
    if(author.first.startsWith(year)) result.yearlyAuthors++;
  }
  result.topAuthors=[...authors.values()].sort((a,b)=>b.count-a.count || a.name.localeCompare(b.name)).slice(0,5).map(({name,count})=>({name,count}));
  return result;
}
