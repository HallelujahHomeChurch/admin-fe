import {describe, expect, it} from 'vitest'
import {editableComponents, splitSentence, mergeSentence, changedWords, canConfirm, compareRecoveredComponents, mergeRecoveredComponents,componentSourcePages,withSourceEvidence} from './online-content'
import type {components} from '@hallelujahhomechurch/hhc-web-client'

type Block = components['schemas']['OnlineBulletinBlock']
const block: Block = {id:'b',style:{fontSize:14,lineHeight:20,indent:0,firstLineIndent:2,spaceBefore:0,spaceAfter:0},sentences:[{id:'s',spans:[{text:'一😀',fontRole:'body'},{text:'經文',fontRole:'scripture'}],source:{page:1,box:{x:0,y:0,width:.5,height:.5}}}]}

describe('structured bulletin edits',()=>{
  it('never labels an online layout page as a source PDF page',()=>{
    const document:components['schemas']['OnlineBulletinDocument']={issueId:'issue',series:'general',contentLocale:'zh-Hant',schemaVersion:'1',templateVersion:'v1',sourceAssetChecksum:'a'.repeat(64),sourcePageCount:8,components:[{id:'body',type:'bodySection',bodySection:{kind:'sermon',title:{...block,sentences:block.sentences.map(sentence=>({...sentence,source:{...sentence.source!,page:7}}))},blocks:[]}}],pages:[{id:'output-1',width:600,height:800}],layoutManifest:{templateVersion:'v1',rendererVersion:'v1',rendererArtifactSha256:'a'.repeat(64),assets:[],pages:[{pageId:'output-1',slots:[{id:'slot',componentId:'body',blockId:'b',box:{x:0,y:0,width:1,height:1},fragments:[]}]}]}}
    expect(componentSourcePages(document,'body')).toEqual([7]);
    expect(componentSourcePages({...document,components:editableComponents(document.components)},'body')).toEqual([]);
    const merged={...document,components:editableComponents(document.components)}
    expect(componentSourcePages(withSourceEvidence(merged,document),'body')).toEqual([7])
    expect(componentSourcePages(merged,'body')).toEqual([])
    expect(withSourceEvidence(merged,{...document,sourceAssetChecksum:'b'.repeat(64)})).toBe(merged)
    const changed=structuredClone(merged)
    const component=changed.components[0]!
    if(component.type!=='bodySection')throw new Error('fixture')
    const title=component.bodySection.title
    title.sentences[0]!.spans[0]!.text='changed'
    expect(componentSourcePages(withSourceEvidence(changed,document),'body')).toEqual([])
    const moved=structuredClone(merged);moved.components[0]!.id='moved'
    expect(componentSourcePages(withSourceEvidence(moved,document),'moved')).toEqual([])
    for(const identity of [{issueId:'other'},{contentLocale:'zh-Hans' as const},{sourcePageCount:9}])expect(withSourceEvidence(merged,{...document,...identity})).toBe(merged)
    const duplicate=structuredClone(document);duplicate.components.push(structuredClone(duplicate.components[0]!))
    expect(componentSourcePages(withSourceEvidence(merged,duplicate),'body')).toEqual([])
  })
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
