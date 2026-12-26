import {build} from 'esbuild'
import {readFile, writeFile, mkdir} from 'node:fs/promises'
import path from 'node:path'

const out = process.argv[2] || 'work/preview-offline.html'
const bundle=await build({
  entryPoints:['scripts/practice.tsx'],bundle:true,write:false,jsx:'automatic',
  format:'iife',minify:true,charset:'utf8',define:{'process.env.NODE_ENV':'"production"'}
})
let js=bundle.outputFiles[0].text
for (const name of ['memory','cool','champ','cheer']){
  const key='/'+name+'.webp'
  if(!js.includes(key)) throw new Error('Missing image '+key)
  const asset=await readFile('public'+key)
  js=js.replaceAll(key,'data:image/webp;base64,'+asset.toString('base64'))
}
const css=await readFile('app/globals.css','utf8')
const localStyle=[
  '.lab label,.answer{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 0}',
  '.lab select{font:inherit;padding:8px 12px;min-height:44px;border:1px solid var(--line);border-radius:12px;background:white;color:var(--ink)}',
  '.lab p,.report .note{margin-top:14px}.answer{border-bottom:1px solid var(--line)}.answer dt{flex:none}.answer dd{font-weight:600;margin:0;word-break:break-word}',
  '.report .ends{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}.report dl{margin-block:18px}.lab,.report{font-size:16px}'
].join('\n')
const html=[
  '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">',
  '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">',
  '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:; form-action \'none\'; base-uri \'none\'; connect-src \'none\'">',
  '<title>词语记忆小任务 · 本地试填</title><style>',css,localStyle,
  '</style></head><body><div id="root"></div><script>',js.replace(/<\/script/gi,'<\\/script'),
  '</script></body></html>'
].join('\n')
await mkdir(path.dirname(out),{recursive:true})
await writeFile(out,html)
console.log('Built '+out+' ('+Buffer.byteLength(html)+' bytes)')
