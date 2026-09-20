import {render, renderHook, screen, waitFor} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {Editor} from '@tiptap/core'
import {describe, expect, it, vi} from 'vitest'

import {statementEditorExtensions, useStatementToolbarState} from './StatementEditor'
import {StatementEditor} from './StatementEditor'
import {LocaleProvider} from '../../preferences/locale-context'
import type {StatementDocument} from './statement-document'
import {statementDocumentFromTiptap, statementDocumentToTiptap} from './statement-document'

const content = {type: 'doc', content: [{type: 'paragraph', content: [
  {type: 'text', text: 'Bold', marks: [{type: 'bold'}]},
  {type: 'text', text: ' plain'},
  {type: 'text', text: 'Link', marks: [{type: 'link', attrs: {href: 'https://example.com'}}]},
]}]}

describe('Statement editor toolbar', () => {
  it('follows caret movement without changing the document', async () => {
    const onChange = vi.fn()
    const editor = new Editor({extensions: statementEditorExtensions, content, onUpdate: onChange})
    try {
      const {result} = renderHook(() => useStatementToolbarState(editor))
      editor.commands.setTextSelection(2)
      await waitFor(() => expect(result.current?.bold).toBe(true))
      editor.commands.setTextSelection(8)
      await waitFor(() => expect(result.current?.bold).toBe(false))
      editor.commands.setTextSelection(5)
      await waitFor(() => expect(result.current?.bold).toBe(true))
      editor.commands.setTextSelection(12)
      await waitFor(() => expect(result.current?.link).toBe(true))
      expect(onChange).not.toHaveBeenCalled()
      editor.commands.insertContent('!')
      await waitFor(() => expect(result.current?.canUndo).toBe(true))
    } finally { editor.destroy() }
  })

  it('tracks independent colors and mixed ranges while preserving typing marks', async () => {
    const editor = new Editor({extensions: statementEditorExtensions, content: {type: 'doc', content: [{type: 'paragraph', content: [
      {type: 'text', text: 'Red', marks: [{type: 'statementColor', attrs: {value: '#FF0000'}}, {type: 'statementHighlight', attrs: {value: '#FFFF00'}}]},
      {type: 'text', text: 'Blue', marks: [{type: 'statementColor', attrs: {value: '#0000FF'}}]},
    ]}]}})
    try {
      const {result} = renderHook(() => useStatementToolbarState(editor))
      editor.commands.setTextSelection(2)
      await waitFor(() => expect(result.current).toMatchObject({color: '#FF0000', highlight: '#FFFF00'}))
      editor.commands.setTextSelection({from: 2, to: 6})
      await waitFor(() => expect(result.current).toMatchObject({color: 'mixed', highlight: 'mixed'}))
      editor.chain().focus().setMark('statementHighlight', {value: '#00FF00'}).run()
      expect(editor.getJSON().content?.[0].content?.some((node) => 'text' in node && node.text?.includes('ed') && node.marks?.some((mark) => mark.type === 'statementColor') && node.marks?.some((mark) => mark.type === 'statementHighlight' && mark.attrs?.value === '#00FF00'))).toBe(true)
      editor.commands.undo()
      expect(editor.getJSON().content?.[0].content?.[0].marks).toEqual(expect.arrayContaining([expect.objectContaining({type: 'statementHighlight', attrs: {value: '#FFFF00'}})]))
      editor.commands.setTextSelection(4)
      await waitFor(() => expect(result.current?.color).toBe('#FF0000'))
      editor.commands.insertContent('X')
      expect(editor.getJSON().content?.[0].content?.[0]).toMatchObject({text: 'RedX', marks: expect.arrayContaining([expect.objectContaining({type: 'statementColor', attrs: {value: '#FF0000'}})])})
      editor.commands.unsetMark('statementColor')
      editor.commands.insertContent('Y')
      expect(editor.getJSON().content?.[0].content?.some((node) => 'text' in node && node.text?.includes('Y') && !node.marks?.some((mark) => mark.type === 'statementColor'))).toBe(true)
    } finally { editor.destroy() }
  })

  it('shows two independent palettes and keeps Preview local', async () => {
    const onChange = vi.fn()
    const value: StatementDocument = {schemaVersion: 1, blocks: [{id: 'copy', type: 'paragraph', alignment: 'start', content: [{type: 'text', text: 'Copy'}]}]}
    render(<LocaleProvider><StatementEditor value={value} onChange={onChange} /></LocaleProvider>)
    onChange.mockClear()
    const toolbar = screen.getByRole('toolbar', {name: 'Text formatting toolbar'})
    expect(toolbar.querySelectorAll('button')[0]).toHaveAttribute('aria-label', 'Undo')
    expect(toolbar.querySelectorAll('button')[1]).toHaveAttribute('aria-label', 'Redo')
    expect(toolbar.querySelector('[role="separator"]')).toBeInTheDocument()
    expect(toolbar.parentElement).toContainElement(screen.getByRole('group', {name: 'Editor mode'}))
    expect(screen.queryByText(/upload when you save/)).not.toBeInTheDocument()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', {name: 'Text color'}))
    expect(screen.getByRole('group', {name: 'Text color'})).toBeInTheDocument()
    expect(screen.getByRole('button', {name: '#FF0000'})).toBeInTheDocument()
    expect(screen.getByRole('button', {name: 'Default color'})).toBeInTheDocument()
    await user.click(screen.getByRole('button', {name: 'Highlight'}))
    expect(screen.getByRole('group', {name: 'Highlight'})).toBeInTheDocument()
    await user.click(screen.getByRole('button', {name: 'Preview'}))
    expect(screen.queryByRole('group', {name: 'Highlight'})).not.toBeInTheDocument()
    expect(screen.getByText('Copy')).toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('uses the shared alignment buttons for a selected image and keeps legacy metadata', async () => {
    const value: StatementDocument = {schemaVersion: 1, blocks: [
      {id: 'copy', type: 'paragraph', alignment: 'start', content: [{type: 'text', text: 'Copy'}]},
      {id: 'photo', type: 'image', assetId: 'stored', size: 'medium', alignment: 'center', alt: {mode: 'decorative'}, caption: [{type: 'text', text: 'Old', marks: ['strong']}, {type: 'link', href: 'https://example.com', content: [{type: 'text', text: ' link'}]}]},
    ]}
    const editor = new Editor({extensions: statementEditorExtensions, content: statementDocumentToTiptap(value)})
    try {
      const {result} = renderHook(() => useStatementToolbarState(editor))
      editor.commands.setNodeSelection(editor.state.doc.child(0).nodeSize)
      await waitFor(() => expect(result.current).toMatchObject({imageSize: 'medium', alignment: 'center'}))
      editor.chain().focus().updateAttributes('image', {alignment: 'end', size: 'small'}).run()
      expect(statementDocumentFromTiptap(editor.getJSON()).blocks[1]).toEqual({...value.blocks[1], alignment: 'end', size: 'small'})
      editor.commands.setTextSelection(5)
      editor.commands.insertContent('!')
      expect(statementDocumentFromTiptap(editor.getJSON()).blocks[1]).toEqual({...value.blocks[1], alignment: 'end', size: 'small'})
      editor.commands.setNodeSelection(editor.state.doc.child(0).nodeSize)
      editor.chain().focus().updateAttributes('image', {assetId: 'new', altMode: 'text', alt: '', captionNodes: []}).run()
      expect(statementDocumentFromTiptap(editor.getJSON()).blocks[1]).toMatchObject({assetId: 'new', alt: {mode: 'text', text: ''}})
      expect(statementDocumentFromTiptap(editor.getJSON()).blocks[1]).not.toHaveProperty('caption')
    } finally { editor.destroy() }
  })

  it('marks a range spanning different paragraph alignments as mixed', async () => {
    const editor = new Editor({extensions: statementEditorExtensions, content: {type: 'doc', content: [
      {type: 'paragraph', attrs: {textAlign: 'left'}, content: [{type: 'text', text: 'Left'}]},
      {type: 'paragraph', attrs: {textAlign: 'right'}, content: [{type: 'text', text: 'Right'}]},
    ]}})
    try {
      const {result} = renderHook(() => useStatementToolbarState(editor))
      editor.commands.setTextSelection(9)
      await waitFor(() => expect(result.current?.alignment).toBe('end'))
      editor.commands.setTextSelection({from: 2, to: 10})
      await waitFor(() => expect(result.current?.alignment).toBe('mixed'))
    } finally { editor.destroy() }
  })
})
