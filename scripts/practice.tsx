import {useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import Task,{type Data,type Practice} from '../app/task'
import D from '../app/content.json'
import M from '../worker/material.json'
import {score} from '../worker/score'

type Review=ReturnType<typeof score> & Data & {arm:string}

function Offline() {
 const [session,setSession]=useState(0)
 const [manual,setManual]=useState(false)
 const [arm,setArm]=useState('')
 const [record,show]=useState<Review|null>(null)
 const counts=useRef<number[]>(Array(M.words.length+1).fill(0))
 function reset(other=false){
   setArm(other?(record?.arm==='A'?'B':'A'):'')
   setManual(other);show(null);setSession(i=>i+1)
 }
 const practice:Practice={
  manual,
  reset:()=>reset(),
  start(){
    const chosen=arm||(Math.random()<.5?'A':'B')
    return {token:chosen,words:M.words,cues:chosen==='B'?Object.keys(M.cats):[]}
  },
  submit(data,q,selected){
    const result=score({...data,times:manual?[0,0,0,0]:data.times,q,version:D.version,arm:selected})
    const n=result.a.length+result.newly.length
    const before=counts.current.reduce((a,v)=>a+v,0)
    const lower=counts.current.slice(0,n).reduce((a,v)=>a+v,0)
    counts.current[n]++
    show({...data,arm:selected,...result})
    return before?Math.floor(100*lower/before):null
  },
  settings:<>
    <p className="fine">仅供本地试填，回答不会上传或保存。</p>
    <details open={!!arm||manual}><summary>研究者检查设置</summary><div className="lab">
      <label>流程<select id="speed" value={manual?'manual':'auto'} onChange={e=>setManual(e.target.value==='manual')}><option value="auto">正式时长</option><option value="manual">逐页检查</option></select></label>
      <label>分支<select id="arm" value={arm} onChange={e=>setArm(e.target.value)}><option value="">随机</option><option value="A">A 无提示</option><option value="B">B 有提示</option></select></label>
      <p>逐页检查时不自动翻页。两种模式都需答完三道口算才能手动继续。</p>
    </div></details>
  </>,
  result:record&&<div className="report">
    <p className="note">本地试填。以下是本次计分，排名只与本页此前的试填比较。</p>
    <dl>
     {[
      ['本次分支',record.arm==='A'?'A 无提示':'B 有提示'],
      ['第一轮正确',record.a.length+' / '+M.words.length],['第二轮新增正确',record.newly.length+' 个'],
      ['两轮累计正确',(record.a.length+record.newly.length)+' / '+M.words.length],
      ['第二轮错词',record.err.length+' 个'],['新想起的类别',record.cat.length+' 个'],
      ['心算正确',record.math.filter((v,i)=>M.key[i]===v).length+' / '+D.math.length],
      ['第二轮新增词',record.newly.join('、')||'无'],['重复正确词',record.old.join('、')||'无'],
      ['第二轮表外词',record.err.join('、')||'无'],['新增类别',record.cat.join('、')||'无']
     ].map(([k,v])=><div className="answer" key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
    </dl>
    {!!record.problems.length&&<p className="warn">建议排除。{record.problems.join('，')}。</p>}
    {!!record.flags.length&&<p className="warn">需要复核。{record.flags.join('，')}。</p>}
    <p className="note">两轮重复的正确词只计一次。只有比较两组的结果，才能判断提示的作用。</p>
    <div className="ends"><button id="again" onClick={()=>reset()}>重新试填</button><button className="secondary" id="other" onClick={()=>reset(true)}>检查另一分支</button></div>
  </div>
 }
 return <Task key={session} pilot={false} practice={practice}/>
}
createRoot(document.getElementById('root')!).render(<Offline/>)
