// Local, isolated smoke test. No network, live records or real identities.
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {handle} from '../worker/api.js'
const sqlite=new DatabaseSync(':memory:')
sqlite.exec(readFileSync('drizzle/0000_responses.sql','utf8'))
const originalID=crypto.randomUUID()
sqlite.prepare('INSERT INTO responses(token,cohort,arm,started) VALUES (?,?,?,?)').run(originalID,'formal','A',Date.now()-160000)
sqlite.exec(readFileSync('drizzle/0001_version.sql','utf8'))
const DB={
 prepare(sql) {
   const st=sqlite.prepare(sql)
   let params=[]
   const stmt={bind(...args){
       params=sql.includes('?1')?[Object.fromEntries(args.map((a,i)=>[i+1,a]))]:args
       return stmt
     }, run(){return {meta:st.run(...params)}},first(){return st.get(...params)},all(){return {results:st.all(...params)}}}
   return stmt
 },batch(items){return items.map(s=>s.run())}
}
const env={DB,OWNER_EMAIL:'owner@sites.test'}
const owner={'oai-authenticated-user-id':'stub','oai-authenticated-user-email':env.OWNER_EMAIL}
const req=(path,body,headers={})=>handle(new Request("https://local.test/api/"+path,{
 headers:{'Content-Type':'application/json','X-Task-Request':'1',...headers},method:body?'POST':'GET',
 body:body?JSON.stringify(body):undefined
}),env)
const original={raw1:'菠萝，菠萝 二胡 茄子',raw2:'菠萝 书柜，书柜 玫瑰、苹果 橡皮毛衣 樱桃 苹果',q:['0','0','0','1'],hidden:false,math:['对','错','错','对'],times:[25000,20000,60000,40000]}
const payload={raw1:'苹果，苹果 钢琴 熊猫',raw2:'苹果 铅笔，铅笔 帽子、梨子 兔子西瓜 吉他 梨子',q:['0','0','0','1'],hidden:false,math:['对','错'],times:[6500,3200,10500,6000],turns:Array(4).fill('manual')}
const ownerReport=async()=> (await req('manage',null,owner)).json()
assert.equal((await req('manage')).status,401)
assert.equal((await req('export')).status,401)
assert.equal((await req('export',null,{...owner,'oai-authenticated-user-email':'other@sites.test'})).status,403)
assert.equal((await req('start',{consent:false,version:2})).status,400)
const samples=[]
for(let i=0;i<4;i++){
 const s=await(await req('start',{consent:true,version:2})).json()
 assert.equal(s.words.length,10)
 const arm=i%2===0?'A':'B'
 const rec={...payload,token:s.token,q:['0','0','0',arm==='B'?'0':'1']}
 assert.equal((await req('submit',rec)).status,409)
 sqlite.prepare('UPDATE responses SET arm=?,started=started-150000 WHERE token=?').run(arm,s.token)
 samples.push(rec)
}
const a=samples[0],b={...samples[1],times:[25042,15020,60052,40051],turns:Array(4).fill('auto')}
assert.equal((await req('submit',{...a,turns:b.turns})).status,400)
assert.equal((await req('submit',{...a,math:original.math})).status,400)
assert.equal((await req('submit',{...original,token:originalID})).status,200)
assert.equal((await ownerReport()).legacy,1)
assert.equal((await ownerReport()).n,0)
for(const s of [a,b,a]){
 const reply=await req('submit',s)
 assert.equal(reply.status,200)
}
const report=await ownerReport()
assert.equal(report.n,2)
assert.deepEqual(report.groups.map(g=>[g.n,g.eligible,g.extra,g.first,g.mistakes,g.categories]),[[1,1,5,3,1,2],[1,1,5,3,1,2]])
assert.equal((await req('manage',{paused:true,quota:3},owner)).status,200)
assert.equal((await req('submit',samples[2])).status,409)
await req('manage',{paused:false,quota:3},owner)
assert.equal((await req('submit',{...samples[2],times:[25020,3100,60010,500],turns:['auto','manual','auto','manual'],q:['0','1','0','1'],raw1:'=1+2'})).status,200)
assert.equal((await req('submit',samples[3])).status,409)
assert.equal((await ownerReport()).n,3)
assert.equal((await ownerReport()).groups[0].eligible,1)
assert.equal((await(await req('manage?cohort=pilot',null,owner)).json()).n,0)
assert.equal((await req('start',{consent:true,version:2})).status,409)
const exportFile=await req('export',null,owner)
assert.equal(exportFile.status,200)
mkdirSync('work',{recursive:true})
writeFileSync('work/check.xlsx',new Uint8Array(await exportFile.arrayBuffer()))
writeFileSync('work/old.xlsx',new Uint8Array(await (await req('export?version=1',null,owner)).arrayBuffer()))
// The feedback compares only earlier completed answers in this version and cohort.
// Accelerate the local clock so distinct, reproducible submission times are used.
const clock=Date.now
let localNow=clock()
Date.now=()=>localNow
try {
 const examples=[
  ['苹果','无',null],                     // first pilot, although the formal cohort has responses
  ['苹果 苹果','苹果 直尺 兔子',100],     // three correct, repeats count only once
  ['苹果 梨子','苹果 直尺',50],           // two correct, the unlisted word is ignored
  ['直尺','苹果',33],                     // a tie is not beaten
  ['无','无',0]
 ]
 let retry
 for(const [raw1,raw2,expected] of examples){
  const {token}=await (await req('start?cohort=pilot',{consent:true,version:2})).json()
  localNow+=28000
  const r=await req('submit?cohort=pilot',{...payload,raw1,raw2,token})
  assert.equal(r.status,200)
  assert.deepEqual(await r.json(),{ok:true,surpassed:expected})
  if(expected===50)retry=token
 }
 const repeated=await req('submit?cohort=pilot',{...payload,token:retry,raw1:'无',raw2:'无'})
 assert.deepEqual(await repeated.json(),{ok:true,surpassed:50})
 assert.equal((await (await req('manage?cohort=pilot',null,owner)).json()).n,5)
 assert.equal((await ownerReport()).n,3)
 assert.equal(sqlite.prepare("SELECT count(*) AS n FROM responses WHERE payload LIKE '%surpassed%'").get().n,0)
} finally { Date.now=clock }
console.log('OK: old separate, manual, auto and mixed timings, A+B, exclusion, isolation, pause/resume, quota, roles, duplicate, time, export, feedback (first, ties, retry, 0–100%)')
sqlite.close()