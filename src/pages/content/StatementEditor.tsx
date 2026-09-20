import Image from '@tiptap/extension-image'
import Link from '@tiptap/extension-link'
import TextAlign from '@tiptap/extension-text-align'
import {Extension, Mark} from '@tiptap/core'
import {NodeSelection, Plugin} from '@tiptap/pm/state'
import {EditorContent, NodeViewWrapper, ReactNodeViewRenderer, useEditor, useEditorState, type Editor, type NodeViewProps} from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import {AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowUp, Bold, Heading2, Heading3, Highlighter, ImagePlus, Italic, Link as LinkIcon, List, ListOrdered, Pilcrow, Quote, Redo2, Replace, Undo2} from 'lucide-react'
import {useEffect, useRef, useState} from 'react'

import {useLocale} from '../../preferences/locale-context'
import {statementDocumentFromTiptap, statementDocumentToTiptap, statementImageCount, type StatementDocument} from './statement-document'

type UploadedImage = {assetId: string; previewUrl: string}
const imageSelections = new WeakMap<Editor, (file: File) => UploadedImage>()
const paletteColors = ['#000000', '#404040', '#808080', '#FFFFFF', '#C00000', '#FF0000', '#FFC000', '#FFFF00', '#70AD47', '#00B050', '#00B0F0', '#0070C0', '#7030A0', '#C55A11', '#F4B183', '#BDD7EE']
const canonicalColor = (value: unknown) => typeof value === 'string' && /^#[0-9A-Fa-f]{6}$/.test(value) ? value.toUpperCase() : null

const StatementColor = Mark.create({
  name: 'statementColor',
  addAttributes: () => ({value: {default: null}}),
  renderHTML: ({mark}) => ['span', {style: canonicalColor(mark.attrs.value) ? `color: ${canonicalColor(mark.attrs.value)}` : ''}, 0],
})
const StatementHighlight = Mark.create({
  name: 'statementHighlight',
  addAttributes: () => ({value: {default: null}}),
  renderHTML: ({mark}) => ['span', {style: canonicalColor(mark.attrs.value) ? `background-color: ${canonicalColor(mark.attrs.value)}` : ''}, 0],
})

function selectionMarks(editor: Editor) {
  const {selection, storedMarks} = editor.state
  return storedMarks ?? selection.$from.nodeBefore?.marks ?? selection.$from.marks()
}

function selectedMark(editor: Editor, name: string): boolean | 'mixed' {
  const {selection} = editor.state
  if (selection.empty) return selectionMarks(editor).some((mark) => mark.type.name === name)
  const values = new Set<boolean>()
  editor.state.doc.nodesBetween(selection.from, selection.to, (node) => {
    if (node.isText) values.add(node.marks.some((mark) => mark.type.name === name))
  })
  return values.size > 1 ? 'mixed' : values.has(true)
}

function selectedColor(editor: Editor, name: string): string | 'mixed' | null {
  const {selection} = editor.state
  if (selection.empty) return canonicalColor(selectionMarks(editor).find((mark) => mark.type.name === name)?.attrs.value)
  const values = new Set<string | null>()
  editor.state.doc.nodesBetween(selection.from, selection.to, (node) => {
    if (node.isText) values.add(canonicalColor(node.marks.find((mark) => mark.type.name === name)?.attrs.value))
  })
  return values.size > 1 ? 'mixed' : values.values().next().value ?? null
}

function selectedAlignment(editor: Editor): 'start' | 'center' | 'end' | 'mixed' {
  const {selection} = editor.state
  const values = new Set<string>()
  editor.state.doc.nodesBetween(selection.from, selection.empty ? selection.from : selection.to, (node) => {
    if (node.type.name === 'paragraph' || node.type.name === 'heading') values.add(node.attrs.textAlign === 'center' ? 'center' : node.attrs.textAlign === 'right' ? 'end' : 'start')
  })
  return values.size > 1 ? 'mixed' : (values.values().next().value as 'start' | 'center' | 'end' | undefined) ?? 'start'
}

// oxlint-disable-next-line react/only-export-components -- The editor-state test drives real selection transactions.
export function useStatementToolbarState(editor: Editor | null) {
  return useEditorState({editor, selector: ({editor: current}) => {
    if (!current) return null
    const selected = current.state.selection
    const image = selected instanceof NodeSelection && selected.node.type.name === 'image' ? selected.node : null
    return {
      bold: selectedMark(current, 'bold'), italic: selectedMark(current, 'italic'), link: selectedMark(current, 'link'),
      color: selectedColor(current, 'statementColor'), highlight: selectedColor(current, 'statementHighlight'),
      paragraph: current.isActive('paragraph'), heading2: current.isActive('heading', {level: 2}), heading3: current.isActive('heading', {level: 3}),
      bulletList: current.isActive('bulletList'), orderedList: current.isActive('orderedList'), quote: current.isActive('blockquote'),
      alignment: image ? image.attrs.alignment as string : selectedAlignment(current),
      imagePos: image ? selected.from : null, imageSize: image?.attrs.size as string | undefined,
      canUndo: current.can().undo(), canRedo: current.can().redo(),
      imageCount: statementImageCount(statementDocumentFromTiptap(current.getJSON())),
    }
  }})
}

function insertSelectedImage(editor: Editor, file: File) {
  const select = imageSelections.get(editor)
  if (!select || statementImageCount(statementDocumentFromTiptap(editor.getJSON())) >= 10) return
  try {
    const image = select(file)
    editor.chain().insertContentAt(editor.state.selection.to, {type: 'image', attrs: {src: image.previewUrl, blockId: crypto.randomUUID(), assetId: image.assetId, previewUrl: image.previewUrl, size: 'full', alignment: 'center', altMode: 'text', alt: '', captionNodes: []}}).run()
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
      captionNodes: {default: []},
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
  StatementColor,
  StatementHighlight,
  StatementImage,
]

function StatementImageView({node, selected}: NodeViewProps) {
  const {messages} = useLocale()
  useEffect(() => () => { if (!String(node.attrs.assetId).startsWith('pending:') && String(node.attrs.previewUrl).startsWith('blob:')) URL.revokeObjectURL(node.attrs.previewUrl) }, [node.attrs.assetId, node.attrs.previewUrl])
  return <NodeViewWrapper as="figure" className={`statement-editor-image statement-editor-image--${node.attrs.size} statement-editor-image--${node.attrs.alignment} ${selected ? 'is-selected' : ''}`}>
    {node.attrs.previewUrl ? <img src={node.attrs.previewUrl} alt={node.attrs.altMode === 'decorative' ? '' : node.attrs.alt} /> : <div className="statement-editor-image-placeholder">{messages.checkingImageStatus}</div>}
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
  const replaceInput = useRef<HTMLInputElement>(null)
  const editorRef = useRef<Editor | null>(null)
  const pasteImageErrorRef = useRef(onPasteImageError)
  pasteImageErrorRef.current = onPasteImageError
  const imageLimitErrorRef = useRef(onImageLimitError)
  imageLimitErrorRef.current = onImageLimitError
  const serialized = useRef(JSON.stringify(value))
  const [mode, setMode] = useState<'edit' | 'preview'>('edit')
  const [palette, setPalette] = useState<'color' | 'highlight' | null>(null)
  const paletteSelection = useRef<{from: number; to: number} | null>(null)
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
  const toolbar = useStatementToolbarState(editor)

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
  const toolbarButton = (label: string, active: boolean | 'mixed', action: () => void, icon: React.ReactNode, disabledButton = false) => <button key={label} type="button" title={label} aria-label={label} aria-pressed={active === true ? true : active === 'mixed' ? 'mixed' : false} className={active === true ? 'is-active' : ''} disabled={disabled || disabledButton} onClick={action}>{icon}</button>
  const imagePos = toolbar?.imagePos
  const updateImage = (attrs: Record<string, unknown>) => editor.chain().focus().updateAttributes('image', attrs).run()
  const moveImage = (direction: -1 | 1) => {
    if (imagePos === null || imagePos === undefined) return
    const node = editor.state.doc.nodeAt(imagePos)
    if (!node) return
    const adjacent = direction < 0 ? editor.state.doc.resolve(imagePos).nodeBefore : editor.state.doc.resolve(imagePos + node.nodeSize).nodeAfter
    if (!adjacent) return
    const target = direction < 0 ? imagePos - adjacent.nodeSize : imagePos + adjacent.nodeSize
    editor.view.dispatch(editor.state.tr.delete(imagePos, imagePos + node.nodeSize).insert(target, node))
    editor.commands.setNodeSelection(target)
  }
  const replaceImage = (file: File) => {
    const select = imageSelections.get(editor)
    if (!select || imagePos === null || imagePos === undefined) return
    try {
      const image = select(file)
      updateImage({assetId: image.assetId, previewUrl: image.previewUrl, altMode: 'text', alt: '', captionNodes: []})
    } catch { /* parent reports the selection error */ }
  }
  const setAlignment = (alignment: 'start' | 'center' | 'end') => imagePos !== null && imagePos !== undefined
    ? updateImage({alignment})
    : editor.chain().focus().setTextAlign(alignment === 'start' ? 'left' : alignment === 'end' ? 'right' : 'center').run()
  const togglePalette = (kind: 'color' | 'highlight') => {
    paletteSelection.current = {from: editor.state.selection.from, to: editor.state.selection.to}
    setPalette(palette === kind ? null : kind)
  }
  const applyPalette = (value: string | null) => {
    if (!palette) return
    const name = palette === 'color' ? 'statementColor' : 'statementHighlight'
    const range = paletteSelection.current
    const chain = editor.chain().focus()
    if (range) chain.setTextSelection(range)
    if (value) chain.setMark(name, {value: canonicalColor(value)}).run()
    else chain.unsetMark(name).run()
    setPalette(null)
  }
  const setLink = () => {
    const current = editor.getAttributes('link').href as string | undefined
    const href = window.prompt(messages.linkUrl, current ?? 'https://')
    if (href === null) return
    if (!href.trim()) editor.chain().focus().unsetLink().run()
    else editor.chain().focus().extendMarkRange('link').setLink({href: href.trim()}).run()
  }

  return <div className="statement-editor">
    <div className="statement-editor-row">
    {mode === 'edit' ? <div className="statement-editor-toolbar" role="toolbar" aria-label={messages.formattingToolbar} data-alignment-state={toolbar?.alignment}>
      {toolbarButton(messages.undo, false, () => editor.chain().focus().undo().run(), <Undo2 size={17} />, !toolbar?.canUndo)}
      {toolbarButton(messages.redo, false, () => editor.chain().focus().redo().run(), <Redo2 size={17} />, !toolbar?.canRedo)}
      <span role="separator" aria-orientation="vertical" className="statement-editor-separator" />
      {imagePos === null || imagePos === undefined ? <>
      {toolbarButton(messages.bold, toolbar?.bold ?? false, () => editor.chain().focus().toggleBold().run(), <Bold size={17} />)}
      {toolbarButton(messages.italic, toolbar?.italic ?? false, () => editor.chain().focus().toggleItalic().run(), <Italic size={17} />)}
      {(['color', 'highlight'] as const).map((kind) => <button key={kind} type="button" title={kind === 'color' ? messages.textColor : messages.textHighlight} aria-label={kind === 'color' ? messages.textColor : messages.textHighlight} aria-expanded={palette === kind} aria-pressed={toolbar?.[kind] === 'mixed' ? 'mixed' : Boolean(toolbar?.[kind])} className={toolbar?.[kind] ? 'is-active' : ''} disabled={disabled} onClick={() => togglePalette(kind)}>{kind === 'color' ? <span className="statement-color-indicator" style={{borderColor: toolbar?.color && toolbar.color !== 'mixed' ? toolbar.color : undefined}}>A</span> : <Highlighter size={17} />}</button>)}
      {toolbarButton(messages.paragraph, toolbar?.paragraph ?? false, () => editor.chain().focus().setParagraph().run(), <Pilcrow size={17} />)}
      {toolbarButton(messages.heading2, toolbar?.heading2 ?? false, () => editor.chain().focus().toggleHeading({level: 2}).run(), <Heading2 size={17} />)}
      {toolbarButton(messages.heading3, toolbar?.heading3 ?? false, () => editor.chain().focus().toggleHeading({level: 3}).run(), <Heading3 size={17} />)}
      {toolbarButton(messages.bulletList, toolbar?.bulletList ?? false, () => editor.chain().focus().toggleBulletList().run(), <List size={17} />)}
      {toolbarButton(messages.orderedList, toolbar?.orderedList ?? false, () => editor.chain().focus().toggleOrderedList().run(), <ListOrdered size={17} />)}
      {toolbarButton(messages.quote, toolbar?.quote ?? false, () => editor.chain().focus().toggleBlockquote().run(), <Quote size={17} />)}
      </> : null}
      {toolbarButton(messages.alignLeft, toolbar?.alignment === 'start', () => setAlignment('start'), <AlignLeft size={17} />)}
      {toolbarButton(messages.alignCenter, toolbar?.alignment === 'center', () => setAlignment('center'), <AlignCenter size={17} />)}
      {toolbarButton(messages.alignRight, toolbar?.alignment === 'end', () => setAlignment('end'), <AlignRight size={17} />)}
      {imagePos === null || imagePos === undefined ? <>
      {toolbarButton(messages.link, toolbar?.link ?? false, setLink, <LinkIcon size={17} />)}
      {toolbarButton(messages.insertImage, false, () => input.current?.click(), <ImagePlus size={17} />, !onSelectImage || (toolbar?.imageCount ?? 0) >= 10)}
      </> : <>
        {(['small', 'medium', 'full'] as const).map((size) => toolbarButton(messages[`imageSize${size[0].toUpperCase()}${size.slice(1)}` as 'imageSizeSmall'], toolbar?.imageSize === size, () => updateImage({size}), <span key={size}>{messages[`imageSize${size[0].toUpperCase()}${size.slice(1)}` as 'imageSizeSmall']}</span>))}
        {toolbarButton(messages.moveImageUp, false, () => moveImage(-1), <ArrowUp size={17} />)}
        {toolbarButton(messages.moveImageDown, false, () => moveImage(1), <ArrowDown size={17} />)}
        {toolbarButton(messages.replaceImage, false, () => replaceInput.current?.click(), <Replace size={17} />)}
        {toolbarButton(messages.delete, false, () => editor.chain().focus().deleteSelection().run(), <span aria-hidden="true">×</span>)}
      </>}
      <input ref={input} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {const file = event.currentTarget.files?.[0]; if (file) insertSelectedImage(editor, file); event.currentTarget.value = ''}} />
      <input ref={replaceInput} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {const file = event.currentTarget.files?.[0]; if (file) replaceImage(file); event.currentTarget.value = ''}} />
    </div> : <div className="statement-editor-toolbar" />}
    <div className="statement-editor-mode" role="group" aria-label={messages.editorMode}>
      <button type="button" aria-pressed={mode === 'edit'} onClick={() => {setMode('edit'); setPalette(null)}}>{messages.edit}</button>
      <button type="button" aria-pressed={mode === 'preview'} onClick={() => {setMode('preview'); setPalette(null)}}>{messages.preview}</button>
    </div>
    {palette && mode === 'edit' ? <div className="statement-color-palette" role="group" aria-label={palette === 'color' ? messages.textColor : messages.textHighlight} onKeyDown={(event) => {if (event.key === 'Escape') {event.stopPropagation(); setPalette(null); editor.commands.focus()}}}>
      <div className="statement-color-grid">{paletteColors.map((color) => <button key={color} type="button" aria-label={color} aria-pressed={toolbar?.[palette] === color} title={color} style={{backgroundColor: color}} onClick={() => applyPalette(color)} />)}</div>
      <label>{messages.customColor}<input type="color" aria-label={messages.customColor} defaultValue="#000000" onChange={(event) => applyPalette(event.currentTarget.value)} /></label>
      <button type="button" onClick={() => applyPalette(null)}>{messages.clearColor}</button>
    </div> : null}
    </div>
    {mode === 'edit' ? <>
    <EditorContent editor={editor} /></> : <StatementPreview editor={editor} />}
  </div>
}

function StatementPreview({editor}: {editor: Editor}) {
  const document = statementDocumentFromTiptap(editor.getJSON())
  const urls = new Map<string, string>()
  editor.state.doc.descendants((node) => { if (node.type.name === 'image' && node.attrs.assetId && node.attrs.previewUrl) urls.set(node.attrs.assetId, node.attrs.previewUrl) })
  const text = (nodes: import('./statement-document').StatementInline[]) => nodes.map((node, index) => node.type === 'lineBreak' ? <br key={index} /> : node.type === 'link' ? <a key={index} href={node.href}>{text(node.content)}</a> : <span key={index} className={`${node.marks?.includes('strong') ? 'statement-preview-strong' : ''} ${node.marks?.includes('emphasis') ? 'statement-preview-emphasis' : ''}`} style={{color: node.color, backgroundColor: node.highlight}}>{node.text}</span>)
  return <div className="statement-editor-preview">{document.blocks.map((block) => {
    if (block.type === 'paragraph') return <p key={block.id} data-align={block.alignment}>{text(block.content)}</p>
    if (block.type === 'heading') return block.level === 2 ? <h2 key={block.id} data-align={block.alignment}>{text(block.content)}</h2> : <h3 key={block.id} data-align={block.alignment}>{text(block.content)}</h3>
    if (block.type === 'quote') return <blockquote key={block.id}>{text(block.content)}</blockquote>
    if (block.type === 'list') { const ListTag = block.ordered ? 'ol' : 'ul'; return <ListTag key={block.id}>{block.items.map((item, index) => <li key={index}>{text(item.content)}</li>)}</ListTag> }
    return <figure key={block.id} data-size={block.size} data-align={block.alignment}>{urls.get(block.assetId) ? <img src={urls.get(block.assetId)} alt={block.alt.mode === 'text' ? block.alt.text : ''} /> : null}{block.caption?.length ? <figcaption>{text(block.caption)}</figcaption> : null}</figure>
  })}</div>
}
