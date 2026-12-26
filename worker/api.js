import {CURRENT, protocol} from './protocol.js'
import content from '../app/content.json'
import {score} from './score.js'
import {workbook} from './xlsx.js'

const material=protocol(CURRENT)
const orders=['AABB','ABAB','ABBA','BAAB','BABA','BBAA']
function block(){
 let n
 do { n=crypto.getRandomValues(new Uint8Array(1))[0] } while(n>=252)
 return orders[n%orders.length]
}
const headers={'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex'}
const json=(data,status=200,more={})=>Response.json(data,{status,headers:{...headers,...more}})
const error=(message,status=400)=>json({error:message},status)
const completeCookie=cohort=>'recall_'+cohort+'=1; Path=/; Max-Age=5184000; HttpOnly; Secure; SameSite=Lax'
const isDone=req=>/(?:^|;\s*)recall_(formal|pilot)=1(?:;|$)/.test(req.headers.get('cookie')||'')
const settingsSQL="SELECT COALESCE((SELECT paused FROM settings WHERE cohort=?1),0) AS paused, COALESCE((SELECT quota FROM settings WHERE cohort=?1),CASE WHEN ?1='formal' THEN 60 ELSE 10 END) AS quota, (SELECT count(*) FROM responses WHERE submitted IS NOT NULL AND cohort=?1 AND version="+CURRENT+") AS n"
async function state(db,cohort) {
 const {paused,quota,n}=await db.prepare(settingsSQL).bind(cohort).first()
 return {paused:!!paused,quota,n,open:!paused&&n<quota}
}
const unavailable='本轮收卷已暂停或已达到计划份数。感谢你的关注。'
const expired='本次作答已超时或失效，未保存为正式答卷。'
function parseAnswers(x,version) {
 const spec=protocol(version)
 const list=(v,n,ok)=>Array.isArray(v)&&v.length===n&&v.every(ok)
 if(!list(x.q,4,(v,i)=>typeof v==='string'&&content.check[i].slice(1).some((_,j)=>v===String(j))))return null
 if(!list(x.math,spec.math.length,v=>['','对','错'].includes(v))||typeof x.hidden!=='boolean')return null
 const turns=version===1?spec.secs.map(()=>'auto'):x.turns
 if(!list(turns,4,t=>t==='auto'||t==='manual'))return null
 if(version===CURRENT && turns[1]==='manual' && x.math.some(a=>!a))return null
 if(!list(x.times,4,(ms,i)=>Number.isInteger(ms)&&ms>=0&&ms<10800000&&
    (turns[i]==='manual'?ms<=spec.secs[i]*1000:ms>=spec.secs[i]*1000-200)))return null
 if(![x.raw1,x.raw2].every(s=>typeof s==='string'&&s.length<=360&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(s)))return null
 return {raw1:x.raw1.trim(),raw2:x.raw2.trim(),q:x.q,math:x.math,times:x.times,turns,hidden:x.hidden}
}
export async function results(db,cohort,version=CURRENT) {
 const all=[]
 let lastRow=0
 // Keep each read below D1's per-response size limit.
 for(;;) {
  const {results:rows}=await db.prepare('SELECT rowid AS seq,arm,started,submitted,payload FROM responses WHERE cohort=? AND submitted IS NOT NULL AND version=? AND rowid>? ORDER BY rowid LIMIT 250').bind(cohort,version,lastRow).all()
  for(const row of rows) {
    lastRow=row.seq
    const r={...JSON.parse(row.payload),version,arm:row.arm,started:row.started,submitted:row.submitted}
    all.push({...r,...score(r)})
  }
  if(rows.length<250)break
 }
 return all.sort((a,b)=>a.submitted-b.submitted)
}
// The comparison is computed after the save, and never stored with research data.
async function receipt(db,cohort,row) {
 const body={ok:true}
 if(row.version>=2) {
   try {
     const own=score({...JSON.parse(row.payload),arm:row.arm,version:row.version})
     const total=own.a.length+own.newly.length
     const previous=(await results(db,cohort,row.version)).filter(r=>r.submitted<row.submitted)
     const lower=previous.filter(r=>r.a.length+r.newly.length<total).length
     // Nonempty comparisons count ties in the denominator only. null means first.
     body.surpassed=previous.length?Math.floor(100*lower/previous.length):null
   } catch {
     // A missing comparison must not make a saved response look unsubmitted.
     console.warn('Comparison unavailable for saved response')
   }
 }
 return json(body,200,{'Set-Cookie':completeCookie(cohort)})
}
export function stats(all) {
 return ['A','B'].map(arm=>{
   const g=all.filter(r=>r.arm===arm)
   const pass=g.filter(r=>!r.problems.length)
   const mean=k=>pass.length?Math.round(100*pass.reduce((s,r)=>s+r[k].length,0)/pass.length)/100:null
   return {arm,n:g.length,eligible:pass.length,flagged:pass.filter(r=>r.flags.length).length,first:mean('a'),extra:mean('newly'),mistakes:mean('err'),categories:mean('cat')}
 })
}
export async function handle(req,env) {
 try {
  const db=env.DB, url=new URL(req.url), path=url.pathname.replace(/\/$/,'')
  const cohort=url.searchParams.get('cohort')||'formal'
  if(!['pilot','formal'].includes(cohort))return error('无效问卷')
  const post=req.method==='POST'
  if(post&&(req.headers.get('X-Task-Request')!=='1'||!req.headers.get('content-type')?.startsWith('application/json')||['cross-site','same-site'].includes(req.headers.get('Sec-Fetch-Site'))))return error('请从问卷页面提交',403)
  let x={}
  if(post){
    if(Number(req.headers.get('Content-Length'))>10000)return error('请求过长',413)
    try {const body=await req.text();if(body.length>8000)return error('请求过长',413);x=JSON.parse(body)} catch{return error('无法读取请求')}
    if(!x||typeof x!=='object'||Array.isArray(x))return error('无效请求')
  }
  if(path==='/api/state'&&!post){
    const s=await state(db,cohort)
    return json({open:s.open,completed:isDone(req)})
  }
  const now=Date.now()
  if(path==='/api/start'&&post) {
    if(x.version!==CURRENT)return error('问卷已更新，请刷新页面后重新开始。',409)
    if(x.consent!==true)return error('需要自愿同意')
    if(isDone(req))return error('此浏览器已完成过本实验，请勿重复参加。',409)
    if(!(await state(db,cohort)).open)return error(unavailable,409)
    const token=crypto.randomUUID()
    // D1 batches are transactional. Separate queues by cohort and consume one
    // slot per start, even if that participant later exits or times out.
    await db.batch([
      db.prepare('DELETE FROM responses WHERE submitted IS NULL AND started<?').bind(now-10800000),
      db.prepare(`INSERT INTO assignment_blocks(cohort,remaining) VALUES(?,?)
        ON CONFLICT(cohort) DO UPDATE SET remaining=CASE
         WHEN length(assignment_blocks.remaining)=1 THEN excluded.remaining
         ELSE substr(assignment_blocks.remaining,2) END`).bind(cohort,block()),
      db.prepare(`INSERT INTO responses(token,cohort,arm,started,version)
        SELECT ?,cohort,substr(remaining,1,1),?,? FROM assignment_blocks WHERE cohort=?`).bind(token,now,CURRENT,cohort)
    ])
    const {arm}=await db.prepare('SELECT arm FROM responses WHERE token=?').bind(token).first()
    return json({token,words:material.words,cues:arm==='B'?Object.keys(material.cats):[]})
  }
  if((path==='/api/submit'||path==='/api/exit')&&post) {
    if(typeof x.token!=='string'||!/^[a-f0-9-]{36}$/.test(x.token))return error(expired,410)
    if(path==='/api/exit'){
      await db.prepare('DELETE FROM responses WHERE token=? AND cohort=? AND submitted IS NULL').bind(x.token,cohort).run()
      return json({ok:true})
    }
    const find=()=>db.prepare('SELECT started,submitted,version,arm,payload FROM responses WHERE token=? AND cohort=?').bind(x.token,cohort).first()
    const item=await find()
    if(!item)return error(expired,410)
    if(item.submitted)return receipt(db,cohort,item)
    if(isDone(req))return error('此浏览器已完成过本实验。',409)
    const payload=parseAnswers(x,item.version)
    if(!payload)return error('填写内容不完整，请检查确认项。')
    const observed=payload.times.reduce((sum,n)=>sum+n,0)
    if(now-item.started+1500<observed)return error('计时尚未同步，请稍后再提交。',409)
    if(now-item.started>10800000)return error(expired,410)
    // Quota, pause and idempotency are enforced by one atomic update.
    const saved=JSON.stringify(payload)
    const changed=await db.prepare('UPDATE responses SET submitted=?2,payload=?3 WHERE token=?4 AND cohort=?1 AND submitted IS NULL AND EXISTS (SELECT 1 FROM ('+settingsSQL+') AS s WHERE s.paused=0 AND (responses.version<'+CURRENT+' OR s.n<s.quota))').bind(cohort,now,saved,x.token).run()
    if(changed.meta.changes===1)return receipt(db,cohort,{...item,submitted:now,payload:saved})
    const existing=await find()
    if(existing?.submitted)return receipt(db,cohort,existing)
    return error(unavailable+' 本次未收录。',409)
  }
  if(path!=='/api/manage'&&path!=='/api/export')return error('没有这一页',404)
  const email=req.headers.get('oai-authenticated-user-email')?.trim().toLowerCase()
  if(!email||!req.headers.get('oai-authenticated-user-id'))return error('请用站点所有者的 ChatGPT 账号登录。',401)
  if(!env.OWNER_EMAIL||email!==env.OWNER_EMAIL.trim().toLowerCase())return error('仅站点所有者可以管理问卷。',403)
  if(path==='/api/manage'&&post){
    if(!Number.isInteger(x.quota)||x.quota<1||x.quota>2000||typeof x.paused!=='boolean')return error('目标份数请输入 1 至 2000 的整数。')
    await db.prepare('INSERT INTO settings(cohort,paused,quota) VALUES(?,?,?) ON CONFLICT(cohort) DO UPDATE SET paused=excluded.paused,quota=excluded.quota').bind(cohort,Number(x.paused),x.quota).run()
  } else if(post)return error('不支持此操作',405)
  const requested=path==='/api/export'?url.searchParams.get('version'):null
  if(requested!==null&&!['1','2',String(CURRENT)].includes(requested))return error('无效问卷版本')
  const version=requested===null?CURRENT:Number(requested)
  const rows=await results(db,cohort,version), groups=stats(rows)
  if(path==='/api/export'){
    const bytes=workbook(rows,groups,cohort,now,version)
    const date=new Date(now+8*3600000).toISOString().slice(0,10)
    const name=(cohort==='pilot'?'预测试':'正式问卷')+(version===1?'-原16词-':version===2?'-10词2题-':'-10词3题-')+rows.length+'份-'+date+'.xlsx'
    return new Response(bytes,{headers:{...headers,'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':"attachment; filename=\"word-recall-"+cohort+".xlsx\"; filename*=UTF-8''"+encodeURIComponent(name)}})
  }
  const old=await db.prepare('SELECT count(CASE WHEN version=1 THEN 1 END) AS legacy, count(CASE WHEN version=2 THEN 1 END) AS two FROM responses WHERE cohort=? AND submitted IS NOT NULL AND version<?').bind(cohort,CURRENT).first()
  return json({...await state(db,cohort),groups,legacy:old.legacy,two:old.two,updated:now})
 } catch {
  return error('暂时无法连接收卷服务，请稍后重试。',503)
 }
}