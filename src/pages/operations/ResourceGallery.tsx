import { Button, Dialog } from '@hallelujahhomechurch/ui'
import { ArrowLeft, ArrowRight, ImagePlus, Star, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../../auth/auth-context'
import { AdminSectionCard } from '../../components/patterns/AdminSectionCard'
import { useLocale } from '../../preferences/locale-context'
import { bookingDetailCopy } from './booking-detail-copy'
import { mediaCopy } from './resource-media-copy'
import type { SectionProps } from './ResourceManagers'
import { useResourceSection } from './useResourceSection'
import './resource-gallery.css'

function PhotoPreview({resourceId, id, index}: {resourceId: string; id: string; index: number}) {
  const {operationsApi} = useAuth()
  const {locale,messages} = useLocale()
  const t = mediaCopy[locale]
  const label = t.preview + ' ' + (index + 1)
  const preview = useRef<HTMLDivElement>(null)
  const [visible,setVisible] = useState(false)
  useEffect(() => {
    if (!preview.current || typeof IntersectionObserver !== 'function') {setVisible(true); return}
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {setVisible(true); observer.disconnect()}
    }, {rootMargin: '240px'})
    observer.observe(preview.current)
    return () => observer.disconnect()
  }, [])
  const [url,setUrl] = useState('')
  const [attempt,retry] = useState(0)
  const [state,setState] = useState<'loading'|'pending'|'error'>('loading')
  useEffect(() => {
    if (!visible) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    let objectUrl = ''
    let tries = 0
    setUrl('')
    async function load() {
      try {
        const blob = await operationsApi.getGalleryImage(resourceId,id,controller.signal)
        if (controller.signal.aborted) return
        objectUrl = URL.createObjectURL(blob)
        setUrl(objectUrl)
      } catch (err) {
        if (controller.signal.aborted) return
        if (err && typeof err === 'object' && 'code' in err && err.code === 'photo_scan_pending' && ++tries < 12) {
          setState('pending')
          timer = setTimeout(() => void load(), 5000)
        } else setState('error')
      }
    }
    void load()
    return () => { controller.abort(); clearTimeout(timer); if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [operationsApi,resourceId,id,attempt,visible])
  return <div ref={preview}>{url ? <Dialog title={label} closeLabel={bookingDetailCopy[locale].close} trigger={<Button type="button" variant="ghost" className="resource-photo-preview" aria-label={label}><img src={url} alt=""/></Button>}>
    <img className="reservation-photo-original" src={url} alt={label}/>
  </Dialog> : <div className="resource-photo-status" role="status">{state === 'pending' ? t.pending : state === 'error' ? <Button size="sm" variant="ghost" onPress={() => retry(n => n+1)}>{t.failed} · {messages.retry}</Button> : messages.loading}</div>}</div>
}

type QueuedFile = {file: File; key: string}
export function ResourceGallery({resourceId,onState}: SectionProps) {
  const {operationsApi} = useAuth()
  const {locale,messages} = useLocale()
  const t = mediaCopy[locale]
  const read = useCallback((signal: AbortSignal) => operationsApi.getGallery(resourceId,signal),[operationsApi,resourceId])
  const section = useResourceSection(read,onState)
  const data = section.value
  const fileInput = useRef<HTMLInputElement>(null)
  const [invalid,setInvalid] = useState<'invalid'|'limit'|null>(null)
  const [queue,setQueue] = useState<QueuedFile[]>([])
  const uploading = useRef(false)
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => {mounted.current = false} },[])
  async function upload(files: QueuedFile[]) {
    if (uploading.current || !data || section.dirty || section.blocked) return
    uploading.current = true
    try {
      for (let i = 0; i < files.length && mounted.current; i++) {
        const entry = files[i]
        if (!await section.save(() => operationsApi.uploadGalleryImage(resourceId,entry.file,entry.key))) {
          if (mounted.current) setQueue(files.slice(i))
          return
        }
      }
      if (mounted.current) setQueue([])
    } finally {uploading.current = false}
  }
  function select(files: FileList | null) {
    if (!files?.length) return
    const list = Array.from(files)
    if (list.some(file => !['image/jpeg','image/png','image/webp'].includes(file.type) || file.size === 0 || file.size > 8*1024*1024)) {setInvalid('invalid'); return}
    if (list.length + (data?.photos.length ?? 0) > 24) {setInvalid('limit'); return}
    setInvalid(null)
    void upload(list.map(file => ({file,key:crypto.randomUUID()})))
  }
  function move(index: number, delta: number) {
    if (!data) return
    const photos = [...data.photos]
    photos.splice(index + delta,0,...photos.splice(index,1))
    section.edit({...data,photos})
  }
  const disabled = !data || section.blocked
  const uploadDisabled = disabled || section.dirty || queue.length > 0
  return <AdminSectionCard title={t.gallery} actions={<Button variant="secondary" size="sm" isDisabled={uploadDisabled} onPress={() => fileInput.current?.click()}><ImagePlus size={17}/>{t.upload}</Button>}>
    <input type="file" ref={fileInput} hidden multiple accept="image/jpeg,image/png,image/webp" onChange={e => {select(e.target.files); e.target.value = ''}}/>
    {!!data?.photos.length && <ol className="resource-gallery-grid">{data.photos.map((photo,index) => <li key={photo.id}>
      <PhotoPreview resourceId={resourceId} id={photo.id} index={index}/>
      <div className="resource-photo-controls">
        <Button size="sm" variant="ghost" isDisabled={disabled} aria-pressed={data.coverPhotoId === photo.id} onPress={() => section.edit({...data,coverPhotoId:photo.id})}><Star size={15}/>{data.coverPhotoId === photo.id ? t.cover : t.setCover}</Button>
        <Button size="sm" variant="ghost" isDisabled={disabled || index === 0} aria-label={t.before + ' ' + (index+1)} onPress={() => move(index,-1)}><ArrowLeft size={16}/></Button>
        <Button size="sm" variant="ghost" isDisabled={disabled || index === data.photos.length-1} aria-label={t.after + ' ' + (index+1)} onPress={() => move(index,1)}><ArrowRight size={16}/></Button>
        <Button size="sm" variant="ghost" isDisabled={disabled} aria-label={t.remove + ' ' + (index+1)} onPress={() => {
          const photos = data.photos.filter(p => p.id !== photo.id)
          section.edit({...data,photos,coverPhotoId:data.coverPhotoId === photo.id ? photos[0]?.id ?? null : data.coverPhotoId})
        }}><Trash2 size={15}/>{messages.delete}</Button>
      </div>
    </li>)}</ol>}
    <button type="button" className="resource-photo-drop" disabled={uploadDisabled} onClick={() => fileInput.current?.click()} onDragOver={e => e.preventDefault()} onDrop={e => {e.preventDefault(); if (!uploadDisabled) select(e.dataTransfer.files)}}>
      <ImagePlus aria-hidden="true" size={22}/>{t.uploadHint}
    </button>
    {invalid && <p role="alert">{t[invalid]}</p>}
    {section.state === 'saving' || section.state === 'loading' ? <p role="status">{messages.loading}</p> : section.state === 'saved' ? <p role="status">{t.saved}</p> : null}
    {(section.state === 'stale' || section.state === 'error') && <p role="alert">{section.state === 'stale' ? t.stale : t.failed}
      {queue.length && section.state !== 'stale' ? <Button variant="secondary" onPress={() => void upload(queue)}>{t.retryUpload}</Button> : <Button variant="secondary" onPress={section.reload}>{messages.retry}</Button>}
      {!!queue.length && <Button variant="ghost" onPress={() => {setQueue([]); section.reload()}}>{messages.cancel}</Button>}
    </p>}
    {data && section.dirty && <div className="toolbar-actions"><Button isDisabled={disabled} onPress={() => void section.save(() => operationsApi.setGallery(resourceId,data.version,data.photos.map(p => p.id),data.coverPhotoId))}>{messages.save}</Button>
      <Button variant="ghost" isDisabled={section.state === 'saving'} onPress={section.reset}>{messages.cancel}</Button></div>}
  </AdminSectionCard>
}
