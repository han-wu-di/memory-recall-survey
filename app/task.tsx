"use client"
import {useState,useEffect,useRef,useLayoutEffect} from 'react'
import D from './content.json'
import {isEmptyAnswer} from './recall'

export type Session={token:string, words:string[], cues:string[]}
export type Data={math:string[],raw1:string,raw2:string,hidden:boolean,times:number[],turns:('manual'|'auto')[]}
const make=():Data=>({math:D.math.map(()=>''),raw1:'',raw2:'',hidden:false,times:[],turns:[]})
function Choice({name,v,label,required=true}:{name:string,v:string,label:string,required?:boolean}) {
 return <label className="choice"><input type="radio" required={required} name={name} value={v}/><span>{label}</span></label>
}
export type Practice={
 manual:boolean, settings:React.ReactNode, result:React.ReactNode,
 start:()=>Session, submit:(data:Data,q:string[],arm:string)=>number|null, reset:()=>void
}
export default function Task({pilot,practice}:{pilot:boolean,practice?:Practice}) {
 const manual=!!practice?.manual
 const [answered,setAnswered]=useState(0)
 const [typed,setTyped]=useState(false)
 const composing=useRef(false)
 const cohort=pilot?'pilot':'formal'
 const [step,move]=useState(1), [busy,working]=useState(false), [error,msg]=useState('')
 const [state,status]=useState(practice?'open':'loading'), [loaded,setLoaded]=useState(0)
 const [left,setLeft]=useState(0)
 const [surpassed,setSurpassed]=useState<number|null>()
 const session=useRef<Session|null>(null), data=useRef<Data>(make()), text=useRef<HTMLTextAreaElement>(null)
 const h=useRef<HTMLHeadingElement>(null),sending=useRef(false)
 const [compact,shrink]=useState(false)
 useLayoutEffect(()=>{
   if(step!==4&&step!==5){shrink(false);return}
   const vv=window.visualViewport
   function fit(){shrink((vv?.height??window.innerHeight)<540)}
   fit()
   vv?.addEventListener('resize',fit)
   window.addEventListener('resize',fit)
   return ()=>{vv?.removeEventListener('resize',fit);window.removeEventListener('resize',fit)}
 },[step])
 const advance=useRef<(mode:"manual"|"auto")=>void>(()=>{})
 const timed=step>=2&&step<=5
 const url=(path:string)=>'/api/'+path+'?cohort='+cohort
 useEffect(()=>{
   if(practice)return
   let active=true
   const controller=new AbortController()
   const timeout=setTimeout(()=>controller.abort(),12000)
   fetch('/api/state?cohort='+cohort,{signal:controller.signal,cache:'no-store'}).then(async r=>{
     if(!r.ok)throw Error()
     const info=await r.json() as {completed:boolean,open:boolean}
     let done=info.completed
     try{done=done||localStorage.getItem('word-recall-done')==='yes'}catch{}
     if(active)status(done?'done':info.open?'open':'closed')
   }).catch(()=>{if(active)status('fail')}).finally(()=>clearTimeout(timeout))
   return ()=>{active=false;controller.abort();clearTimeout(timeout)}
 },[loaded,cohort])
 useLayoutEffect(()=>{
   window.scrollTo(0,0)
   if(step!==1)h.current?.focus({preventScroll:true})
   if(step<2||step>5)return
   setTyped(false)
   composing.current=false
   const t0=performance.now(), len=D.secs[step-2]
   setLeft(len)
   const hide=()=>{if(document.hidden)data.current.hidden=true}
   document.addEventListener('visibilitychange',hide);hide()
   let ended=false
   const finish=(mode:"manual"|"auto")=>{
     if(ended || (mode==='manual'&&step===3&&data.current.math.some(v=>!v)))return
     ended=true
     clearInterval(timer)
     if(step>=4)text.current?.blur()
     const elapsed=performance.now()-t0
     data.current.times[step-2]=Math.round(elapsed)
     data.current.turns[step-2]=elapsed>=len*1000?'auto':mode
     if(step===4)data.current.raw1=(text.current?.value||'').trim()
     if(step===5)data.current.raw2=(text.current?.value||'').trim()
     if(step===2&&session.current)session.current.words=[]
     move(step+1)
   }
   const timer=manual?undefined:setInterval(()=>{
     const ms=performance.now()-t0
     if(ms>=len*1000)finish('auto')
     else setLeft(Math.ceil(len-ms/1000))
   },60)
   advance.current=finish
   return ()=>{ended=true;clearInterval(timer);document.removeEventListener('visibilitychange',hide)}
 },[step])
 useEffect(()=>{
   if(step<2||step>6)return
   const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true}
   window.addEventListener('beforeunload',warn)
   return ()=>window.removeEventListener('beforeunload',warn)
 },[step])
 async function send<T>(path:string,params:unknown) {
   const controller=new AbortController()
   const timeout=setTimeout(()=>controller.abort(),18000)
   try{
     const r=await fetch(url(path),{method:'POST',headers:{'Content-Type':'application/json','X-Task-Request':'1'},body:JSON.stringify(params),signal:controller.signal,cache:'no-store'})
     const info=await r.json() as T & {error?:string}
     if(!r.ok){msg(info.error||'服务暂时不可用，请重试。');return null}
     return info
   }catch{
     msg(path==='submit'?'暂未收到提交确认。请不要关闭页面，联网后再次点击提交，重试不会重复计数。':'网络连接失败，暂未开始计时。请重试。')
     return null
   }finally{clearTimeout(timeout)}
 }
 async function start(e:React.FormEvent<HTMLFormElement>){
   e.preventDefault()
   if(sending.current)return
   if(state!=='open')return
   msg('');sending.current=true;working(true)
   setAnswered(0)
   const s=practice?practice.start():await send<Session>('start',{consent:true,version:D.version})
   sending.current=false;working(false)
   if(s?.token){session.current=s;data.current=make();move(2)}
 }
 // A single tap records an explicit zero without treating a timeout as an answer.
 function recallShortcut(){
   const field=text.current
   if(!field||composing.current)return
   if(isEmptyAnswer(field.value)){
     if(typed)return
     field.value='无'
     advance.current('manual')
     return
   }
   const pos=field.selectionEnd
   field.focus({preventScroll:true})
   if(pos>0&&field.value.length<field.maxLength&&!isEmptyAnswer(field.value[pos-1])&&
      (pos===field.value.length||!isEmptyAnswer(field.value[pos]))){
     field.setRangeText('、',pos,pos,'end')
   }
 }
 const blank=step===6&&(isEmptyAnswer(data.current.raw1)||isEmptyAnswer(data.current.raw2))
 async function submit(e:React.FormEvent<HTMLFormElement>){
   e.preventDefault()
   if(sending.current||!session.current)return
   const form=new FormData(e.currentTarget)
   const q=D.check.map((_,i)=>i===0&&!blank?'0':String(form.get('q'+(i+5))))
   if(practice){
     setSurpassed(practice.submit(data.current,q,session.current.token))
     session.current=null;data.current=make();move(7)
     return
   }
   msg('');sending.current=true;working(true)
   const ok=await send<{ok:boolean,surpassed?:number|null}>('submit',{token:session.current.token,...data.current,q})
   sending.current=false;working(false)
   if(ok?.ok){
     setSurpassed(ok.surpassed)
     try{localStorage.setItem('word-recall-done','yes')}catch{}
     session.current=null;data.current=make();move(7)
   }
 }
 function exit(){
  if(busy||!window.confirm('退出后本次回答不会提交，确定退出吗？'))return
  if(!practice&&session.current)void fetch(url('exit'),{method:'POST',keepalive:true,headers:{'Content-Type':'application/json','X-Task-Request':'1'},body:JSON.stringify({token:session.current.token})}).catch(()=>{})
  session.current=null;data.current=make();msg('');move(0)
 }
 const labels=['已退出',D.title,'记住这些词','判断对错','第一轮回忆','第二轮回忆','答题确认',practice?'试填完成':'已成功提交']
 const landing=step===1,finished=step===7||step===0,ranked=step===7&&surpassed!==undefined
 return <div className={'shell survey '+(landing?'recruit':ranked?'welcome ranked':finished?'welcome':compact?'activity compact':'activity')}>
    {!landing&&!finished&&<header>
      <button className="circle" aria-label="退出问卷" type="button" onClick={exit} disabled={busy}>
       <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
      </button>
      {timed?<span className="clock" role="timer"><Clock/>{manual?'设定 ':''}{left} 秒</span>:<span/>}
    </header>}
    {landing&&<div className="poster"><img src="/memory.webp" alt="" width="1536" height="1024" fetchPriority="high"/><span aria-hidden="true" className="slogan">就差你了！</span></div>}
    <main>
      {finished&&!ranked&&<div className="done"><svg width="80" height="80" viewBox="0 0 80 80" aria-hidden="true">
        <circle cx="40" cy="40" r="36" stroke="currentColor" strokeWidth="4" fill="none"/>
        <path d={step===7?'M23 41 34 52 57 28':'m28 28 24 24M28 52l24-24'} fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/>
      </svg></div>}
      <h1 ref={h} tabIndex={-1}>{ranked&&<svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="11" fill="currentColor"/><path d="m7 12 3.5 3.5 6.5-7" stroke="white" strokeWidth="2.3" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>}{landing?<><span>骚年，想挑战</span><br/><strong>人类记忆</strong>的极限吗</>:labels[step]}</h1>
      {landing&&<>
        {state==='closed'?<p className="intro">本轮已停止收卷，谢谢关注。</p>:state==='done'?<p className="intro">你已完成这项任务，谢谢参与。</p>:<>
        <p className="intro">加入我们！入会暗号是……<br/>等一下，我刚才还记得的。</p>
        <p className="duration"><span><Clock/>{pilot?'预测试 · ':''}约 2 分钟</span><span>10 个词</span><span>{D.math.length} 道口算</span></p>
        <form id="agree" onSubmit={start}>
          {state==='fail'?<button type="button" onClick={()=>{status('loading');setLoaded(n=>n+1)}}>重新连接</button>:<button id="start" aria-label="我带脑子来了！开始任务" disabled={busy||state==='loading'}>{busy?'正在准备…':state==='loading'?'正在连接…':'我带脑子来了！'}</button>}
          {state==='fail'&&<p className="warn" role="alert">暂时无法连接，请检查网络后重试。</p>}
        </form>
        {practice?practice.settings:<><p className="fine">年满 18 岁，首次参加。请独立作答。</p>
        <details><summary>参与说明</summary>
         <div><p>点击“我带脑子来了！”即可开始，表示自愿参加本次课程实验。你会先看词表，再做三道口算，最后分两轮回忆。请仅在未看过词表时参加，提交前可随时退出。{pilot?'本次为预测试，完成后请勿再填写正式卷。':''}</p>
         <p>口算答齐后可提前继续，计时结束会自动翻页。请勿记录、截图、切屏或借助他人和工具。</p>
         <p>{D.privacy} 浏览器会记住是否已完成。</p></div>
        </details></>}
        </>}
      </>}
      {step===2&&<><p className="instruction">记住多少都可以，顺序不限。</p><div className="words">{session.current?.words.map(w=><span key={w}>{w}</span>)}</div></>}
      {step===3&&<>
        <p className="instruction">判断三道算式的对错，答完可提前继续。</p>
        <div className="sums">{D.math.map((sum,i)=>
          <div className="eq" key={sum} role="group" aria-label={sum} onChange={e=>{
            data.current.math[i]=(e.target as HTMLInputElement).value
            setAnswered(data.current.math.filter(Boolean).length)
          }}>
            <b>{sum}</b><div className="options">{['对','错'].map(v=><Choice key={v} name={'m'+i} v={v} label={v} required={false}/>)}</div>
          </div>)}
        </div>
      </>}
      {(step===4||step===5)&&<section key={step}>
        <p className="instruction" id="recall-instruction">{step===4?'写下记得的原词，顺序不限。':'只补充上一轮没写过的原词。'}请勿猜测。</p>
        {step===5&&!!session.current?.cues.length&&
         <div className="cues" role="group" aria-label="类别提示" id="hints">
          {session.current.cues.map(w=><span key={w}>{w}</span>)}
         </div>}
        <textarea id="answer" aria-describedby={'recall-instruction '+(step===5&&session.current?.cues.length?'hints ':'')+'answer-format'}
          aria-label={step===4?'第一轮原词':'第二轮补充词'} ref={text} rows={3} maxLength={360}
          autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="enter"
          onCompositionStart={()=>{composing.current=true}}
          onCompositionEnd={e=>{composing.current=false;setTyped(!isEmptyAnswer(e.currentTarget.value))}}
          onInput={e=>{if(!composing.current)setTyped(!isEmptyAnswer(e.currentTarget.value))}}
          placeholder={step===4?"写下记得的词":"补充新想起的词"}/>
        <p id="answer-format" className="note">可连写，也可用空格、逗号或换行分隔。</p>
      </section>}
      {timed&&<div className="next-action" key={'next'+step}>
        <div className={step>=4?'recall-actions':''}>
         {step>=4&&<button id="recall-tool" className="secondary" type="button"
          onMouseDown={e=>e.preventDefault()} onClick={recallShortcut}>
          {typed?'插入顿号':step===4?'想不起来':'没有补充'}
         </button>}
         <button id="next" type="button" disabled={step===3&&answered<D.math.length} onClick={()=>advance.current('manual')}>下一步</button>
        </div>
        <p className="note">{manual?'逐页检查':'到时自动翻页'}</p>
      </div>}
      {step===6&&<form id="confirm" onSubmit={submit}>
        {blank&&<fieldset><legend>回忆栏为什么留空？</legend>
          <div className="options long">
           <Choice name="q5" v="1" label="留空是因为想不起来"/>
           <Choice name="q5" v="2" label="漏答、来不及输入或页面故障"/>
          </div>
        </fieldset>}
        {D.check.slice(1).map(([title,...opts],i)=><fieldset key={i}><legend>{title}</legend>
         <div className="options">{opts.map((s,j)=><Choice key={s} label={s} name={'q'+(i+6)} v={String(j)}/>)}</div>
        </fieldset>)}
        <div className="ends"><button disabled={busy} type="submit">{busy?'正在提交…':practice?'完成试填，查看计分':'提交答卷'}</button></div>
      </form>}
      {ranked&&<Achievement surpassed={surpassed}/>}
      {step===7&&practice&&practice.result}
      {step===7&&!practice&&<><p className="intro">谢谢参与，现在可以关闭页面了。</p><p className="debrief">我们想了解，类别提示能否帮助人们想起遗漏的词。请暂时别向其他参与者透露题目。</p></>}
      {step===0&&(practice?<div className="ends"><button onClick={practice.reset}>回到首页</button></div>:<p className="intro">本次回答未提交。</p>)}
      {error&&<p className="warn" role="alert">{error}</p>}
    </main>
  </div>
}
function Clock(){return <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" fill="none" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="12" r="9.5"/><path d="M12 6v6l4 2"/></svg>}

function Achievement({surpassed}:{surpassed:number|null}){
 const art=surpassed===null||surpassed>=80?'/champ.webp':surpassed>=40?'/cool.webp':'/cheer.webp'
 return <div className="achievement">
   <img alt="" src={art} width="640" height="426" fetchPriority="high"/>
   <p className="placement">{surpassed===null?
    <>你是第<strong>1</strong>个完成挑战的人</>:
    <>你超过了<strong>{surpassed}<span>%</span></strong>的人</>}</p>
 </div>
}
