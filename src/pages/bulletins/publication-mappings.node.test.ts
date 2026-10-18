import {describe,it,expect} from 'vitest'
import {resolvePublicationMappings} from './publication-mappings'

describe('publication mapping review',()=>{
  it('keeps typo anchors automatic and requires an explicit removed/new decision',()=>{
    expect(resolvePublicationMappings(['a'],['a'],{})).toEqual({valid:true,mappings:[],invalidIds:[]})
    expect(resolvePublicationMappings(['a'],['b'],{}).valid).toBe(false)
    expect(resolvePublicationMappings(['a'],['b'],{a:{kind:'removed',targets:[]}}).valid).toBe(true)
  })
  it('requires complete split targets and all owners of a merged target',()=>{
    expect(resolvePublicationMappings(['a','b'],['a'],{b:{kind:'merged',targets:['a']}}).invalidIds).toEqual(['a','b'])
    expect(resolvePublicationMappings(['a'],['a','b'],{a:{kind:'split',targets:['a','b']}}).valid).toBe(true)
    expect(resolvePublicationMappings(['a'],['a','b'],{a:{kind:'split',targets:['b']}}).valid).toBe(false)
    expect(resolvePublicationMappings(['a','b'],['a'],{b:{kind:'merged',targets:['a']}}).valid).toBe(false)
    expect(resolvePublicationMappings(['a','b'],['a'],{a:{kind:'merged',targets:['a']},b:{kind:'merged',targets:['a']}}).valid).toBe(true)
    expect(resolvePublicationMappings(['a'],['a'],{a:{kind:'removed',targets:[]}}).valid).toBe(false)
  })
})
