import { Button, Field, Modal, StatusBadge } from '@hallelujahhomechurch/ui'
import { ImagePlus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent, type MutableRefObject, type ReactNode } from 'react'
import Cropper, { type Area, type Point } from 'react-easy-crop'

import { createCroppedBannerBlob, validateBannerSource } from '../../lib/banner-crop'
import type { AssetStatus, HomePageWriteInputV2 } from '../../lib/cms-api'
import { useLocale } from '../../preferences/locale-context'
import { contentLocales, type ContentLocale } from '../../preferences/preferences'

type HomeContent = HomePageWriteInputV2['translations'][number]['bodyJson']

export function HomeFields({ value, draft, locale, bannerStatus, uploading, disabled, onChange, onDraftChange, onUploadBanner, onRetryBanner, onError }: {
  value: HomeContent
  draft: HomePageWriteInputV2
  locale: ContentLocale
  bannerStatus?: AssetStatus
  uploading: boolean
  disabled: boolean
  onChange: (value: HomeContent) => void
  onDraftChange: (draft: HomePageWriteInputV2) => void
  onUploadBanner: (blob: Blob) => Promise<void>
  onRetryBanner: () => Promise<void>
  onError: (message: string) => void
}) {
  const { messages } = useLocale()
  const [open, setOpen] = useState(false)
  const [source, setSource] = useState('')
  const [crop, setCrop] = useState<Point>({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [croppedArea, setCroppedArea] = useState<Area | null>(null)
  const objectURL = useRef('')
  useEffect(() => () => releaseObjectURL(objectURL), [])

  const updateData = (patch: Partial<HomeContent['data']>) => onChange({ ...value, data: { ...value.data, ...patch } })
  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!validateBannerSource(file)) { onError(messages.bannerFileError); return }
    releaseObjectURL(objectURL)
    objectURL.current = URL.createObjectURL(file)
    setSource(objectURL.current)
    setCrop({ x: 0, y: 0 })
    setZoom(1)
    setCroppedArea(null)
    setOpen(true)
  }
  const close = () => { setOpen(false); releaseObjectURL(objectURL); setSource(''); setCroppedArea(null) }
  const apply = async () => {
    if (!croppedArea) return
    try { await onUploadBanner(await createCroppedBannerBlob(source, croppedArea)); close() }
    catch { onError(messages.bannerUploadError) }
  }
  const updateLocation = (index: number, patch: Partial<HomePageWriteInputV2['locations'][number]>) => onDraftChange({ ...draft, locations: draft.locations.map((location, current) => current === index ? { ...location, ...patch } : location) })
  const updateLocationTranslation = (index: number, patch: { name?: string; address?: string }) => {
    const location = draft.locations[index]
    updateLocation(index, { translations: location.translations.map((translation) => translation.locale === locale ? { ...translation, ...patch } : translation) })
  }

  return <div className="home-settings-fields">
    <EditorCard id="home-banner" title={messages.banner}>
      <div className="banner-editor-row">
        <label className="banner-file-button"><ImagePlus size={16} aria-hidden="true" />{messages.chooseBannerImage}<input accept="image/jpeg,image/png,image/webp" aria-label={messages.chooseBannerImage} className="sr-only" disabled={disabled || uploading} type="file" onChange={choose} /></label>
        <StatusBadge tone={bannerStatus?.scanStatus === 'clean' ? 'success' : bannerStatus?.retryable ? 'danger' : 'neutral'}>{uploading ? messages.processingPending : bannerStatus ? assetStatusLabel(bannerStatus, messages) : draft.bannerAssetId ? messages.checkingImageStatus : messages.none}</StatusBadge>
        {bannerStatus?.retryable ? <Button type="button" variant="secondary" isDisabled={disabled || uploading} onPress={() => void onRetryBanner()}>{messages.retry}</Button> : null}
      </div>
      <Field label={messages.heroTitle} value={value.data.heroTitle} onChange={(heroTitle) => updateData({ heroTitle })} />
      <Field label={messages.heroSubtitle} value={value.data.heroSubtitle} onChange={(heroSubtitle) => updateData({ heroSubtitle })} />
    </EditorCard>
    <EditorCard id="home-kingdom-joy" title={messages.kingdomJoy}><TextArea label={messages.kingdomJoyDescription} value={value.data.kingdomJoyDescription} onChange={(kingdomJoyDescription) => updateData({ kingdomJoyDescription })} /></EditorCard>
    <EditorCard id="home-about" title={messages.fixedPageAbout}><TextArea label={messages.aboutDescription} value={value.data.aboutDescription} onChange={(aboutDescription) => updateData({ aboutDescription })} /></EditorCard>
    <EditorCard id="home-locations" title={messages.locations}>
      {draft.locations.map((location, index) => {
        const translation = location.translations.find((item) => item.locale === locale)!
        return <fieldset aria-label={`${messages.locations} ${index + 1}`} className="location-card" key={location.key || index}>
          <div className="location-card-header"><strong>{translation.name || `${messages.locations} ${index + 1}`}</strong><Button className="compact-danger" type="button" variant="danger" onPress={() => onDraftChange({ ...draft, locations: draft.locations.filter((_, current) => current !== index) })}><Trash2 size={14} aria-hidden="true" />{messages.removeLocation}</Button></div>
          <div className="content-fields"><Field label={messages.stableKey} value={location.key} onChange={(key) => updateLocation(index, { key })} /><Field label={messages.mapUrl} value={location.mapHref} onChange={(mapHref) => updateLocation(index, { mapHref })} /><NumberField label={messages.sortOrder} value={location.sortOrder} onChange={(sortOrder) => updateLocation(index, { sortOrder })} /></div>
          <div className="content-fields"><Field label={messages.locationName} value={translation.name} onChange={(name) => updateLocationTranslation(index, { name })} /><TextArea label={messages.locationAddress} value={translation.address} onChange={(address) => updateLocationTranslation(index, { address })} /></div>
        </fieldset>
      })}
      <Button type="button" variant="secondary" onPress={() => onDraftChange({ ...draft, locations: [...draft.locations, { key: '', mapHref: '', sortOrder: Math.max(0, ...draft.locations.map((location) => location.sortOrder)) + 10, translations: contentLocales.map((code) => ({ locale: code, name: '', address: '' })) }] })}>{messages.addLocation}</Button>
    </EditorCard>
    <EditorCard id="home-external-links" title={messages.externalLinks}>
      <div className="content-fields"><Field label={messages.churchYoutubeUrl} value={draft.links.churchYoutube} onChange={(churchYoutube) => onDraftChange({ ...draft, links: { ...draft.links, churchYoutube } })} /><Field label={messages.churchFacebookUrl} value={draft.links.churchFacebook} onChange={(churchFacebook) => onDraftChange({ ...draft, links: { ...draft.links, churchFacebook } })} /><Field label={messages.musicYoutubeUrl} value={draft.links.musicYoutube} onChange={(musicYoutube) => onDraftChange({ ...draft, links: { ...draft.links, musicYoutube } })} /></div>
    </EditorCard>

    <Modal isOpen={open} onOpenChange={(next) => { if (!next) close() }}>
      <Modal.Backdrop><Modal.Container className="banner-modal-container" placement="center"><Modal.Dialog>
        <Modal.Header><Modal.Heading>{messages.cropBanner}</Modal.Heading></Modal.Header>
        <Modal.Body><div className="banner-cropper"><Cropper aspect={19 / 7} crop={crop} image={source} maxZoom={3} minZoom={1} onCropChange={setCrop} onCropComplete={(_, pixels) => setCroppedArea(pixels)} onZoomChange={setZoom} zoom={zoom} /></div><label className="banner-zoom-control"><span>{messages.zoom}</span><input aria-label={messages.zoom} max="3" min="1" step="0.01" type="range" value={zoom} onChange={(event) => setZoom(Number(event.target.value))} /></label></Modal.Body>
        <Modal.Footer><Button variant="ghost" onPress={close}>{messages.cancel}</Button><Button isDisabled={!croppedArea || uploading} onPress={() => void apply()}>{messages.applyCrop}</Button></Modal.Footer>
      </Modal.Dialog></Modal.Container></Modal.Backdrop>
    </Modal>
  </div>
}

function EditorCard({ id, title, children }: { id: string; title: string; children: ReactNode }) { return <section className="fixed-editor-card" id={id}><h2>{title}</h2>{children}</section> }
function TextArea({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) { return <label className="content-field"><span>{label}</span><textarea aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} /></label> }
function NumberField({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) { return <label className="content-field"><span>{label}</span><input aria-label={label} step="1" type="number" value={value} onChange={(event) => onChange(Number(event.target.value))} /></label> }
function releaseObjectURL(reference: MutableRefObject<string>) { if (reference.current) URL.revokeObjectURL(reference.current); reference.current = '' }
function assetStatusLabel(status: AssetStatus, messages: ReturnType<typeof useLocale>['messages']) { return status.scanStatus === 'pending' ? messages.scanPending : status.scanStatus === 'clean' ? messages.scanClean : status.scanStatus === 'infected' ? messages.scanInfected : messages.scanFailed }
