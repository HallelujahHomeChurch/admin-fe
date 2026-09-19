import { Button, Field, Modal, StatusBadge } from '@hallelujahhomechurch/ui'
import { ImagePlus, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent, type MutableRefObject, type ReactNode } from 'react'
import Cropper, { type Area, type Point } from 'react-easy-crop'

import { createCroppedBannerBlob, validateBannerSource } from '../../lib/banner-crop'
import type { AssetStatus, HomePageWriteInputV2 } from '../../lib/cms-api'
import { useLocale } from '../../preferences/locale-context'
import { contentLocales, type ContentLocale } from '../../preferences/preferences'
import { TranslationPair } from './TranslationPair'

type HomeContent = HomePageWriteInputV2['translations'][number]['bodyJson']

export function HomeFields({ sourceValue, value, draft, locale, sourceLabel, targetLabel, bannerStatus, bannerImageUrl, bannerPreviewRevision, uploading, disabled, kingdomJoyContent, onSourceChange, onChange, onDraftChange, onUploadBanner, onRetryBanner, onError }: {
  sourceValue: HomeContent
  value: HomeContent
  draft: HomePageWriteInputV2
  locale: ContentLocale
  sourceLabel: string
  targetLabel: string
  bannerStatus?: AssetStatus
  bannerImageUrl: string
  bannerPreviewRevision: number
  uploading: boolean
  disabled: boolean
  kingdomJoyContent?: ReactNode
  onSourceChange: (value: HomeContent) => void
  onChange: (value: HomeContent) => void
  onDraftChange: (draft: HomePageWriteInputV2) => void
  onUploadBanner: (blob: Blob) => Promise<string>
  onRetryBanner: () => Promise<void>
  onError: (message: string) => void
}) {
  const { messages } = useLocale()
  const [open, setOpen] = useState(false)
  const [source, setSource] = useState('')
  const [crop, setCrop] = useState<Point>({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [croppedArea, setCroppedArea] = useState<Area | null>(null)
  const [localPreview, setLocalPreview] = useState<{ assetId: string; url: string }>()
  const [failedBannerImageUrl, setFailedBannerImageUrl] = useState('')
  const [selectedLocation, setSelectedLocation] = useState(0)
  const sourceURL = useRef('')
  const previewURL = useRef('')
  const locationList = useRef<HTMLElement>(null)
  const focusLocationList = useRef(false)
  useEffect(() => () => { releaseObjectURL(sourceURL); releaseObjectURL(previewURL) }, [])
  useEffect(() => setFailedBannerImageUrl(''), [bannerImageUrl, bannerPreviewRevision])
  useEffect(() => { if (selectedLocation >= draft.locations.length) setSelectedLocation(Math.max(0, draft.locations.length - 1)) }, [draft.locations.length, selectedLocation])
  useEffect(() => {
    if (!focusLocationList.current) return
    focusLocationList.current = false
    ;(locationList.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]') ?? locationList.current?.querySelector<HTMLButtonElement>('button'))?.focus()
  }, [draft.locations.length, selectedLocation])

  const updateSourceData = (patch: Partial<HomeContent['data']>) => onSourceChange({ ...sourceValue, data: { ...sourceValue.data, ...patch } })
  const updateData = (patch: Partial<HomeContent['data']>) => onChange({ ...value, data: { ...value.data, ...patch } })
  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!validateBannerSource(file)) { onError(messages.bannerFileError); return }
    releaseObjectURL(sourceURL)
    sourceURL.current = URL.createObjectURL(file)
    setSource(sourceURL.current)
    setCrop({ x: 0, y: 0 })
    setZoom(1)
    setCroppedArea(null)
    setOpen(true)
  }
  const close = () => { setOpen(false); releaseObjectURL(sourceURL); setSource(''); setCroppedArea(null) }
  const apply = async () => {
    if (!croppedArea) return
    try {
      const blob = await createCroppedBannerBlob(source, croppedArea)
      const assetId = await onUploadBanner(blob)
      releaseObjectURL(previewURL)
      previewURL.current = URL.createObjectURL(blob)
      setLocalPreview({ assetId, url: previewURL.current })
      close()
    }
    catch { onError(messages.bannerUploadError) }
  }
  const updateLocation = (index: number, patch: Partial<HomePageWriteInputV2['locations'][number]>) => onDraftChange({ ...draft, locations: draft.locations.map((location, current) => current === index ? { ...location, ...patch } : location) })
  const updateLocationTranslationFor = (index: number, translationLocale: ContentLocale, patch: { name?: string; address?: string }) => {
    const location = draft.locations[index]
    updateLocation(index, { translations: location.translations.map((translation) => translation.locale === translationLocale ? { ...translation, ...patch } : translation) })
  }
  const updateLocationTranslation = (index: number, patch: { name?: string; address?: string }) => updateLocationTranslationFor(index, locale, patch)

  const bannerPreview = localPreview && localPreview.assetId === draft.bannerAssetId ? localPreview.url : bannerImageUrl
  const visibleBannerPreview = bannerPreview === failedBannerImageUrl ? '' : bannerPreview
  const location = draft.locations[selectedLocation]
  const sourceLocationTranslation = location?.translations.find((item) => item.locale === 'zh-Hant')
  const locationTranslation = location?.translations.find((item) => item.locale === locale)

  return <div className="home-settings-fields">
    <EditorCard id="home-banner" title={messages.banner} description={messages.bannerDescription}>
      <div className="banner-editor">
        {visibleBannerPreview ? <div className="banner-preview-frame"><img alt={messages.bannerPreview} src={visibleBannerPreview} onError={() => setFailedBannerImageUrl(visibleBannerPreview)} /><div className="banner-preview-actions"><label className="banner-change-action"><ImagePlus size={16} aria-hidden="true" />{messages.replaceBannerImage}<input accept="image/jpeg,image/png,image/webp" aria-label={messages.replaceBannerImage} className="sr-only" disabled={disabled || uploading} type="file" onChange={choose} /></label></div></div>
          : <label className="banner-empty-state"><input accept="image/jpeg,image/png,image/webp" aria-label={messages.uploadBannerImage} className="sr-only" disabled={disabled || uploading} type="file" onChange={choose} /><ImagePlus size={28} aria-hidden="true" /><strong>{messages.clickToUpload}</strong><span>{messages.bannerUploadHint}</span></label>}
        <div className="banner-status-row"><StatusBadge tone={bannerStatus?.scanStatus === 'clean' ? 'success' : bannerStatus?.retryable ? 'danger' : 'neutral'}>{uploading ? messages.processingPending : bannerStatus ? assetStatusLabel(bannerStatus, messages) : draft.bannerAssetId ? messages.checkingImageStatus : messages.none}</StatusBadge>{bannerStatus?.retryable ? <Button type="button" variant="secondary" isDisabled={disabled || uploading} onPress={() => void onRetryBanner()}>{messages.retry}</Button> : null}</div>
      </div>
      <TranslationPair sourceLabel={sourceLabel} targetLabel={targetLabel} source={<Field label={messages.heroTitle} value={sourceValue.data.heroTitle} onChange={(heroTitle) => updateSourceData({ heroTitle })} />} target={<Field label={messages.heroTitle} value={value.data.heroTitle} onChange={(heroTitle) => updateData({ heroTitle })} />} />
      <TranslationPair sourceLabel={sourceLabel} targetLabel={targetLabel} source={<Field label={messages.heroSubtitle} value={sourceValue.data.heroSubtitle} onChange={(heroSubtitle) => updateSourceData({ heroSubtitle })} />} target={<Field label={messages.heroSubtitle} value={value.data.heroSubtitle} onChange={(heroSubtitle) => updateData({ heroSubtitle })} />} />
    </EditorCard>
    <EditorCard id="home-kingdom-joy" title={messages.kingdomJoy}><TranslationPair sourceLabel={sourceLabel} targetLabel={targetLabel} source={<TextArea label={messages.kingdomJoyDescription} value={sourceValue.data.kingdomJoyDescription} onChange={(kingdomJoyDescription) => updateSourceData({ kingdomJoyDescription })} />} target={<TextArea label={messages.kingdomJoyDescription} value={value.data.kingdomJoyDescription} onChange={(kingdomJoyDescription) => updateData({ kingdomJoyDescription })} />} />{kingdomJoyContent}</EditorCard>
    <EditorCard id="home-about" title={messages.fixedPageAbout}><TranslationPair sourceLabel={sourceLabel} targetLabel={targetLabel} source={<TextArea label={messages.aboutDescription} value={sourceValue.data.aboutDescription} onChange={(aboutDescription) => updateSourceData({ aboutDescription })} />} target={<TextArea label={messages.aboutDescription} value={value.data.aboutDescription} onChange={(aboutDescription) => updateData({ aboutDescription })} />} /></EditorCard>
    <EditorCard id="home-locations" title={messages.locations} description={messages.locationsDescription}>
      <div className="location-workspace">
        <section aria-label={messages.locationList} className="location-list" ref={locationList} role="region"><header><div><span>{messages.homeDisplayItems}</span><strong>{messages.locationManagement}</strong></div><Button aria-label={messages.addLocation} type="button" variant="secondary" onPress={() => { onDraftChange({ ...draft, locations: [...draft.locations, { key: '', mapHref: '', sortOrder: Math.max(0, ...draft.locations.map((item) => item.sortOrder)) + 10, translations: contentLocales.map((code) => ({ locale: code, name: '', address: '' })) }] }); setSelectedLocation(draft.locations.length) }}><Plus size={16} aria-hidden="true" />{messages.addLocation}</Button></header>
          {draft.locations.map((item, index) => { const translation = item.translations.find((entry) => entry.locale === 'zh-Hant')!; return <button aria-pressed={selectedLocation === index} key={`${item.key}-${index}`} type="button" onClick={() => setSelectedLocation(index)}><strong>{translation.name || `${messages.locations} ${index + 1}`}</strong><span>{translation.address}</span></button> })}
        </section>
        <section aria-label={messages.editLocation} className="location-editor" role="region">
          {location && sourceLocationTranslation && locationTranslation ? <><header><div><span>{messages.editLocation}</span><strong>{sourceLocationTranslation.name || `${messages.locations} ${selectedLocation + 1}`}</strong></div><Button aria-label={messages.removeLocation} className="mobile-icon-action location-delete" type="button" variant="ghost" onPress={() => { focusLocationList.current = true; setSelectedLocation(Math.max(0, Math.min(selectedLocation, draft.locations.length - 2))); onDraftChange({ ...draft, locations: draft.locations.filter((_, index) => index !== selectedLocation) }) }}><Trash2 size={16} aria-hidden="true" /><span className="mobile-action-label">{messages.remove}</span></Button></header>
            <TranslationPair sourceLabel={sourceLabel} targetLabel={targetLabel} source={<Field label={messages.locationName} value={sourceLocationTranslation.name} onChange={(name) => updateLocationTranslationFor(selectedLocation, 'zh-Hant', { name })} />} target={<Field label={messages.locationName} value={locationTranslation.name} onChange={(name) => updateLocationTranslation(selectedLocation, { name })} />} />
            <TranslationPair sourceLabel={sourceLabel} targetLabel={targetLabel} source={<TextArea label={messages.locationAddress} value={sourceLocationTranslation.address} onChange={(address) => updateLocationTranslationFor(selectedLocation, 'zh-Hant', { address })} />} target={<TextArea label={messages.locationAddress} value={locationTranslation.address} onChange={(address) => updateLocationTranslation(selectedLocation, { address })} />} />
            <Field label={messages.mapUrl} value={location.mapHref} onChange={(mapHref) => updateLocation(selectedLocation, { mapHref })} />
            <div className="location-shared-fields"><Field label={messages.stableKey} value={location.key} onChange={(key) => updateLocation(selectedLocation, { key })} /><NumberField label={messages.sortOrder} value={location.sortOrder} onChange={(sortOrder) => updateLocation(selectedLocation, { sortOrder })} /></div></> : <p className="location-empty">{messages.noLocations}</p>}
        </section>
      </div>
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

function EditorCard({ id, title, description, children }: { id: string; title: string; description?: string; children: ReactNode }) { return <section className="fixed-editor-card" id={id}><header><div><h2>{title}</h2>{description ? <p>{description}</p> : null}</div></header>{children}</section> }
function TextArea({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) { return <label className="content-field"><span>{label}</span><textarea aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} /></label> }
function NumberField({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) { return <label className="content-field"><span>{label}</span><input aria-label={label} step="1" type="number" value={value} onChange={(event) => onChange(Number(event.target.value))} /></label> }
function releaseObjectURL(reference: MutableRefObject<string>) { if (reference.current) URL.revokeObjectURL(reference.current); reference.current = '' }
function assetStatusLabel(status: AssetStatus, messages: ReturnType<typeof useLocale>['messages']) { return status.scanStatus === 'pending' ? messages.scanPending : status.scanStatus === 'clean' ? messages.scanClean : status.scanStatus === 'infected' ? messages.scanInfected : messages.scanFailed }
