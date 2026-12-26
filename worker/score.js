import {protocol, CURRENT} from './protocol.js'
import {inputTerms, isEmptyAnswer} from '../app/recall'
export function score(r){
 const D=protocol(r.version)
 const spec=D
 const current=r.version===CURRENT
 let ambiguous=false
 const vocab=new Set(D.words);
 function parse(raw){
    const tokens=current?inputTerms(raw).filter(s=>s!=='无'):raw.normalize('NFKC').split(/[\s,、，。;；.。\/|:：!！?？]+/u).filter(s=>s&&s!=='无');
    const parts=tokens.flatMap(s=>{
       if(current){
          // All target words have two characters. Unknown pairs keep their position.
          const chars=Array.from(s)
          if(chars.length>2&&chars.length%2===0&&/^\p{Script=Han}+$/u.test(s)){
             const pairs=s.match(/.{2}/gu)
             if(pairs.some(w=>!vocab.has(w)))ambiguous=true
             return pairs
          }
          if(chars.length!==2)ambiguous=true
          return [s]
       }
       if(s.length>2&&s.length%2===0&&/^[\u3400-\u9fff]+$/.test(s)){
          const pairs=s.match(/.{2}/gu);
          if(pairs.every(w=>vocab.has(w)))return pairs
       }
       return [s]
    });
    return [...new Set(parts)]
 }
 const p1=parse(r.raw1),p2=parse(r.raw2),a=p1.filter(w=>vocab.has(w));
 const newly=p2.filter(w=>vocab.has(w)&&!a.includes(w)),old=p2.filter(w=>a.includes(w)),err=p2.filter(w=>!vocab.has(w));
 const cat=Object.keys(D.cats).filter(c=>!D.cats[c].some(w=>a.includes(w))&&D.cats[c].some(w=>newly.includes(w)));
 const problems=[],flags=[];
 if (r.times.some((ms,i)=>ms>spec.secs[i]*1000+1500))flags.push('计时有延迟');
 const blank=current?(isEmptyAnswer(r.raw1)||isEmptyAnswer(r.raw2)):(!r.raw1||!r.raw2);
 if(r.q[0]==='2'||(blank&&r.q[0]!=='1'))problems.push('有漏答、技术问题或未说明的空栏');
 if(!blank&&r.q[0]==='1')flags.push('留空自报与输入不符');
 if(r.q[1]==='1')problems.push('使用了记录、回看或其他帮助');
 if(r.q[2]==='1'||r.hidden)flags.push('切屏或受到打断');
 if(r.q[3]!== (r.arm==='A'?'1':'0'))flags.push('提示自报与分组不符或不确定');
 if(r.math.filter(Boolean).length<(r.version===1?3:spec.math.length))flags.push(r.version===1?'心算作答少于 3 道':'心算未全部作答');
 if(current?ambiguous:(err.some(x=>x.length!==2)||p1.some(x=>x.length!==2)))flags.push('有不规则词项，需人工复核分词');
 return {a,newly,old,err,cat,problems,flags}
}
