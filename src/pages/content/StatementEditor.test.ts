import {Editor} from '@tiptap/core'
import {describe, expect, it} from 'vitest'

import {statementEditorExtensions} from './StatementEditor'

describe('Statement editor schema', () => {
  it('rejects editing formats that the Statement document cannot save', () => {
    const editor = new Editor({extensions: statementEditorExtensions})
    try {
      expect(editor.schema.nodes.codeBlock).toBeUndefined()
      expect(editor.schema.nodes.horizontalRule).toBeUndefined()
      expect(editor.schema.marks.code).toBeUndefined()
      expect(editor.schema.marks.strike).toBeUndefined()
      expect(editor.schema.marks.underline).toBeUndefined()
      expect(editor.commands.setHeading({level: 1})).toBe(false)
      expect(editor.commands.setHeading({level: 2})).toBe(true)
    } finally {
      editor.destroy()
    }
  })

  it('assigns a fresh block id when Enter splits a paragraph', () => {
    const editor = new Editor({extensions: statementEditorExtensions, content: {type: 'doc', content: [{type: 'paragraph', attrs: {blockId: 'original'}, content: [{type: 'text', text: 'FirstSecond'}]}]}})
    try {
      editor.commands.setTextSelection(6)
      expect(editor.commands.splitBlock()).toBe(true)
      const ids = editor.getJSON().content?.map((block) => block.attrs?.blockId)
      expect(ids).toHaveLength(2)
      expect(new Set(ids).size).toBe(2)
    } finally {
      editor.destroy()
    }
  })
})
