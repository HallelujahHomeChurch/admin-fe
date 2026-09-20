import Image from '@tiptap/extension-image'
import Link from '@tiptap/extension-link'
import TextAlign from '@tiptap/extension-text-align'
import {Extension} from '@tiptap/core'
import {Plugin} from '@tiptap/pm/state'
import {EditorContent, NodeViewWrapper, ReactNodeViewRenderer, useEditor, type Editor, type NodeViewProps} from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import {AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowUp, Bold, Heading2, Heading3, ImagePlus, Italic, Link as LinkIcon, List, ListOrdered, Pilcrow, Quote, Redo2, Replace, Undo2} from 'lucide-react'
import {useEffect, useRef, useState} from 'react'

import {useLocale} from '../../preferences/locale-context'
import {statementDocumentFromTiptap, statementDocumentToTiptap, statementImageCount, type StatementDocument} from './statement-document'

type UploadedImage = {assetId: string; previewUrl: string}
const imageSelections = new WeakMap<Editor, (file: File) => UploadedImage>()

function insertSelectedImage(editor: Editor, file: File) {
  const select = imageSelections.get(editor)
  if (!select || statementImageCount(statementDocumentFromTiptap(editor.getJSON())) >= 10) return
  try {
    const image = select(file)
    editor.chain().insertContentAt(editor.state.selection.to, {type: 'image', attrs: {src: image.previewUrl, blockId: crypto.randomUUID(), assetId: image.assetId, previewUrl: image.previewUrl, size: 'full', alignment: 'center', altMode: 'text', alt: '', caption: ''}}).run()
  } catch { /* parent reports the selection error */ }
}

const BlockID = Extension.create({
  name: 'statementBlockId',
  addGlobalAttributes: () => [{types: ['paragraph', 'heading', 'blockquote', 'bulletList', 'orderedList'], attributes: {blockId: {default: null}}}],
  addProseMirrorPlugins: () => [new Plugin({
    appendTransaction: (transactions, _previous, state) => {
      if (!transactions.some((transaction) => transaction.docChanged)) return null
      const seen = new Set<string>()
      const transaction = state.tr
      state.doc.descendants((node, pos) => {
        if (!['paragraph', 'heading', 'blockquote', 'bulletList', 'orderedList', 'image'].includes(node.type.name)) return
        const id = node.attrs.blockId as string | null
        if (!id || seen.has(id)) {
          const fresh = crypto.randomUUID()
          transaction.setNodeMarkup(pos, undefined, {...node.attrs, blockId: fresh})
          seen.add(fresh)
        } else seen.add(id)
      })
      return transaction.docChanged ? transaction.setMeta('addToHistory', false) : null
    },
  })],
})

const StatementImage = Image.extend({
  inline: false,
  group: 'block',
  addAttributes() {
    return {
      ...this.parent?.(),
      blockId: {default: null},
      assetId: {default: null},
      previewUrl: {default: ''},
      size: {default: 'full'},
      alignment: {default: 'center'},
      altMode: {default: 'text'},
      caption: {default: ''},
    }
  },
  addNodeView() { return ReactNodeViewRenderer(StatementImageView) },
})

// oxlint-disable-next-line react/only-export-components -- The editor and schema test share this fixed extension list.
export const statementEditorExtensions = [
  StarterKit.configure({link: false, heading: {levels: [2, 3]}, code: false, codeBlock: false, horizontalRule: false, strike: false, underline: false}),
  BlockID,
  Link.configure({openOnClick: false}),
  TextAlign.configure({types: ['heading', 'paragraph']}),
  StatementImage,
]

function StatementImageView({node, selected, updateAttributes, deleteNode, editor, getPos}: NodeViewProps) {
  const {messages} = useLocale()
  const decorative = node.attrs.altMode === 'decorative'
  const replaceInput = useRef<HTMLInputElement>(null)
  useEffect(() => () => { if (!String(node.attrs.assetId).startsWith('pending:') && String(node.attrs.previewUrl).startsWith('blob:')) URL.revokeObjectURL(node.attrs.previewUrl) }, [node.attrs.assetId, node.attrs.previewUrl])
  const move = (direction: -1 | 1) => {
    const pos = getPos()
    if (typeof pos !== 'number') return
    const adjacent = direction < 0 ? editor.state.doc.resolve(pos).nodeBefore : editor.state.doc.resolve(pos + node.nodeSize).nodeAfter
    if (!adjacent) return
    const target = direction < 0 ? pos - adjacent.nodeSize : pos + adjacent.nodeSize
    editor.view.dispatch(editor.state.tr.delete(pos, pos + node.nodeSize).insert(target, node))
  }
  const replace = (file: File) => {
    const select = imageSelections.get(editor)
    if (!select) return
    try {
      const image = select(file)
      updateAttributes({assetId: image.assetId, previewUrl: image.previewUrl})
    } catch { /* parent reports the selection error */ }
  }
  return <NodeViewWrapper as="figure" className={`statement-editor-image statement-editor-image--${node.attrs.size} statement-editor-image--${node.attrs.alignment} ${selected ? 'is-selected' : ''}`}>
    {node.attrs.previewUrl ? <img src={node.attrs.previewUrl} alt={decorative ? '' : node.attrs.alt} /> : <div className="statement-editor-image-placeholder">{messages.checkingImageStatus}</div>}
    <div className="statement-editor-image-fields" contentEditable={false}>
      <label><span>{messages.imageDescription}</span><input disabled={decorative} value={node.attrs.alt ?? ''} onChange={(event) => updateAttributes({alt: event.currentTarget.value})} /></label>
      <label className="content-checkbox"><input type="checkbox" checked={decorative} onChange={(event) => updateAttributes({altMode: event.currentTarget.checked ? 'decorative' : 'text', alt: event.currentTarget.checked ? '' : node.attrs.alt})} /><span>{messages.decorativeImage}</span></label>
      <label><span>{messages.imageCaption}</span><input value={node.attrs.caption ?? ''} onChange={(event) => updateAttributes({caption: event.currentTarget.value})} /></label>
      <div className="statement-editor-image-options">
        {(['small', 'medium', 'full'] as const).map((size) => <button key={size} type="button" className={node.attrs.size === size ? 'is-active' : ''} onClick={() => updateAttributes({size})}>{messages[`imageSize${size[0].toUpperCase()}${size.slice(1)}` as 'imageSizeSmall']}</button>)}
        {(['start', 'center', 'end'] as const).map((alignment) => <button key={alignment} type="button" className={node.attrs.alignment === alignment ? 'is-active' : ''} onClick={() => updateAttributes({alignment})}>{alignment === 'start' ? messages.alignLeft : alignment === 'center' ? messages.alignCenter : messages.alignRight}</button>)}
        <button type="button" title={messages.moveImageUp} aria-label={messages.moveImageUp} onClick={() => move(-1)}><ArrowUp size={16} /></button>
        <button type="button" title={messages.moveImageDown} aria-label={messages.moveImageDown} onClick={() => move(1)}><ArrowDown size={16} /></button>
        <button type="button" title={messages.replaceImage} aria-label={messages.replaceImage} onClick={() => replaceInput.current?.click()}><Replace size={16} /></button>
        <input ref={replaceInput} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {const file = event.currentTarget.files?.[0]; if (file) void replace(file); event.currentTarget.value = ''}} />
        <button type="button" className="statement-editor-remove-image" onClick={deleteNode}>{messages.delete}</button>
      </div>
    </div>
  </NodeViewWrapper>
}

export function StatementEditor({value, disabled, onChange, onSelectImage, onPasteImageError, onImageLimitError, loadPreview}: {
  value: StatementDocument
  disabled?: boolean
  onChange: (value: StatementDocument) => void
  onSelectImage?: (file: File) => UploadedImage
  onPasteImageError?: () => void
  onImageLimitError?: () => void
  loadPreview?: (assetId: string, signal: AbortSignal) => Promise<string>
}) {
  const {messages} = useLocale()
  const input = useRef<HTMLInputElement>(null)
  const editorRef = useRef<Editor | null>(null)
  const pasteImageErrorRef = useRef(onPasteImageError)
  pasteImageErrorRef.current = onPasteImageError
  const imageLimitErrorRef = useRef(onImageLimitError)
  imageLimitErrorRef.current = onImageLimitError
  const serialized = useRef(JSON.stringify(value))
  const [mode, setMode] = useState<'edit' | 'preview'>('edit')
  const editor = useEditor({
    extensions: statementEditorExtensions,
    editorProps: {handlePaste: (_view, event) => {
      const clipboard = event.clipboardData
      const files = Array.from(clipboard?.items ?? []).filter((item) => item.kind === 'file' && item.type.startsWith('image/')).map((item) => item.getAsFile()).filter((file): file is File => file !== null)
      if (!files.length) {
        if (!/<img(?:[\s/>])/i.test(clipboard?.getData('text/html') ?? '')) return false
        event.preventDefault()
        pasteImageErrorRef.current?.()
        return true
      }
      event.preventDefault()
      const current = editorRef.current
      if (!current?.isEditable) return true
      if (statementImageCount(statementDocumentFromTiptap(current.getJSON())) + files.length > 10) {
        imageLimitErrorRef.current?.()
        return true
      }
      for (const file of files) insertSelectedImage(current, file)
      return true
    }},
    content: statementDocumentToTiptap(value),
    editable: !disabled,
    immediatelyRender: false,
    onUpdate: ({editor: current}) => {
      const next = statementDocumentFromTiptap(current.getJSON())
      serialized.current = JSON.stringify(next)
      onChange(next)
    },
  })
  editorRef.current = editor

  useEffect(() => {
    if (!editor || !onSelectImage) return
    imageSelections.set(editor, onSelectImage)
    return () => { imageSelections.delete(editor) }
  }, [editor, onSelectImage])
  useEffect(() => {
    if (!editor || JSON.stringify(value) === serialized.current) return
    serialized.current = JSON.stringify(value)
    editor.commands.setContent(statementDocumentToTiptap(value), {emitUpdate: false})
  }, [editor, value])
  useEffect(() => { editor?.setEditable(!disabled) }, [disabled, editor])
  useEffect(() => {
    if (!editor || !loadPreview) return
    const images: Array<{assetId: string; pos: number}> = []
    editor.state.doc.descendants((node, pos) => { if (node.type.name === 'image' && node.attrs.assetId && !node.attrs.previewUrl) images.push({assetId: node.attrs.assetId, pos}) })
    let cancelled = false
    const controller = new AbortController()
    void Promise.all(images.map(async ({assetId, pos}) => {
      const previewUrl = await loadPreview(assetId, controller.signal).catch(() => '')
      if (!previewUrl) return
      if (cancelled) { if (!assetId.startsWith('pending:')) URL.revokeObjectURL(previewUrl); return }
      const node = editor.state.doc.nodeAt(pos)
      if (node?.type.name === 'image' && node.attrs.assetId === assetId) editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, {...node.attrs, previewUrl}).setMeta('preventUpdate', true).setMeta('addToHistory', false))
    }))
    return () => { cancelled = true; controller.abort() }
  }, [editor, loadPreview, value])

  if (!editor) return null
  const toolbarButton = (label: string, active: boolean, action: () => void, icon: React.ReactNode, disabledButton = false) => <button type="button" title={label} aria-label={label} aria-pressed={active} className={active ? 'is-active' : ''} disabled={disabled || disabledButton} onClick={action}>{icon}</button>
  const setLink = () => {
    const current = editor.getAttributes('link').href as string | undefined
    const href = window.prompt(messages.linkUrl, current ?? 'https://')
    if (href === null) return
    if (!href.trim()) editor.chain().focus().unsetLink().run()
    else editor.chain().focus().extendMarkRange('link').setLink({href: href.trim()}).run()
  }

  return <div className="statement-editor">
    <div className="statement-editor-mode" role="group" aria-label={messages.editorMode}>
      <button type="button" aria-pressed={mode === 'edit'} onClick={() => setMode('edit')}>{messages.edit}</button>
      <button type="button" aria-pressed={mode === 'preview'} onClick={() => setMode('preview')}>{messages.preview}</button>
    </div>
    <p className="form-hint">{messages.saveBeforeUpload}</p>
    {mode === 'edit' ? <><div className="statement-editor-toolbar" role="toolbar" aria-label={messages.formattingToolbar}>
      {toolbarButton(messages.bold, editor.isActive('bold'), () => editor.chain().focus().toggleBold().run(), <Bold size={17} />)}
      {toolbarButton(messages.italic, editor.isActive('italic'), () => editor.chain().focus().toggleItalic().run(), <Italic size={17} />)}
      {toolbarButton(messages.paragraph, editor.isActive('paragraph'), () => editor.chain().focus().setParagraph().run(), <Pilcrow size={17} />)}
      {toolbarButton(messages.heading2, editor.isActive('heading', {level: 2}), () => editor.chain().focus().toggleHeading({level: 2}).run(), <Heading2 size={17} />)}
      {toolbarButton(messages.heading3, editor.isActive('heading', {level: 3}), () => editor.chain().focus().toggleHeading({level: 3}).run(), <Heading3 size={17} />)}
      {toolbarButton(messages.bulletList, editor.isActive('bulletList'), () => editor.chain().focus().toggleBulletList().run(), <List size={17} />)}
      {toolbarButton(messages.orderedList, editor.isActive('orderedList'), () => editor.chain().focus().toggleOrderedList().run(), <ListOrdered size={17} />)}
      {toolbarButton(messages.quote, editor.isActive('blockquote'), () => editor.chain().focus().toggleBlockquote().run(), <Quote size={17} />)}
      {toolbarButton(messages.alignLeft, editor.isActive({textAlign: 'left'}), () => editor.chain().focus().setTextAlign('left').run(), <AlignLeft size={17} />)}
      {toolbarButton(messages.alignCenter, editor.isActive({textAlign: 'center'}), () => editor.chain().focus().setTextAlign('center').run(), <AlignCenter size={17} />)}
      {toolbarButton(messages.alignRight, editor.isActive({textAlign: 'right'}), () => editor.chain().focus().setTextAlign('right').run(), <AlignRight size={17} />)}
      {toolbarButton(messages.link, editor.isActive('link'), setLink, <LinkIcon size={17} />)}
      {toolbarButton(messages.insertImage, false, () => input.current?.click(), <ImagePlus size={17} />, !onSelectImage || statementImageCount(statementDocumentFromTiptap(editor.getJSON())) >= 10)}
      {toolbarButton(messages.undo, false, () => editor.chain().focus().undo().run(), <Undo2 size={17} />, !editor.can().undo())}
      {toolbarButton(messages.redo, false, () => editor.chain().focus().redo().run(), <Redo2 size={17} />, !editor.can().redo())}
      <input ref={input} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {const file = event.currentTarget.files?.[0]; if (file) insertSelectedImage(editor, file); event.currentTarget.value = ''}} />
    </div>
    <EditorContent editor={editor} /></> : <StatementPreview editor={editor} />}
  </div>
}

function StatementPreview({editor}: {editor: Editor}) {
  const document = statementDocumentFromTiptap(editor.getJSON())
  const urls = new Map<string, string>()
  editor.state.doc.descendants((node) => { if (node.type.name === 'image' && node.attrs.assetId && node.attrs.previewUrl) urls.set(node.attrs.assetId, node.attrs.previewUrl) })
  const text = (nodes: import('./statement-document').StatementInline[]) => nodes.map((node, index) => node.type === 'lineBreak' ? <br key={index} /> : node.type === 'link' ? <a key={index} href={node.href}>{text(node.content)}</a> : <span key={index} className={`${node.marks?.includes('strong') ? 'statement-preview-strong' : ''} ${node.marks?.includes('emphasis') ? 'statement-preview-emphasis' : ''}`}>{node.text}</span>)
  return <div className="statement-editor-preview">{document.blocks.map((block) => {
    if (block.type === 'paragraph') return <p key={block.id} data-align={block.alignment}>{text(block.content)}</p>
    if (block.type === 'heading') return block.level === 2 ? <h2 key={block.id} data-align={block.alignment}>{text(block.content)}</h2> : <h3 key={block.id} data-align={block.alignment}>{text(block.content)}</h3>
    if (block.type === 'quote') return <blockquote key={block.id}>{text(block.content)}</blockquote>
    if (block.type === 'list') { const ListTag = block.ordered ? 'ol' : 'ul'; return <ListTag key={block.id}>{block.items.map((item, index) => <li key={index}>{text(item.content)}</li>)}</ListTag> }
    return <figure key={block.id} data-size={block.size} data-align={block.alignment}>{urls.get(block.assetId) ? <img src={urls.get(block.assetId)} alt={block.alt.mode === 'text' ? block.alt.text : ''} /> : null}{block.caption?.length ? <figcaption>{text(block.caption)}</figcaption> : null}</figure>
  })}</div>
}
