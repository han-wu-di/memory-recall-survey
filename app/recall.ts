// Only input formatting is shared with the browser. The answer key stays on the server.
const separators = /[\s,、，。;；.．／\/|:：!！?？·•﹑]+/u
export function inputTerms(value:string){
  return value.normalize('NFKC').split(separators).filter(Boolean)
}
export function isEmptyAnswer(value:string){
  return inputTerms(value).length===0
}
