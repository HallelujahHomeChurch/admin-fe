import { expect, it } from 'vitest'
import { presetLeg, segmentGroups } from './ticket-flight'

it('prefills independent office defaults, preserving assignments and mixed batches',()=>{
  const common={airline:'Air',route:'TPE-KUL',default:true,date:'2027-04-03',time:'08:45',zone:'Asia/Taipei'}
  const groups=segmentGroups([{...common,id:'1',flight:'CI721',direction:'out'},
    {...common,id:'2',flight:'MH366',direction:'back',route:'KUL-TPE',date:'2027-04-08'}])
  const office={mode:'office'}
  const old={...office,plannedFlight:{...groups[0].flight,outFlight:'BR227'}}
  expect(presetLeg('out',groups,[office])?.flight).toBe('CI721')
  expect(presetLeg('back',groups,[office])?.flight).toBe('MH366')
  expect(presetLeg('out',groups,[old])?.flight).toBe('BR227')
  expect(presetLeg('out',groups,[office,old])).toBeUndefined()
  expect(presetLeg('out',groups,[{mode:'self'}])).toBeUndefined()
})
