import {describe, expect, it} from 'vitest'
import {statementDocumentFromTiptap, statementDocumentToTiptap, type StatementDocument} from './statement-document'

describe('statement document adapters', () => {
  it('round trips structure, marks, links, layout, and images', () => {
    const document: StatementDocument = {schemaVersion: 1, blocks: [
      {id: 'title', type: 'heading', level: 2, alignment: 'center', content: [{type: 'link', href: '/zh-Hant/about', content: [{type: 'text', text: '聲明', marks: ['strong']}]}]},
      {id: 'copy', type: 'paragraph', alignment: 'start', content: [{type: 'text', text: '請見 '}, {type: 'link', href: 'https://example.com', content: [{type: 'text', text: '說明', marks: ['emphasis']}]}]},
      {id: 'list', type: 'list', ordered: true, items: [{content: [{type: 'text', text: '第一點'}]}]},
      {id: 'photo', type: 'image', assetId: 'asset-1', size: 'medium', alignment: 'end', alt: {mode: 'text', text: '照片'}, caption: [{type: 'text', text: '圖說'}]},
    ]}

    expect(statementDocumentFromTiptap(statementDocumentToTiptap(document))).toEqual(document)
  })
})
