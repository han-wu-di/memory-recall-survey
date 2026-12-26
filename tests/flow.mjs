// Local, isolated smoke test. No network, live records or real identities.
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {score} from '../worker/score.js'
import {challengePercent} from '../worker/feedback.js'
import {handle} from '../worker/api.js'
const sqlite=new DatabaseSync(':memory:')
sqlite.exec(readFileSync('drizzle/0000_responses.sql','utf8'))
const originalID=crypto.randomUUID()
sqlite.prepare('INSERT INTO responses(token,cohort,arm,started) VALUES (?,?,?,?)').run(originalID,'formal','A',Date.now()-160000)
sqlite.exec(readFileSync('drizzle/0001_version.sql','utf8'))
const twoID=crypto.randomUUID()
sqlite.prepare('INSERT INTO responses(token,cohort,arm,started,version) VALUES (?,?,?,?,2)').run(twoID,'formal','B',Date.now()-60000)
sqlite.exec(readFileSync('drizzle/0002_assignment_blocks.sql','utf8'))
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
const payload={raw1:'苹果，苹果 钢琴 熊猫',raw2:'苹果 铅笔，铅笔 帽子、梨子 兔子西瓜 吉他 梨子',q:['0','0','0','1'],hidden:false,math:['对','错','对'],times:[6500,3200,10500,6000],turns:Array(4).fill('manual')}
const ownerReport=async()=> (await req('manage',null,owner)).json()
assert.equal((await req('manage')).status,401)
assert.equal((await req('export')).status,401)
assert.equal((await req('export',null,{...owner,'oai-authenticated-user-email':'other@sites.test'})).status,403)
assert.equal((await req('start',{consent:false,version:3})).status,400)
assert.equal((await req('start',{consent:true,version:2})).status,409)
const v2={...payload,math:['对','错'],token:twoID,raw1:'苹果梨子熊猫',raw2:'苹果'}
const oldFeedback=await (await req('submit',v2)).json()
assert.ok(oldFeedback.ok && oldFeedback.surpassed>=5 && oldFeedback.surpassed<=10)
assert.equal((await ownerReport()).two,1)
assert.deepEqual(score({...v2,version:2}).a,[])
const joined=score({...v2,version:3,math:payload.math,arm:'A'})
assert.deepEqual(joined.a,['苹果','熊猫'])
assert.equal(joined.newly.length,0)
assert.deepEqual(joined.old,['苹果'])
assert.equal(joined.flags.length,1)
const separated=score({...payload,version:3,arm:'A',raw1:'苹果  梨子、熊猫，钢琴\n吉他',raw2:'苹果！帽子帽子、梨子'})
assert.deepEqual(separated.a,['苹果','熊猫','钢琴','吉他'])
assert.deepEqual(separated.newly,['帽子'])
assert.deepEqual(separated.err,['梨子'])
assert.equal(separated.flags.length,0)
for(const word of ['小熊猫','苹果汁','围斤','西瓜汁']){
 const test=score({...payload,version:3,arm:'A',raw1:word,raw2:'无'})
 assert.equal(test.a.length,0)
}
assert.equal(score({...payload,version:3,arm:'A',raw1:'，；、'}).problems.length,1)
assert.equal(score({...payload,version:3,arm:'A',raw1:'',q:['1','0','0','1']}).problems.length,0)
assert.equal(score({...payload,version:3,arm:'A',raw1:'',q:['2','0','0','1']}).problems.length,1)
const order={formal:[],pilot:[]}
for(let i=0;i<12;i++)for(const cohort of ['formal','pilot']){
 const {token,cues}=await(await req('start?cohort='+cohort,{version:3,consent:true})).json()
 const chosen=sqlite.prepare('SELECT arm FROM responses WHERE token=?').get(token).arm
 order[cohort].push(chosen)
 assert.deepEqual(cues,chosen==='B'?['动物','文具','水果','服饰','乐器']:[])
 assert.equal((await req('exit?cohort='+cohort,{token})).status,200)
 if(i%4===3)assert.equal(order[cohort].slice(-4).sort().join(''),'AABB')
}
const samples=[]
for(let i=0;i<4;i++){
 const s=await(await req('start',{consent:true,version:3})).json()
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
assert.equal((await req('submit',{...a,math:['对','错','']})).status,400)
assert.equal((await req('submit',{...a,math:['对','错']})).status,400)
assert.equal((await req('submit',{...original,token:originalID})).status,200)
assert.equal((await ownerReport()).legacy,1)
assert.equal((await ownerReport()).n,0)
for(const s of [a,b,a]){
 const reply=await req('submit',s)
 assert.equal(reply.status,200)
 const feedback=await reply.json()
 assert.ok(feedback.ok && feedback.surpassed>=83 && feedback.surpassed<=91)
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
assert.equal((await req('start',{consent:true,version:3})).status,409)
const exportFile=await req('export',null,owner)
assert.equal(exportFile.status,200)
mkdirSync('work',{recursive:true})
writeFileSync('work/check.xlsx',new Uint8Array(await exportFile.arrayBuffer()))
writeFileSync('work/two.xlsx',new Uint8Array(await(await req('export?version=2',null,owner)).arrayBuffer()))
writeFileSync('work/old.xlsx',new Uint8Array(await (await req('export?version=1',null,owner)).arrayBuffer()))
// All displayed ranges are nonoverlapping and include multiple possible integers.
const bands=[[1,4],[5,10],[11,18],[19,29],[30,42],[43,56],[57,70],[71,82],[83,91],[92,97],[98,99]]
for(const [n,[min,max]] of bands.entries()){
 const result={a:Array(Math.floor(n/2)),newly:Array(Math.ceil(n/2))}
 assert.equal(challengePercent(result,0),min)
 assert.equal(challengePercent(result,1-2**-32),max)
 for(let i=0;i<100;i++){
   const value=challengePercent(result,i/100)
   assert.ok(Number.isInteger(value)&&value>=min&&value<=max)
 }
}
// Accelerate the local clock so distinct, reproducible submission times are used.
const clock=Date.now
let localNow=clock()
Date.now=()=>localNow
try {
 const examples=[
  ['苹果','无',1],                    // no previous submission needed
  ['苹果 苹果','苹果 直尺 兔子',3],    // repeats count only once
  ['苹果 梨子','苹果 直尺',2],         // the unlisted word is ignored
  ['直尺','苹果',2],
  ['无','无',0],
  ['苹果铅笔熊猫钢琴帽子','兔子围巾吉他西瓜直尺',10]
 ]
 let retry
 for(const [raw1,raw2,count] of examples){
  const {token}=await (await req('start?cohort=pilot',{consent:true,version:3})).json()
  localNow+=28000
  const r=await req('submit?cohort=pilot',{...payload,raw1,raw2,token})
  assert.equal(r.status,200)
  const feedback=await r.json()
  const [min,max]=bands[count]
  assert.ok(feedback.ok && Number.isInteger(feedback.surpassed))
  assert.ok(feedback.surpassed>=min && feedback.surpassed<=max)
  if(!retry)retry={token,feedback}
 }
 const repeated=await req('submit?cohort=pilot',{...payload,token:retry.token,raw1:'无',raw2:'无'})
 assert.deepEqual(await repeated.json(),retry.feedback)
 assert.equal((await (await req('manage?cohort=pilot',null,owner)).json()).n,examples.length)
 assert.equal((await ownerReport()).n,3)
 assert.equal(sqlite.prepare("SELECT count(*) AS n FROM responses WHERE payload LIKE '%surpassed%'").get().n,0)
 const next=await(await req('start?cohort=pilot',{consent:true,version:3})).json()
 localNow+=180000
 const late=await req('submit?cohort=pilot',{...b,token:next.token,math:['对','','']})
 assert.equal(late.status,200)
 const groups=(await(await req('manage?cohort=pilot',null,owner)).json()).groups
 assert.ok(groups.some(g=>g.flagged>0))
 assert.equal((await req('export?version=4',null,owner)).status,400)
} finally { Date.now=clock }
console.log('OK: v1/v2/v3 separate, balanced blocks, three sums, blank/IME cases, split and duplicate scoring, manual, auto and mixed timings, A+B, exclusion, isolation, pause/resume, quota, roles, duplicate, time, export, feedback (first, retry, all 11 bands, 1–99%)')
sqlite.close()