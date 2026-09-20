import {describe, expect, it} from 'vitest'
import {mapStatementImages, statementDocumentFromTiptap, statementDocumentText, statementDocumentToTiptap, type StatementDocument} from './statement-document'

describe('statement document adapters', () => {
  it('round trips structure, marks, links, layout, and images', () => {
    const document: StatementDocument = {schemaVersion: 1, blocks: [
      {id: 'title', type: 'heading', level: 2, alignment: 'center', content: [{type: 'link', href: '/zh-Hant/about', content: [{type: 'text', text: '聲明', marks: ['strong']}]}]},
      {id: 'copy', type: 'paragraph', alignment: 'start', content: [{type: 'text', text: '請見 ', color: '#FF0000'}, {type: 'text', text: '藍色', color: '#0000FF', highlight: '#FFFF00'}, {type: 'link', href: 'https://example.com', content: [{type: 'text', text: '說明', marks: ['emphasis'], color: '#112233', highlight: '#EEDDCC'}]}]},
      {id: 'list', type: 'list', ordered: true, items: [{content: [{type: 'text', text: '第一點'}]}]},
      {id: 'photo', type: 'image', assetId: 'asset-1', size: 'medium', alignment: 'end', alt: {mode: 'text', text: '照片'}, caption: [{type: 'text', text: '圖說', marks: ['strong']}, {type: 'link', href: 'https://example.com', content: [{type: 'text', text: '來源'}]}]},
    ]}

    expect(statementDocumentFromTiptap(statementDocumentToTiptap(document))).toEqual(document)
  })
})

describe('pending statement images', () => {
  const document: StatementDocument = {schemaVersion: 1, blocks: [
    {id: 'first', type: 'paragraph', alignment: 'start', content: [{type: 'text', text: 'Before'}]},
    {id: 'pending', type: 'image', assetId: 'pending:photo', size: 'medium', alignment: 'center', alt: {mode: 'text', text: 'Photo'}},
    {id: 'last', type: 'paragraph', alignment: 'start', content: [{type: 'text', text: 'After'}]},
  ]}

  it('omits local files from the initial create payload without moving text', () => {
    expect(mapStatementImages(document, () => null).blocks.map((block) => block.id)).toEqual(['first', 'last'])
  })

  it('replaces the pending id at its original position after upload', () => {
    expect(mapStatementImages(document, () => 'stored-photo').blocks[1]).toEqual({
      id: 'pending', type: 'image', assetId: 'stored-photo', size: 'medium', alignment: 'center', alt: {mode: 'text', text: 'Photo'},
    })
  })
})

it('matches the API text projection for empty paragraphs and ordered lists', () => {
  const document: StatementDocument = {schemaVersion: 1, blocks: [
    {id: 'first', type: 'paragraph', alignment: 'start', content: [{type: 'text', text: '  First  '}]},
    {id: 'blank', type: 'paragraph', alignment: 'start', content: []},
    {id: 'list', type: 'list', ordered: true, items: [{content: [{type: 'text', text: 'One'}]}, {content: [{type: 'text', text: 'Two'}]}]},
  ]}
  expect(statementDocumentText(document)).toBe('First\n\n1. One\n\n2. Two')
})
