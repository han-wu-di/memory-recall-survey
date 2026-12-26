"use client"
import {useState,useEffect} from "react"
type Group={arm:string,n:number,eligible:number,flagged:number,first:number|null,extra:number|null,mistakes:number|null,categories:number|null}
type Report={two:number,legacy:number,paused:boolean,quota:number,n:number,open:boolean,groups:Group[],updated:number}
export default function Admin(){
 const [which,choose]=useState('formal'),[info,report]=useState<Report|null>(null),[msg,tell]=useState(''),[quota,limit]=useState(''),[auth,code]=useState(0),[busy,setBusy]=useState(true),[url,link]=useState(''),[copied,copy]=useState(false)
 async function download(version=3) {
   setBusy(true);tell('')
   try {
     const response=await fetch('/api/export?cohort='+which+'&version='+version,{cache:'no-store'})
     if(!response.ok||!response.headers.get('Content-Type')?.includes('spreadsheetml.sheet')){
       tell(response.status===401||response.status===403?'登录已失效，请刷新页面并重新登录。':'导出失败，请检查网络后重试。')
       return
     }
     const blob=await response.blob()
     const a=document.createElement('a'), objectURL=URL.createObjectURL(blob)
     a.href=objectURL
     const name=response.headers.get('Content-Disposition')?.split("filename*=UTF-8''")[1]
     a.download=name?decodeURIComponent(name):'词语记忆-'+which+'.xlsx'
     document.body.appendChild(a);a.click();a.remove()
     setTimeout(()=>URL.revokeObjectURL(objectURL),60000)
   }catch{tell('导出失败，请检查网络并重新下载。')}finally{setBusy(false)}
 }
 async function load(action?:{paused:boolean,quota:number}){
   setBusy(true);tell('')
   try{
     const res=await fetch('/api/manage?cohort='+which,{cache:'no-store',...(action?{method:'POST',headers:{'Content-Type':'application/json','X-Task-Request':'1'},body:JSON.stringify(action)}:{})})
     const j=await res.json() as Report & {error:string}
     code(res.status)
     if(!res.ok){tell(j.error);if(res.status===401||res.status===403)report(null);return}
     report(j);limit(String(j.quota))
     if(action)tell('收卷设置已保存。')
   }catch{tell('无法连接后台，稍后再试。')}finally{setBusy(false)}
 }
 useEffect(()=>{link(location.origin+(which==='pilot'?'/pilot':'/'));copy(false);void load()},[which])
 const pilot=which==='pilot'
 const eligible=info?.groups.reduce((n,g)=>n+g.eligible,0)||0
 return <div className="shell manage">
  <header><b>学习与记忆</b><span>研究者后台</span></header>
  <main>
   <div className="top"><h1>答卷管理</h1>{info&&<button className="secondary" disabled={busy} onClick={()=>load()}>刷新数据</button>}</div>
   {!info&&busy&&<p>正在验证管理权限…</p>}
   {auth===401||auth===403?<><p>{msg}</p><div className="ends"><a className="primary" target="_top" href={auth===401?'/signin-with-chatgpt?return_to=%2Fadmin':'/signout-with-chatgpt?return_to=%2Fadmin'}>{auth===401?'使用 ChatGPT 登录':'退出当前账号'}</a></div></>:<>
   {!info&&!busy&&<><p role="alert">{msg}</p><button onClick={()=>load()}>重试</button></>}
   {info&&<>
    <nav aria-label="答卷类型">{['formal','pilot'].map((k,i)=><button key={k} disabled={busy} aria-pressed={which===k} onClick={()=>{if(which!==k){report(null);setBusy(true);choose(k)}}}>{i?'预测试':'正式问卷'}</button>)}</nav>
    <div className="summary">
      <div><div className="note">{pilot?'预测试':'正式问卷'} · 10 词 · 3 道口算 · {info.paused?'已暂停':info.open?'正在收卷':'已收满'}</div>
      <strong>{info.n}</strong> / {info.quota} 份完整提交</div>
      <button className="primary" disabled={busy} onClick={()=>download()}>导出{pilot?'预测试':'正式'} Excel</button>
    </div>
    <p className="note">建议纳入 {eligible} 份，建议排除 {info.n-eligible} 份。均值仅含建议纳入的答卷，标记项请人工复核。</p>
    <table><thead><tr><th>统计项</th><th>A 无提示</th><th>B 有提示</th></tr></thead><tbody>
    {([['完整提交','n'],['建议纳入','eligible'],['纳入中需复核','flagged'],['首轮平均正确','first'],['第二轮平均新增','extra'],['第二轮平均错词','mistakes'],['平均新增类别','categories']] as const).map(([title,key])=>
       <tr key={key} className={key==='extra'?'highlight':''}><th scope="row">{title}</th>{info.groups.map(g=><td key={g.arm}>{g[key]??'—'}</td>)}</tr>)}
    </tbody></table>
    <p className="note">上次刷新 {new Date(info.updated).toLocaleString('zh-CN',{hour12:false})}。导出含分组汇总、原始回答、计分明细和填写说明。</p>
    {(info.two>0||info.legacy>0)&&<section>
      <h2>历史答卷</h2>
      <p className="note">各版本单独保存，历史答卷不计入本轮统计和收卷目标。</p>
      <div className="share">
       {info.two>0&&<button type="button" className="secondary" disabled={busy} onClick={()=>download(2)}>导出 10 词 2 题版（{info.two} 份）</button>}
       {info.legacy>0&&<button type="button" className="secondary" disabled={busy} onClick={()=>download(1)}>导出 16 词版（{info.legacy} 份）</button>}
      </div>
    </section>}
    <h2>分享{pilot?'预测试':'正式'}填写链接</h2>
    <div className="share"><input aria-label="填写链接" readOnly value={url} onFocus={e=>e.target.select()}/><button className="secondary" onClick={async()=>{try{await navigator.clipboard.writeText(url);copy(true)}catch{tell('请选中输入框中的链接并复制。')}}}>{copied?'已复制':'复制链接'}</button></div>
    <p className="note">{pilot?'预测试单独回收，参加后请勿再做正式问卷。':'仅转发这里的填写链接。试做过的人请勿参加。'}</p>
    <h2>收卷设置</h2>
    <form className="settings" onSubmit={e=>{e.preventDefault();load({paused:info.paused,quota:Number(quota)})}}>
     <label>目标份数 <input type="number" required min={1} max={2000} value={quota} onChange={e=>limit(e.target.value)}/></label>
     <button disabled={busy||Number(quota)===info.quota}>保存目标</button>
     <button type="button" className="secondary" disabled={busy||(!info.paused&&info.n>=info.quota)} onClick={()=>{if(info.paused||confirm('暂停后，正在填写的人也无法提交。确认暂停收卷吗？'))void load({paused:!info.paused,quota:info.quota})}}>{info.paused?'恢复收卷':'暂停收卷'}</button>
    </form>
    <p className="note">达到目标后系统停收，已提交答卷保持不变。需要继续时，提高目标并确认收卷状态。设置仅作用于当前选中的问卷。</p>
    {msg&&<p role="status" className="message">{msg}</p>}
   </>}
   </>}
  </main>
  <footer><span>仅站点所有者可查看数据。请妥善保管导出的原始回答。</span></footer>
 </div>
}