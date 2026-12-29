import {expect, it} from 'vitest'
import {uniqueAnnualNames} from './annual-names'

it('keeps identifiers for blank and ambiguous names across the unfiltered roster',()=>{
  const unique=uniqueAnnualNames([' Ｌin 愉','LIN愉','楊琳','　','蔡美','蔡美'])
  expect(['Lin 愉','蔡美','楊琳',' ','未知'].map(unique)).toEqual([false,false,true,false,false])
})
