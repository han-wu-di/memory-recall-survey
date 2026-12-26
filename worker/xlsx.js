import {zipSync,strToU8} from 'fflate'
import prompts from '../app/content.json'
import {CURRENT,protocol} from './protocol.js'

const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const pkg='http://schemas.openxmlformats.org/package/2006/relationships'
const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
function clean(s){
  return String(s??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/gu,'').replace(/_x[0-9a-f]{4}_/gi,m=>'_x005F_'+m.slice(1)).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')
}
function col(n){return (n>=26?col(Math.floor(n/26)-1):'')+String.fromCharCode(65+n%26)}
const styles='<styleSheet xmlns="'+ns+'"><fonts count="2"><font><sz val="11"/><name val="Microsoft YaHei"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Microsoft YaHei"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF006756"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEAF4F1"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3">'+[[0,0],[1,2],[0,3]].map(([font,fill])=>'<xf numFmtId="0" fontId="'+font+'" fillId="'+fill+'" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>').join('')+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'
function sheet(rows,widths,filter=true) {
 const cols=widths.map((width,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+width+'" customWidth="1"/>').join('')
 const body=rows.map((arr,n)=>{
   const h=arr.reduce((max,v,j)=>Math.max(max,Math.ceil(String(v??'').replace(/[^\x00-\x7F]/gu,'aa').length/(widths[j]-3))),1)
   const row=arr.map((value,j)=>{
     const pos=col(j)+(n+1), style=n===0?1:n%2?0:2
     const start='<c r="'+pos+'" s="'+style+'"'
     if(value===null||value===undefined)return start+'/>'
     if(typeof value==='number')return start+'><v>'+value+'</v></c>'
     // Treat all participant text as text, including entries beginning with = or +.
     return start+' t="inlineStr"><is><t xml:space="preserve">'+clean(value)+'</t></is></c>'
   }).join('')
   return '<row r="'+(n+1)+'" ht="'+Math.min(240,Math.max(n===0?32:26,17*h+8))+'" customHeight="1">'+row+'</row>'
 }).join('')
 const last=col(widths.length-1)+rows.length
 return '<worksheet xmlns="'+ns+'"><dimension ref="A1:'+last+'"/><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/><cols>'+cols+'</cols><sheetData>'+body+'</sheetData>'+(filter?'<autoFilter ref="A1:'+last+'"/>':'')+'</worksheet>'
}
const stamp=t=>new Date(t+28800000).toISOString().slice(0,19).replace('T',' ')
export function workbook(rows,groups,cohort,now,version=CURRENT) {
 const isOld=version===1,material=protocol(version),spec=material
 const kind=cohort==='formal'?'正式问卷':'预测试'
 const raw=[['答卷编号','第一轮原文','第二轮原文','Q5 空栏说明','Q6 借助帮助','Q7 中断','Q8 看到类别名',...spec.math.map((_,i)=>'心算 '+(i+1)),'心算正确数','页面曾隐藏','学习秒数','心算秒数','第一轮秒数','第二轮秒数','提交时间（北京时间）','学习翻页','心算翻页','第一轮翻页','第二轮翻页','词表词数']]
 const marks=[['答卷编号','分组','建议纳入','第一轮正确数','第二轮新增正确数','两轮累计正确数','第二轮错词数','新增类别数','排除原因','复核标记','第一轮正确词','第二轮新增正确词','第二轮错词','两轮重复正确词','新增类别']]
 rows.forEach((r,i)=>{
   const id=(isOld?'旧':version===CURRENT?'V3-':'')+(cohort==='formal'?'F':'P')+String(i+1).padStart(4,'0')
   raw.push([id,r.raw1,r.raw2,...r.q.map((v,j)=>version===CURRENT&&j===0&&v==='0'?'无空栏（自动确认）':prompts.check[j][Number(v)+1]),...r.math,r.math.filter((v,j)=>v===material.key[j]).length,r.hidden?'是':'否',...r.times.map(ms=>ms/1000),stamp(r.submitted),...(r.turns??spec.secs.map(()=>'auto')).map(v=>v==='manual'?'手动':'到时'),material.words.length])
   marks.push([id,r.arm,r.problems.length?'否':'是',r.a.length,r.newly.length,r.a.length+r.newly.length,r.err.length,r.cat.length,...[r.problems,r.flags,r.a,r.newly,r.err,r.old,r.cat].map(a=>a.join('、'))])
 })
 const summary=[['组别','已提交','建议纳入','建议排除','纳入中有标记','平均首轮正确数','平均新增正确数','平均二轮错词数','平均新增类别数'],...groups.map(g=>[g.arm==='A'?'A · 无提示':'B · 有提示',g.n,g.eligible,g.n-g.eligible,g.flagged,g.first,g.extra,g.mistakes,g.categories])]
 const notes=[['统计说明',kind+'　·　'+material.words.length+' 词　·　'+spec.math.length+' 道口算　·　词语记忆小任务'],
 ['导出范围',stamp(now)+'（北京时间）。共 '+rows.length+' 份完整提交，预测试与正式问卷分开保存。'],
 ['分析单位','一个编号对应一名提交者。用答卷编号关联原始回答与计分明细。原始回答页不含后台分组。'],
 ['主要指标','每人第二轮首次写对的原词数。相同词只计一次，排除第一轮已写对的词。比较 B 组均值减 A 组均值。'],
 ['汇总范围','均值只统计建议纳入的答卷，空白均值表示暂无可计入答卷。每次导出时重新计算，修改表格后请自行重算。'],
 ['排除与标记','Q5 漏答或空栏未说明、Q6 使用帮助均标为建议排除。切屏、心算'+(isOld?'少于 3 道':'未全部作答')+'、提示自报不符等先保留并复核。'],
 ['计分复核',version===CURRENT?'“无”和已说明的空栏按零计。偶数个连续汉字每两字一项，正确词逐项计分。连写含表外词、字数异常等需对照原文复核，确认后重新统计。':'“无”和已解释的空栏记零。连写且可完整拆成双字原词则拆分。错别字、同义词不计正确。缺失行的数值仅供核对，不纳入均值。'],
 ['错词与类别','错词为第二轮不同表外词。新增类别要求第一轮未答对该类任何词，第二轮首次写对该类原词。'],
 ['计时',isOld?'固定计时 25、20、60、40 秒。不要与 10 词版合并分析。':'四页时限为 '+spec.secs.join('、')+' 秒。允许手动提前翻页，超过上限 1.5 秒标记延迟。比较两组实际时长，尤其是第二轮。不同口算题数或词数的版本分开分析。'],
 ['心算题',spec.math.map((x,i)=>x+'（'+material.key[i]+'）').join('，')],
 ...prompts.check.map((v,i)=>['Q'+(i+5),i===0&&version===CURRENT?'仅在留空时询问空栏原因':v[0]]),...Object.entries(material.cats).map(([c,w])=>[c,w.join('、')])]
 const sheets=[
 ['分组汇总',sheet(summary,[19,13,14,14,18,18,19,19,19],false)],
 ['原始回答',sheet(raw,[15,48,48,32,20,15,21,...spec.math.map(()=>12),16,16,14,14,16,16,26,14,14,16,16,14])],
 ['计分明细',sheet(marks,[15,11,15,17,21,20,17,16,37,41,47,46,34,32,30])],
 ['填写说明',sheet(notes,[21,100],false)]]
 const files={}
 const put=(path,s)=>{files[path]=strToU8(xml+s)}
 const rels=items=>'<Relationships xmlns="'+pkg+'">'+items.map(([type,target],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/'+type+'" Target="'+target+'"/>').join('')+'</Relationships>'
 put('_rels/.rels',rels([['officeDocument','xl/workbook.xml']]))
 const refs=sheets.map((s,i)=>['worksheet','worksheets/sheet'+(i+1)+'.xml'])
 put('xl/_rels/workbook.xml.rels',rels([...refs,['styles','styles.xml']]))
 put('xl/styles.xml',styles)
 put('xl/workbook.xml','<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets>'+sheets.map(([name],i)=>'<sheet name="'+name+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>')
 const types=[['sheet.main','workbook.xml'],['styles','styles.xml'],...refs]
 put('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+types.map(([kind,path])=>'<Override PartName="/xl/'+path+'" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.'+kind+'+xml"/>').join('')+'</Types>')
 sheets.forEach(([,s],i)=>put('xl/'+refs[i][1],s))
 return zipSync(files,{level:1})
}