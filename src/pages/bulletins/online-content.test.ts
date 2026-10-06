import {describe, expect, it} from 'vitest'
import {editableComponents, splitSentence, mergeSentence, changedWords, canConfirm, compareRecoveredComponents, mergeRecoveredComponents} from './online-content'
import type {components} from '@hallelujahhomechurch/hhc-web-client'

type Block = components['schemas']['OnlineBulletinBlock']
const block: Block = {id:'b',style:{fontSize:14,lineHeight:20,indent:0,firstLineIndent:2,spaceBefore:0,spaceAfter:0},sentences:[{id:'s',spans:[{text:'一😀',fontRole:'body'},{text:'經文',fontRole:'scripture'}],source:{page:1,box:{x:0,y:0,width:.5,height:.5}}}]}

describe('structured bulletin edits',()=>{
  it('preserves an explicit recovery order and incoming additions',()=>{
    const first:components['schemas']['OnlineBulletinComponent']={id:'a',type:'bodySection',bodySection:{kind:'sermon',title:block,blocks:[]}}
    const second={...first,id:'b'},added={...first,id:'c'}
    const units=compareRecoveredComponents([first,second],[second,first],[first,second,added])
    expect(units[0]).toMatchObject({componentId:'',blockId:'',local:['b','a'],incoming:['a','b','c'],suggestion:'conflict'})
    const merged=mergeRecoveredComponents(units,[{componentId:'',blockId:'',choice:'local'},{componentId:'c',blockId:'',choice:'incoming'}])
    expect(merged.map(component=>component.id)).toEqual(['b','a','c'])
    expect(JSON.stringify(merged)).not.toContain('"source"')
  })
  it('removes read-only provenance without changing stable anchors or the source',()=>{
    const source: components['schemas']['OnlineBulletinComponent'][]=[{id:'body',type:'bodySection',bodySection:{kind:'sermon',title:block,blocks:[block]}}]
    const clean=editableComponents(source)
    expect(JSON.stringify(clean)).not.toContain('"source"')
    expect(JSON.stringify(source)).toContain('"source"')
    expect(clean[0]?.id).toBe('body')
  })
  it('splits on Unicode scalar boundaries and retains styled text on merge',()=>{
    const split=splitSentence(block,0,2,'new-s')
    expect(split.sentences.map(s=>s.spans.map(p=>p.text).join(''))).toEqual(['一😀','經文'])
    expect(split.sentences.map(s=>s.id)).toEqual(['s','new-s'])
    expect(mergeSentence(split,0).sentences).toEqual([{id:'s',spans:block.sentences[0]!.spans}])
    expect(()=>splitSentence(block,0,0,'bad')).toThrow()
  })
  it('marks only changed words and blocks unknown review codes',()=>{
    expect(changedWords('Hello world','Hello church').map(p=>[p.text,p.changed])).toEqual([['Hello',false],[' ',false],['church',true]])
    expect(canConfirm([{code:'unknown_font_role',blocking:true}],true,true)).toBe(true)
    expect(canConfirm([{code:'unassigned_source_text',blocking:true}],true,true)).toBe(false)
    expect(canConfirm([],false,true)).toBe(false)
  })
})
