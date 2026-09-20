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
})
