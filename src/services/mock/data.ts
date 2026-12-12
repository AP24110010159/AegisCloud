import type {Service,Incident,Anomaly,Plan,Audit,Evaluation} from '../../types';
// ALL DATA BELOW IS SIMULATED SAMPLE DATA, NOT REAL MEASUREMENTS.
export const services:Service[]=[
{id:'svc-gw',name:'API Gateway',ns:'prod',pods:3,desired:3,available:3,cpu:42,mem:51,rps:310,err:0.4,p95:120,health:'Healthy',deps:'Orders Service'},
{id:'svc-ord',name:'Orders Service',ns:'prod',pods:3,desired:3,available:2,cpu:81,mem:63,rps:190,err:2.1,p95:480,health:'Degraded',deps:'Payments Service'},
{id:'svc-pay',name:'Payments Service',ns:'prod',pods:2,desired:2,available:1,cpu:93,mem:88,rps:85,err:6.8,p95:1250,health:'Critical',deps:'-'}];
export const incidents:Incident[]=[
{id:'INC-001',title:'Sustained high CPU',service:'Payments Service',sev:'Critical',method:'Isolation Forest',ts:'2026-01-10 10:02',status:'Open',plan:'PLN-001'},
{id:'INC-002',title:'Latency increase',service:'Orders Service',sev:'High',method:'Threshold baseline',ts:'2026-01-10 10:07',status:'Investigating',plan:'PLN-002'},
{id:'INC-003',title:'Pod restart spike',service:'API Gateway',sev:'Low',method:'Threshold baseline',ts:'2026-01-09 22:40',status:'Resolved',plan:'-'}];
export const anomalies:Anomaly[]=[
{id:'AN-1',metric:'cpu_utilization',service:'Payments Service',score:0.82,sev:'Critical',ts:'2026-01-10 10:01',model:'Isolation Forest',why:'CPU rose well above the recent baseline; this metric window was flagged as anomalous. The score is an anomaly score, not a failure probability.'},
{id:'AN-2',metric:'p95_latency',service:'Orders Service',score:0.64,sev:'High',ts:'2026-01-10 10:06',model:'Statistical threshold',why:'Latency exceeded the configured threshold for consecutive windows.'}];
export const plans:Plan[]=[
{id:'PLN-001',incident:'INC-001',service:'Payments Service',action:'Bounded replica scaling (2→3, max 4)',reason:'Sustained CPU anomaly on a critical service',risk:0.3,status:'Proposed',weights:{Severity:0.3,'Anomaly evidence':0.25,'Service criticality':0.2,'Action risk':0.15,'Dependency impact':0.1}},
{id:'PLN-002',incident:'INC-002',service:'Orders Service',action:'Roll back to previous Deployment revision',reason:'Latency rose after latest rollout',risk:0.6,status:'Proposed',weights:{Severity:0.3,'Anomaly evidence':0.25,'Service criticality':0.2,'Action risk':0.15,'Dependency impact':0.1}}];
export const audit:Audit[]=[{ts:'2026-01-10 10:03',user:'demo.admin',role:'Administrator',action:'Plan generated',ref:'PLN-001',result:'OK',mode:'SIMULATED'}];
export const evaluation:Evaluation[]=[
{model:'Isolation Forest',version:'-',dataset:'Awaiting experiments',precision:'Awaiting experiments',recall:'Awaiting experiments',f1:'Awaiting experiments',fpr:'Awaiting experiments'},
{model:'Statistical threshold',version:'-',dataset:'Awaiting experiments',precision:'Awaiting experiments',recall:'Awaiting experiments',f1:'Awaiting experiments',fpr:'Awaiting experiments'}];
export const series=Array.from({length:24},(_,i)=>({t:`${i}:00`,cpu:Math.round(45+25*Math.sin(i/3)+i),mem:Math.round(50+10*Math.cos(i/4)+i/2),lat:Math.round(200+120*Math.sin(i/5)+i*8)}));
