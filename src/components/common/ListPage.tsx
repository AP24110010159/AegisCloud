import {useState} from 'react';import {Download} from 'lucide-react';
export interface Col<T>{k:keyof T&string;l:string}
export function Badge({v}:{v:string}){const c=/Critical|Rejected|Blocked/.test(v)?'bg-red-100 text-red-700':/High|Degraded|Pending|Proposed|Open/.test(v)?'bg-amber-100 text-amber-700':/Healthy|Resolved|Approved|OK|Low/.test(v)?'bg-green-100 text-green-700':/SIM/.test(v)?'bg-cyan-100 text-cyan-700':'bg-slate-200 text-slate-700';return <span className={`px-2 py-0.5 rounded text-xs font-medium ${c}`}>{v}</span>}
export default function ListPage<T extends object>({title,rows,cols,loading,csv,onRow}:{title:string;rows:T[];cols:Col<T>[];loading?:boolean;csv?:boolean;onRow?:(r:T)=>void}){
const [q,setQ]=useState('');const [s,setS]=useState('');const [asc,setAsc]=useState(true);
let r=rows.filter(x=>JSON.stringify(x).toLowerCase().includes(q.toLowerCase()));
if(s)r=[...r].sort((a:any,b:any)=>(a[s]>b[s]?1:-1)*(asc?1:-1));
const exp=()=>{const t=[cols.map(c=>c.l).join(','),...r.map((x:any)=>cols.map(c=>JSON.stringify(x[c.k]??'')).join(','))].join('\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([t],{type:'text/csv'}));a.download=title+'.csv';a.click()};
return <div><div className="flex flex-wrap gap-2 mb-3 items-center"><h1 className="text-xl font-semibold mr-auto">{title}</h1>
<input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search / filter…" className="border rounded px-3 py-1 bg-transparent"/>
{csv&&<button onClick={exp} className="flex gap-1 items-center border rounded px-3 py-1"><Download size={14}/>CSV</button>}</div>
<div className="overflow-x-auto border rounded"><table className="w-full text-sm"><thead className="bg-slate-100 dark:bg-slate-800"><tr>{cols.map(c=><th key={c.k} onClick={()=>{setS(c.k);setAsc(s===c.k?!asc:true)}} className="text-left p-2 cursor-pointer whitespace-nowrap">{c.l}{s===c.k?(asc?' ▲':' ▼'):''}</th>)}</tr></thead>
<tbody>{loading?<tr><td className="p-4" colSpan={cols.length}>Loading…</td></tr>:r.length===0?<tr><td className="p-4" colSpan={cols.length}>No results.</td></tr>:r.map((x:any,i)=><tr key={i} onClick={()=>onRow?.(x)} className="border-t hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">{cols.map(c=><td key={c.k} className="p-2">{/^(health|sev|status|mode|result)$/.test(c.k)?<Badge v={String(x[c.k])}/>:String(x[c.k] ?? '—')}</td>)}</tr>)}</tbody></table></div></div>}
