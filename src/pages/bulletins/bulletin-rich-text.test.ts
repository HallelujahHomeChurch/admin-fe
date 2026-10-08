import {describe,it,expect} from 'vitest'
import {newBlock} from './online-content'
import {blockToRichText,richTextToBlock,blocksToRichText,richTextToBlocks,pasteTextHTML} from './bulletin-rich-text'

describe('semantic rich text',()=>{
  it('pastes paragraphs and line breaks without foreign formatting or identities',()=>{
    expect(pasteTextHTML('<p data-edit-block="foreign"><b>第一行</b><br>第二行</p><p>第三行 &amp; &lt;文字&gt;</p>')).toBe('第一行<br>第二行<br>第三行 &amp; &lt;文字&gt;')
  })
  it('edits a multi-line hymn in one document without losing block or sentence IDs',()=>{
    const blocks=[newBlock(),newBlock()]
    blocks[0]!.sentences[0]!.spans[0]!.text='第一行'
    blocks[1]!.sentences[0]!.spans[0]!.text='第二行'
    const doc=blocksToRichText(blocks)
    expect(doc.content).toHaveLength(2)
    expect(richTextToBlocks(doc,blocks)).toEqual(blocks)
    doc.content![1]!.content![0]!.text='修正第二行'
    const edited=richTextToBlocks(doc,blocks)
    expect(edited[1]!.id).toBe(blocks[1]!.id)
    expect(edited[1]!.sentences[0]!.id).toBe(blocks[1]!.sentences[0]!.id)
    expect(edited[1]!.sentences[0]!.spans[0]!.text).toBe('修正第二行')
  })
  it('gives an inserted paragraph new IDs, without cloning an existing block identity',()=>{
    const blocks=[newBlock()]
    const doc=blocksToRichText(blocks)
    doc.content!.push(structuredClone(doc.content![0]!))
    const edited=richTextToBlocks(doc,blocks)
    expect(edited).toHaveLength(2)
    expect(edited[0]!.id).toBe(blocks[0]!.id)
    expect(edited[1]!.id).not.toBe(blocks[0]!.id)
    expect(edited[1]!.sentences[0]!.id).not.toBe(blocks[0]!.sentences[0]!.id)
  })
  it('keeps sentence identities, Unicode, line breaks and inline roles on round trip',()=>{
    const block=newBlock()
    block.sentences=[{id:'first',spans:[{text:'歡迎𠮷\n',fontRole:'body'},{text:'重點',fontRole:'emphasis',fontSize:14}]},{id:'second',spans:[{text:'經文',fontRole:'scripture'}]}]
    expect(richTextToBlock(blockToRichText(block),block)).toEqual(block)
  })
  it('preserves the original identity when all text is deleted',()=>{
    const block=newBlock()
    expect(richTextToBlock({type:'doc',content:[{type:'paragraph'}]},block).sentences).toEqual(block.sentences)
  })
  it('does not trust pasted identities or unknown formatting roles',()=>{
    const block=newBlock()
    const result=richTextToBlock({type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'新內容',marks:[{type:'sentenceIdentity',attrs:{id:'foreign'}},{type:'bulletinStyle',attrs:{fontRole:'invalid'}}]}]}]},block)
    expect(result.sentences).toEqual([{id:block.sentences[0]!.id,spans:[{text:'新內容',fontRole:'body'}]}])
  })
})
