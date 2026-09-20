import type {JSONContent} from '@tiptap/react'

export type StatementMark = 'strong' | 'emphasis'
export type StatementText = {type: 'text'; text: string; marks?: StatementMark[]; color?: string; highlight?: string}
export type StatementInline = StatementText | {type: 'lineBreak'} | {type: 'link'; href: string; title?: string; content: StatementText[]}
export type StatementDocument = {
  schemaVersion: 1
  blocks: Array<
    | {id: string; type: 'paragraph'; alignment: 'start' | 'center' | 'end'; content: StatementInline[]}
    | {id: string; type: 'heading'; level: 2 | 3; alignment: 'start' | 'center' | 'end'; content: StatementInline[]}
    | {id: string; type: 'quote'; content: StatementInline[]}
    | {id: string; type: 'list'; ordered: boolean; items: Array<{content: StatementInline[]}>}
    | {id: string; type: 'image'; assetId: string; size: 'small' | 'medium' | 'full'; alignment: 'start' | 'center' | 'end'; alt: {mode: 'text'; text: string} | {mode: 'decorative'}; caption?: StatementInline[]}
  >
}

export const emptyStatementDocument = (): StatementDocument => ({schemaVersion: 1, blocks: [{id: crypto.randomUUID(), type: 'paragraph', alignment: 'start', content: []}]})

export function statementDocumentFromText(body: string): StatementDocument {
  const lines = body.split(/\n{2,}/u)
  return {schemaVersion: 1, blocks: lines.map((text) => ({id: crypto.randomUUID(), type: 'paragraph', alignment: 'start', content: text ? [{type: 'text', text}] : []}))}
}

export function statementDocumentToTiptap(document: StatementDocument): JSONContent {
  return {type: 'doc', content: document.blocks.map((block) => {
    if (block.type === 'paragraph') return {type: 'paragraph', attrs: {blockId: block.id, textAlign: tiptapAlignment(block.alignment)}, content: inlineToTiptap(block.content)}
    if (block.type === 'heading') return {type: 'heading', attrs: {blockId: block.id, level: block.level, textAlign: tiptapAlignment(block.alignment)}, content: inlineToTiptap(block.content)}
    if (block.type === 'quote') return {type: 'blockquote', attrs: {blockId: block.id}, content: [{type: 'paragraph', content: inlineToTiptap(block.content)}]}
    if (block.type === 'list') return {type: block.ordered ? 'orderedList' : 'bulletList', attrs: {blockId: block.id}, content: block.items.map((item) => ({type: 'listItem', content: [{type: 'paragraph', content: inlineToTiptap(item.content)}]}))}
    return {type: 'image', attrs: {blockId: block.id, assetId: block.assetId, size: block.size, alignment: block.alignment, altMode: block.alt.mode, alt: block.alt.mode === 'text' ? block.alt.text : '', captionNodes: block.caption ?? []}}
  })}
}

export function statementDocumentFromTiptap(value: JSONContent): StatementDocument {
  const blocks: StatementDocument['blocks'] = []
  for (const node of value.content ?? []) {
    const id = typeof node.attrs?.blockId === 'string' ? node.attrs.blockId : crypto.randomUUID()
    if (node.type === 'paragraph') blocks.push({id, type: 'paragraph', alignment: statementAlignment(node.attrs?.textAlign), content: inlineFromTiptap(node.content)})
    else if (node.type === 'heading' && (node.attrs?.level === 2 || node.attrs?.level === 3)) blocks.push({id, type: 'heading', level: node.attrs.level, alignment: statementAlignment(node.attrs?.textAlign), content: inlineFromTiptap(node.content)})
    else if (node.type === 'blockquote') blocks.push({id, type: 'quote', content: inlineFromTiptap(node.content?.flatMap((child) => child.content ?? []))})
    else if (node.type === 'bulletList' || node.type === 'orderedList') blocks.push({id, type: 'list', ordered: node.type === 'orderedList', items: (node.content ?? []).map((item) => ({content: inlineFromTiptap(item.content?.flatMap((child) => child.content ?? []))}))})
    if (node.type === 'image' && typeof node.attrs?.assetId === 'string') {
      const altMode = node.attrs.altMode === 'decorative' ? 'decorative' : 'text'
      const caption = Array.isArray(node.attrs.captionNodes) && node.attrs.captionNodes.length ? node.attrs.captionNodes as StatementInline[] : undefined
      blocks.push({id, type: 'image', assetId: node.attrs.assetId, size: imageSize(node.attrs.size), alignment: statementAlignment(node.attrs.alignment), alt: altMode === 'decorative' ? {mode: 'decorative'} : {mode: 'text', text: typeof node.attrs.alt === 'string' ? node.attrs.alt : ''}, ...(caption ? {caption} : {})})
    }
  }
  return {schemaVersion: 1, blocks}
}

export function statementDocumentText(document: StatementDocument) {
  return document.blocks.flatMap((block) => block.type === 'list'
    ? block.items.map((item, index) => {
      const text = inlineText(item.content).trim()
      return text ? `${block.ordered ? `${index + 1}.` : '-'} ${text}` : ''
    })
    : block.type === 'image' ? [inlineText(block.caption ?? []).trim()] : [inlineText(block.content).trim()]).filter(Boolean).join('\n\n')
}

export function statementImageCount(document: StatementDocument) { return document.blocks.filter((block) => block.type === 'image').length }

export function mapStatementImages(document: StatementDocument, pendingAsset: (assetId: string) => string | null): StatementDocument {
  return {...document, blocks: document.blocks.flatMap((block) => {
    if (block.type !== 'image' || !block.assetId.startsWith('pending:')) return [block]
    const assetId = pendingAsset(block.assetId)
    return assetId ? [{...block, assetId}] : []
  })}
}

export function mapStatementText(document: StatementDocument, transform: (value: string) => string): StatementDocument {
  const next = structuredClone(document)
  const mapInline = (nodes: StatementInline[]) => nodes.forEach((node) => {
    if (node.type === 'text') node.text = transform(node.text)
    else if (node.type === 'link') mapInline(node.content)
  })
  next.blocks.forEach((block) => {
    if (block.type === 'list') block.items.forEach((item) => mapInline(item.content))
    else if (block.type === 'image') {
      if (block.alt.mode === 'text') block.alt.text = transform(block.alt.text)
      if (block.caption) mapInline(block.caption)
    } else mapInline(block.content)
  })
  return next
}

function inlineToTiptap(nodes: StatementInline[]): JSONContent[] {
  return nodes.flatMap((node) => {
    if (node.type === 'lineBreak') return [{type: 'hardBreak'}]
    if (node.type === 'link') return node.content.map((text) => ({type: 'text', text: text.text, marks: [...marksToTiptap(text), {type: 'link', attrs: {href: node.href, title: node.title ?? null}}]}))
    return [{type: 'text', text: node.text, marks: marksToTiptap(node)}]
  })
}

function inlineFromTiptap(nodes: JSONContent[] | undefined): StatementInline[] {
  const result: StatementInline[] = []
  for (const node of nodes ?? []) {
    if (node.type === 'hardBreak') { result.push({type: 'lineBreak'}); continue }
    if (node.type !== 'text' || !node.text) continue
    const link = node.marks?.find((mark) => mark.type === 'link')
    const text: StatementText = {type: 'text', text: node.text, ...(marksFromTiptap(node.marks).length ? {marks: marksFromTiptap(node.marks)} : {}), ...colorFromTiptap(node.marks)}
    if (link && typeof link.attrs?.href === 'string') {
      const previous = result.at(-1)
      if (previous?.type === 'link' && previous.href === link.attrs.href) previous.content.push(text)
      else result.push({type: 'link', href: link.attrs.href, ...(typeof link.attrs.title === 'string' ? {title: link.attrs.title} : {}), content: [text]})
    } else result.push(text)
  }
  return result
}

function marksToTiptap(text: StatementText) { return [...(text.marks?.map((mark) => ({type: mark === 'strong' ? 'bold' : 'italic'})) ?? []), ...(text.color ? [{type: 'statementColor', attrs: {value: text.color}}] : []), ...(text.highlight ? [{type: 'statementHighlight', attrs: {value: text.highlight}}] : [])] }
function marksFromTiptap(marks?: JSONContent['marks']): StatementMark[] { return marks?.flatMap((mark) => mark.type === 'bold' ? ['strong' as const] : mark.type === 'italic' ? ['emphasis' as const] : []) ?? [] }
function colorFromTiptap(marks?: JSONContent['marks']) {
  const color = marks?.find((mark) => mark.type === 'statementColor')?.attrs?.value
  const highlight = marks?.find((mark) => mark.type === 'statementHighlight')?.attrs?.value
  return {...(typeof color === 'string' && /^#[0-9A-F]{6}$/.test(color) ? {color} : {}), ...(typeof highlight === 'string' && /^#[0-9A-F]{6}$/.test(highlight) ? {highlight} : {})}
}
function inlineText(nodes: StatementInline[]): string { return nodes.map((node) => node.type === 'text' ? node.text : node.type === 'link' ? inlineText(node.content).trim() : '\n').join('') }
function tiptapAlignment(value: 'start' | 'center' | 'end') { return value === 'start' ? 'left' : value === 'end' ? 'right' : value }
function statementAlignment(value: unknown): 'start' | 'center' | 'end' { return value === 'center' ? 'center' : value === 'right' || value === 'end' ? 'end' : 'start' }
function imageSize(value: unknown): 'small' | 'medium' | 'full' { return value === 'small' || value === 'medium' ? value : 'full' }
