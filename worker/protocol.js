import content from '../app/content.json'
import original from './original.json'
import twoSums from './two-sums.json'
import material from './material.json'

export const CURRENT = content.version
const active = {...material, math:content.math, secs:content.secs}
export function protocol(version){
  if(version===1)return original
  if(version===2)return twoSums
  if(version===CURRENT)return active
  throw new Error('Unknown questionnaire version')
}
