import {useReleaseHold} from '../lib/use-release-hold'
import type {BulletinPublicationOutcome} from '@hallelujahhomechurch/hhc-web-client'
import {bulletinChecksum} from './bulletins/bulletin-file'
import {bulletinDeletionMessage,bulletinDeleteError} from './bulletins/bulletin-deletion'
import {BulletinEditionAvailability,BulletinPublicationStatus,BulletinPublicationBadge,BulletinPublicationAction} from './bulletins/BulletinPublicationStatus'
import {readPublicationUpdate,savePublicationUpdate,clearPublicationUpdate,type PendingPublicationUpdate} from './bulletins/pending-publication-update'
import { IconButton, AlertDialog, Button, DatePicker, Dialog, Form, Input, Label, Modal, ProgressBar, StatusBadge, TextField, useToast } from '@hallelujahhomechurch/ui'
import { ArrowLeft, CloudOff, Send, FileText, RotateCcw, Save, Trash2, Upload, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useBlocker, useNavigate, useParams } from 'react-router-dom'
import type {OnlineBulletinState,BulletinPublicationUpdateInput} from '@hallelujahhomechurch/hhc-web-client'
import {acceptBulletinSnapshot} from './bulletins/bulletin-durable-progress'
import './bulletins/publication-plan.css'
import {canChangePDFPlan,canOfferEarlyPDF} from './bulletins/publication-plan'
import {usePublicationControlsCopy} from './bulletins/publication-controls-copy'
import {automaticPublicationGate,acceptsPublicationSnapshot} from './bulletins/bulletin-publication-gate'
import './bulletins/pending-bulletin-upload.css'
import {loadPendingUpload,discardUnavailableUpload,finishUnavailableUploadReset,writePendingUpload,clearPendingUpload,type PendingBulletinUpload} from './bulletins/pending-bulletin-upload'
import {useOnlineCopy} from './bulletins/online-copy'
import {bulletinProductionPending,bulletinOnlineStatus} from './bulletins/online-content'

import { useAuth } from '../auth/auth-context'
import { hasPermission } from '../lib/access-control'
import { startBoundedPolling } from '../lib/bounded-polling'
import { type AssetStatus, type BulletinIssue, type BulletinRevision, type BulletinStatus } from '../lib/cms-api'
import { fillBlankZhHans } from '../lib/zh-hans'
import { useLocale } from '../preferences/locale-context'
import { bulletinEditions, bulletinSeries, isBulletinEdition, localeMetadata, type BulletinEdition, type BulletinSeries } from '../preferences/preferences'

const MAX_PDF_SIZE = 20 << 20
const API_UPLOAD_TIMEOUT_MS = 15_000
const FILE_UPLOAD_TIMEOUT_MS = 120_000
type UploadDialog = { edition: BulletinEdition } | null
type PublicationDialog = { edition: BulletinEdition; action: 'publish' | 'unpublish'; scope:string; canonicalVersion:number; onlineVersion:number; documentId:string; mode:'ordinary'|'early'|'pdf_only'; preservePDF:boolean } | null
type UploadStage = 'idle' | 'preparing' | 'uploading' | 'attaching'

export function BulletinDetailPage() {
  const { issueId } = useParams<{ issueId: string }>()
  const navigate = useNavigate()
  const { cmsApi, profile } = useAuth()
  const { messages, locale } = useLocale()
  const onlineCopy=useOnlineCopy()
  const controlsCopy=usePublicationControlsCopy()
  const onlineScope=JSON.stringify([profile?.id??null,issueId??null])
  const currentScope=useRef(onlineScope)
  currentScope.current=onlineScope
  useEffect(()=>{currentScope.current=onlineScope;return()=>{currentScope.current=''}},[onlineScope])
  const [onlineSnapshot,setOnlineSnapshot]=useState<{scope:string;value:OnlineBulletinState}|null>(null)
  const online=onlineSnapshot?.scope===onlineScope?onlineSnapshot.value:null
  const [onlineErrorScope,setOnlineErrorScope]=useState<string|null>(null)
  const onlineStatusError=onlineErrorScope===onlineScope
  const onlineObservation=useRef<{scope:string;value:OnlineBulletinState|null;error:boolean}>({scope:onlineScope,value:null,error:false})
  if(onlineObservation.current.scope!==onlineScope)onlineObservation.current={scope:onlineScope,value:null,error:false}
  const uploadAuthority=useRef<{scope:string;version:number;settled:boolean}|null>(null)
  const restorePendingUpload=()=>{const loaded=loadPendingUpload(profile?.id??'',issueId??'');return {scope:onlineScope,packet:loaded.kind==='pending'?loaded.packet:null,unavailable:loaded.kind==='unavailable'}}
  const pendingUploadRef=useRef<{scope:string;packet:PendingBulletinUpload|null;unavailable?:boolean}>(restorePendingUpload())
  if(pendingUploadRef.current.scope!==onlineScope)pendingUploadRef.current=restorePendingUpload()
  const pendingUploadUnavailable=Boolean(pendingUploadRef.current.unavailable)
  const pendingUpload=pendingUploadRef.current.packet
  const [uploadResolutionSnapshot,setUploadResolution]=useState<{scope:string;kind:'attached'|'fenced'}|null>(null)
  const uploadResolution=uploadResolutionSnapshot?.scope===onlineScope?uploadResolutionSnapshot.kind:null
  const [onlinePollingRevision,setOnlinePollingRevision]=useState(0)
  const [notifySubscribers,setNotifySubscribers]=useState(false)
  const [unpublishOnline,setUnpublishOnline]=useState(false)
  const toast = useToast()
  const canWrite = hasPermission(profile, 'cms:bulletins:write')
  const canUpload = canWrite
  const canPublish = hasPermission(profile, 'cms:bulletins:publish')
  const uploadPermission=useRef(false)
  uploadPermission.current=canUpload&&canPublish
  const [issue, setIssue] = useState<BulletinIssue | null>(null)
  const [awaitingOutcome, setAwaitingOutcome] = useState(false)
  const latestIssue=useRef<{scope:string;value:BulletinIssue|null}>({scope:onlineScope,value:null})
  if(latestIssue.current.scope!==onlineScope)latestIssue.current={scope:onlineScope,value:null}
  const [isLoading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [confirmReload, setConfirmReload] = useState(false)
  const [uploadDialog, setUploadDialog] = useState<UploadDialog>(null)
  const [publicationDialog, setPublicationDialog] = useState<PublicationDialog>(null)
  const [uploadTitle, setUploadTitle] = useState('')
  const [uploadSubtitle, setUploadSubtitle] = useState('')
  const [uploadAutomatic,setUploadAutomatic]=useState(true)
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [uploadStage, setUploadStage] = useState<UploadStage>('idle')
  const [uploadedAsset, setUploadedAsset] = useState<{ id: string; checksum: string; baseline: BulletinIssue } | null>(null)
  const [uploadConflict, setUploadConflict] = useState<BulletinIssue | null>(null)
  const uploadBusy = useRef(false)
  const [isSaving, setSaving] = useState(false)
  const [titles, setTitles] = useState<Record<string, string>>({})
  const [subtitles, setSubtitles] = useState<Record<string, string>>({})
  const [issueNumber, setIssueNumber] = useState('')
  const [issueDate, setIssueDate] = useState<string | null>(null)
  const [revisions, setRevisions] = useState<BulletinRevision[]>([])
  const [isLoadingRevisions, setLoadingRevisions] = useState(false)
  const [assetStatuses, setAssetStatuses] = useState<Record<string, AssetStatus>>({})
  const [assetStatusError, setAssetStatusError] = useState<string | null>(null)
  const [assetPollingRevision, setAssetPollingRevision] = useState(0)
  const allowNavigation = useRef(false)
  const pollingIssueID = issue?.id
  const pollingIssueStatus = issue?.status
  const productPreparing = issue?.publicationOutcome?.status==='preparing'
  const productFlow = Boolean((issue?.publicationOutcome || awaitingOutcome) && (issue?.issueNumber??0)>=1739)
  const productCorrection = productFlow && !['draft','withdrawn'].includes(issue?.publicationOutcome?.status??'draft')
  const saveLabel=productCorrection?(locale==='en'?'Save and update':'儲存並更新'):messages.save
  const [pendingUpdate,setPendingUpdate]=useState<PendingPublicationUpdate|null>(()=>readPublicationUpdate(profile?.id??'',issueId??''))
  const [updateRetry,setUpdateRetry]=useState(0)
  const unconfirmedRequest=Boolean(pendingUpdate||pendingUpload)
  const [showAllEditions,setShowAllEditions]=useState(false)
  const assetPollingKey = issue?.versions.filter(isBulletinEdition).map((version) => version.pdfAssetId).filter(Boolean).sort().join(',') ?? ''
  const automaticUploadEligible=canPublish&&Boolean(issue&&(issue.issueNumber??0)>=1739&&uploadDialog?.edition.series==='general'&&uploadDialog.edition.locale==='zh-Hant')
  const conflictingEdition = uploadConflict?.versions.find(item => uploadDialog && matchesEdition(item, uploadDialog.edition))
  const metadataDirty = Boolean(issue && issueDate && (Number(issueNumber) !== (issue.publicationOutcome?.pendingMetadata?.issueNumber??issue.issueNumber) || issueDate !== (issue.publicationOutcome?.pendingMetadata?.issueDate??issue.issueDate)))
  const versionsDirty = issue?.versions.some((version) => isBulletinEdition(version) && ((titles[editionKey(version)]?.trim() ?? '') !== editionMetadata(issue,version).title || (subtitles[editionKey(version)]?.trim() ?? '') !== editionMetadata(issue,version).subtitle)) ?? false
  const hasLegacyEditions = issue?.versions.some((version) => !isBulletinEdition(version)) ?? false
  const isDirty = useMemo(() => metadataDirty || bulletinEditions.some((edition) => {
    const key = editionKey(edition)
    const version = editionMetadata(issue,edition)
    return (titles[key] ?? '') !== (version?.title ?? '') || (subtitles[key] ?? '') !== (version?.subtitle ?? '')
  }), [issue, metadataDirty, subtitles, titles])
  const replaceIssue=useCallback((next: BulletinIssue, { preserveDraft = false, resetEdition }: { preserveDraft?: boolean; resetEdition?: BulletinEdition } = {}) => {
    if(currentScope.current!==onlineScope||next.id!==issueId||next.version<(latestIssue.current.value?.version??0))return
    const previous=latestIssue.current.value
    latestIssue.current={scope:onlineScope,value:next}
    const packet=pendingUploadRef.current.packet
    if(packet&&next.version>packet.version&&next.versions.find(version=>version.series===packet.input.series&&version.locale===packet.input.locale)?.pdfAssetId!==packet.assetId){
      clearPendingUpload(packet);pendingUploadRef.current={scope:onlineScope,packet:null};uploadAuthority.current=null;setUploadResolution({scope:onlineScope,kind:'fenced'})
    }
    setIssue(next)
    setAwaitingOutcome(false)
    const saved = Object.fromEntries(next.versions.filter(isBulletinEdition).map((version) => [editionKey(version), editionMetadata(next,version)]))
    const resetKey = resetEdition ? editionKey(resetEdition) : undefined
    // Background-created editions and unchanged fields follow the server; only actual edits stay local.
    const reconcileFields=(current:Record<string,string>,field:'title'|'subtitle')=>Object.fromEntries(bulletinEditions.map(edition=>{
      const key=editionKey(edition)
      const before=editionMetadata(previous,edition)[field]
      const value=current[key]??before
      return [key,preserveDraft&&key!==resetKey&&value!==before?value:saved[key]?.[field]??'']
    }))
    setTitles(current=>reconcileFields(current,'title'))
    setSubtitles(current=>reconcileFields(current,'subtitle'))
    setIssueNumber(current=>preserveDraft&&current!==String(previous?.publicationOutcome?.pendingMetadata?.issueNumber??previous?.issueNumber??'')?current:String(next.publicationOutcome?.pendingMetadata?.issueNumber??next.issueNumber??''))
    setIssueDate(current=>preserveDraft&&current!==(previous?.publicationOutcome?.pendingMetadata?.issueDate??previous?.issueDate??null)?current:next.publicationOutcome?.pendingMetadata?.issueDate??next.issueDate)
    if (preserveDraft) return
  },[onlineScope,issueId])

  function replaceMutationIssue(next: BulletinIssue, options?: Parameters<typeof replaceIssue>[1]) {
    if(currentScope.current!==onlineScope||next.id!==issueId||next.version<(latestIssue.current.value?.version??0))return
    replaceIssue(next,options)
    // Mutation receipts describe the write; GET owns the current publication projection.
    if(productFlow&&!next.publicationOutcome)setAwaitingOutcome(true)
  }

  const sourceGateApplies=(edition:BulletinEdition)=>edition.series==='general'&&edition.locale==='zh-Hant'&&Boolean(issue&&(issue.issueNumber??0)>=1739)
  const publicationGate=()=>automaticPublicationGate(onlineObservation.current.value,{issueId:issueId??'',canonicalVersion:issue?.version??-1},{refreshError:onlineObservation.current.error,uploadPending:uploadAuthority.current?.scope===onlineScope||Boolean(pendingUploadRef.current.packet)||Boolean(pendingUploadRef.current.unavailable)})
  const gate=publicationGate()
  useEffect(()=>{if(gate&&publicationDialog?.mode==='ordinary'&&publicationDialog.action==='publish'&&publicationDialog.edition.series==='general'&&publicationDialog.edition.locale==='zh-Hant'&&(issue?.issueNumber??0)>=1739)setPublicationDialog(null)},[gate,publicationDialog,issue?.issueNumber])
  const blocker = useBlocker(({ currentLocation, nextLocation }) => !allowNavigation.current && (isDirty||unconfirmedRequest) && currentLocation.pathname !== nextLocation.pathname)

  useEffect(()=>{
    if(isSaving||issue?.id!==issueId||!issue?.versions.some(version=>version.series==='general'&&version.locale==='zh-Hant'))return
    return startBoundedPolling({poll:async signal=>{
      const uploadAtStart=uploadAuthority.current
      const value=await cmsApi.onlineBulletins.getOnlineBulletinState({issueId:issue.id,series:'general',contentLocale:'zh-Hant'},signal)
      if(signal.aborted)return false
      if(!acceptsPublicationSnapshot(onlineObservation.current.value,value,{issueId:issue.id,contentLocale:'zh-Hant'})||acceptBulletinSnapshot(onlineObservation.current.value,value)!==value||value.canonicalVersion<issue.version){onlineObservation.current.error=true;setOnlineErrorScope(onlineScope);return true}
      const packet=pendingUploadRef.current.packet
      if(packet&&issue.version>packet.version&&value.canonicalVersion===issue.version){
        const attached=issue.versions.find(version=>version.series===packet.input.series&&version.locale===packet.input.locale)?.pdfAssetId===packet.assetId
        clearPendingUpload(packet);pendingUploadRef.current={scope:onlineScope,packet:null};uploadAuthority.current=null
        setUploadResolution({scope:onlineScope,kind:attached?'attached':'fenced'})
      }
      if(uploadAtStart?.settled&&uploadAuthority.current===uploadAtStart&&uploadAtStart.scope===onlineScope&&value.canonicalVersion===issue.version&&value.canonicalVersion>=uploadAtStart.version)uploadAuthority.current=null
      onlineObservation.current={scope:onlineScope,value,error:false}
      setOnlineSnapshot({scope:onlineScope,value})
      setOnlineErrorScope(null)
      const source=issue.versions.find(version=>version.series==='general'&&version.locale==='zh-Hant')
      if(value.canonicalVersion>issue.version||Boolean(value.automation?.autoPublish&&value.pdfStatus&&value.pdfStatus!==source?.status)){
        const next=await cmsApi.getBulletin(issue.id,signal)
        if(!signal.aborted)replaceIssue(next,{preserveDraft:true})
      }
      return bulletinProductionPending(value)||automaticPublicationGate(value,{issueId:issue.id,canonicalVersion:issue.version},{uploadPending:uploadAuthority.current?.scope===onlineScope||Boolean(pendingUploadRef.current.packet)||Boolean(pendingUploadRef.current.unavailable)})!==null
    },onError:()=>{onlineObservation.current.error=true;setOnlineErrorScope(onlineScope)},onTimeout:()=>{onlineObservation.current.error=true;setOnlineErrorScope(onlineScope)}})
  },[cmsApi,issue?.id,issue?.version,issue?.versions,issueId,onlineScope,onlinePollingRevision,replaceIssue,isSaving])

  useEffect(() => {
    if (!issueId) { setError(messages.loadBulletinsError); setLoading(false); return }
    const controller = new AbortController()
    setLoading(true)
    setIssue(null)
    setPendingUpdate(readPublicationUpdate(profile?.id??'',issueId))
    setError(null)
    allowNavigation.current = false
    void cmsApi.getBulletin(issueId, controller.signal).then(replaceIssue).catch(() => {
      if (!controller.signal.aborted) setError(messages.loadBulletinsError)
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [cmsApi, issueId, messages.loadBulletinsError, reloadKey,replaceIssue,profile?.id])

  useReleaseHold(isDirty || unconfirmedRequest)
  useEffect(() => {
    if (!isDirty&&!unconfirmedRequest) return
    const preventDataLoss = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', preventDataLoss)
    return () => window.removeEventListener('beforeunload', preventDataLoss)
  }, [isDirty,unconfirmedRequest])

  useEffect(() => {
    if (!pollingIssueID || !pollingIssueStatus || !isPublicationPending(pollingIssueStatus) && !productPreparing && !awaitingOutcome) return
    return startBoundedPolling({
      poll: async (signal) => {
        const next = await cmsApi.getBulletin(pollingIssueID, signal)
        if(signal.aborted)return false
        if(next.version<(latestIssue.current.value?.version??0))return true
        replaceIssue(next,{preserveDraft:true})
        setError((current) => current === messages.refreshPublicationError ? null : current)
        return isPublicationPending(next.status)||next.publicationOutcome?.status==='preparing'
      },
      onError: () => setError(messages.refreshPublicationError),
      onTimeout: () => setError(messages.refreshPublicationError),
    })
  }, [cmsApi, messages.refreshPublicationError, pollingIssueID, pollingIssueStatus,productPreparing,awaitingOutcome,replaceIssue])

  useEffect(()=>{
    if(!pendingUpdate||pendingUpdate.accountId!==profile?.id||pendingUpdate.issueId!==issueId||!canWrite||!canPublish)return
    return startBoundedPolling({timeoutMs:60_000,poll:async signal=>{
      try {
        await cmsApi.updateBulletinPublication(pendingUpdate.issueId,pendingUpdate.version,pendingUpdate.input,pendingUpdate.key,signal)
      } catch(e) {
        if(signal.aborted)return false
        const status=typeof e==='object'&&e!==null&&'status' in e?Number(e.status):0
        if(status>=400&&status<500&&status!==408&&status!==429){
          clearPublicationUpdate(pendingUpdate);setPendingUpdate(null)
          setError(status===409||status===412?onlineCopy.publicationChanged:messages.saveDraftError)
          return false
        }
        throw e
      }
      if(signal.aborted||currentScope.current!==onlineScope)return false
      const next=await cmsApi.getBulletin(pendingUpdate.issueId,signal)
      if(signal.aborted||currentScope.current!==onlineScope)return false
      replaceIssue(next)
      clearPublicationUpdate(pendingUpdate);setPendingUpdate(null)
      return false
    },onTimeout:()=>setError(locale==='en'?'Unable to confirm the update. Retry to check it safely.':'暫時無法確認更新，請重試確認。')})
  },[pendingUpdate,cmsApi,profile?.id,issueId,canWrite,canPublish,onlineScope,replaceIssue,updateRetry,onlineCopy.publicationChanged,messages.saveDraftError,locale])

  function updatePublication(input:BulletinPublicationUpdateInput,baseline=issue){
    if(!baseline||!profile?.id||!canWrite||!canPublish||isDirty&&!input.metadata)return
    if(pendingUpdate){setError(null);setUpdateRetry(v=>v+1);return}
    const guardedInput=input.metadata||input.action==='publish'?{...input,commandToken:baseline.publicationOutcome?.commandToken}:input
    const command={accountId:profile.id,issueId:baseline.id,version:baseline.version,key:crypto.randomUUID(),input:guardedInput}
    if(!savePublicationUpdate(command)){setError(locale==='en'?'Unable to save this request. Please retry.':'無法保存這次操作，請重試。');return}
    setError(null);setPendingUpdate(command)
  }

  useEffect(() => {
    if (!issueId || !assetPollingKey) { setAssetStatuses({}); return }
    const assetIds = assetPollingKey.split(',')
    return startBoundedPolling({
      poll: async (signal) => {
        const values = await Promise.all(assetIds.map((assetId) => cmsApi.getBulletinAssetStatus(issueId, assetId, signal)))
        setAssetStatuses(Object.fromEntries(values.map((value) => [value.id, value])))
        setAssetStatusError(null)
        return values.some(isAssetActive)
      },
      onError: () => setAssetStatusError(messages.assetStatusError),
      onTimeout: () => setAssetStatusError(messages.assetStatusError),
    })
  }, [assetPollingKey, assetPollingRevision, cmsApi, issueId, messages.assetStatusError])

  function openUpload(edition: BulletinEdition) {
    const key = editionKey(edition)
    const version = issue?.versions.find((item) => matchesEdition(item, edition))
    const sourceEdition = {series: edition.series, locale: 'zh-Hant'} as const
    const sourceKey = editionKey(sourceEdition)
    const sourceVersion = issue?.versions.find((item) => matchesEdition(item, sourceEdition))
    const source = { title: titles[sourceKey] ?? sourceVersion?.title ?? '', subtitle: subtitles[sourceKey] ?? sourceVersion?.subtitle ?? '' }
    const metadata = edition.locale === 'zh-Hans' ? fillBlankZhHans(source, { title: titles[key] ?? version?.title ?? '', subtitle: subtitles[key] ?? version?.subtitle ?? '' }, ['title', 'subtitle']) : { title: titles[key] ?? version?.title ?? '', subtitle: subtitles[key] ?? version?.subtitle ?? '' }
    setUploadDialog({ edition })
    setUploadAutomatic(canPublish&&edition.series==='general'&&edition.locale==='zh-Hant'&&(issue?.issueNumber??0)>=1739)
    setUploadTitle(metadata.title || `${issue?.issueDate??''} ${locale==='en'?'Weekly bulletin':'週報'}`)
    setUploadSubtitle(metadata.subtitle)
    setUploadFile(null)
    setUploadedAsset(null)
    setUploadConflict(null)
    setUploadStage('idle')
  }

  async function attachUpload(event: React.FormEvent) {
    event.preventDefault()
    if ((pendingUploadRef.current.packet||pendingUploadRef.current.unavailable)&&uploadDialog?.edition.series==='general'&&uploadDialog.edition.locale==='zh-Hant') return
    if (!canUpload || !issue || !uploadDialog || !uploadFile || !uploadTitle.trim() || uploadBusy.current) return
    if (uploadFile.type !== 'application/pdf' || uploadFile.size <= 0 || uploadFile.size > MAX_PDF_SIZE) { setError(messages.pdfValidationError); return }
    uploadBusy.current = true
    setUploadStage('preparing')
    setError(null)
    try {
      const checksumSha256 = uploadedAsset?.checksum ?? await bulletinChecksum(uploadFile)
      const sourceEdition = {series: uploadDialog.edition.series, locale: 'zh-Hant'} as const
      const sourceKey = editionKey(sourceEdition)
      const sourceVersion = issue.versions.find((item) => matchesEdition(item, sourceEdition))
      const source = { title: titles[sourceKey] ?? sourceVersion?.title ?? '', subtitle: subtitles[sourceKey] ?? sourceVersion?.subtitle ?? '' }
      const metadata = uploadDialog.edition.locale === 'zh-Hans' ? fillBlankZhHans(source, { title: uploadTitle, subtitle: uploadSubtitle }, ['title', 'subtitle']) : { title: uploadTitle, subtitle: uploadSubtitle }
      const input = { ...uploadDialog.edition, title: metadata.title.trim(), subtitle: metadata.subtitle.trim(), fileName: uploadFile.name, mimeType: 'application/pdf' as const, sizeBytes: uploadFile.size, checksumSha256, autoPublish:automaticUploadEligible&&uploadAutomatic, notifySubscribers:false }
      let assetId = uploadedAsset?.id
      if (!assetId) {
        const created = await cmsApi.createBulletinUpload(issue.id, { ...uploadDialog.edition, fileName: uploadFile.name, mimeType: 'application/pdf', sizeBytes: uploadFile.size }, crypto.randomUUID(), AbortSignal.timeout(API_UPLOAD_TIMEOUT_MS))
        setUploadStage('uploading')
        await cmsApi.uploadFile(created.uploadTarget, uploadFile, AbortSignal.timeout(FILE_UPLOAD_TIMEOUT_MS))
        assetId = created.asset.id
        setUploadedAsset({ id: assetId, checksum: checksumSha256, baseline: issue })
      }
      setUploadStage('attaching')
      if(currentScope.current!==onlineScope||issue.id!==issueId)return
      let updated: BulletinIssue
      const baseline = uploadConflict ?? uploadedAsset?.baseline ?? issue
      let submittedPacket: PendingBulletinUpload | null = null
      const record=(version:number)=>{
        if(!input.autoPublish)return true
        if(!uploadPermission.current)return false
        const packet:PendingBulletinUpload={accountId:profile?.id??'',issueId:issue.id,assetId,version,input}
        if(!writePendingUpload(packet)){setError(onlineCopy.pendingUploadStorage);return false}
        submittedPacket=packet
        pendingUploadRef.current={scope:onlineScope,packet};uploadAuthority.current={scope:onlineScope,version,settled:false};setUploadResolution(null);setOnlinePollingRevision(value=>value+1);return true
      }
      if(!record(baseline.version))return
      try {
        updated = await cmsApi.completeBulletinUpload(issue.id, assetId, baseline.version, input, AbortSignal.timeout(API_UPLOAD_TIMEOUT_MS))
      } catch (nextError) {
        if(currentScope.current!==onlineScope)return
        if (!isVersionConflict(nextError)) throw nextError
        const rejected=pendingUploadRef.current.packet
        if(rejected){clearPendingUpload(rejected);pendingUploadRef.current={scope:onlineScope,packet:null};uploadAuthority.current=null}
        const latest = await cmsApi.getBulletin(issue.id, AbortSignal.timeout(API_UPLOAD_TIMEOUT_MS))
        if(currentScope.current!==onlineScope)return
        const before = baseline.versions.find(item => matchesEdition(item, uploadDialog.edition))
        const after = latest.versions.find(item => matchesEdition(item, uploadDialog.edition))
        if (baseline.issueNumber !== latest.issueNumber || baseline.issueDate !== latest.issueDate || baseline.status !== latest.status || JSON.stringify(before) !== JSON.stringify(after)) {
          setUploadConflict(latest)
          return
        }
        if(currentScope.current!==onlineScope)return
        if(!record(latest.version))return
        updated = await cmsApi.completeBulletinUpload(issue.id, assetId, latest.version, input, AbortSignal.timeout(API_UPLOAD_TIMEOUT_MS))
      }
      if(currentScope.current!==onlineScope)return
      if(submittedPacket&&pendingUploadRef.current.packet===submittedPacket){
        clearPendingUpload(submittedPacket)
        pendingUploadRef.current={scope:onlineScope,packet:null}
      }
      setUploadResolution(null)
      if(input.autoPublish)uploadAuthority.current={scope:onlineScope,version:updated.version,settled:true}
      replaceMutationIssue(updated, { preserveDraft: true, resetEdition: uploadDialog.edition })
      setUploadDialog(null)
      toast.add({ message: messages.pdfAttached, tone: 'success' })
    } catch (nextError) {
      if(currentScope.current!==onlineScope)return
      if(pendingUploadRef.current.packet){setUploadDialog(null);setError(null)}
      else setError(isTimeoutError(nextError) ? messages.uploadPdfTimeout : messages.uploadPdfError)
    } finally {
      if(uploadAuthority.current?.scope===onlineScope){uploadAuthority.current={...uploadAuthority.current,settled:true};setOnlinePollingRevision(value=>value+1)}
      uploadBusy.current = false
      setUploadStage('idle')
    }
  }

  async function resetUnavailableUpload(){
    if(!profile?.id||!issueId||currentScope.current!==onlineScope||!pendingUploadRef.current.unavailable)return
    if(!discardUnavailableUpload(profile.id,issueId)){setError(onlineCopy.pendingUploadResetError);return}
    onlineObservation.current.error=true;setOnlineErrorScope(onlineScope)
    try{
      const fresh=await cmsApi.getBulletin(issueId,AbortSignal.timeout(API_UPLOAD_TIMEOUT_MS))
      if(currentScope.current!==onlineScope||fresh.id!==issueId)return
      const value=await cmsApi.onlineBulletins.getOnlineBulletinState({issueId,series:'general',contentLocale:'zh-Hant'},AbortSignal.timeout(API_UPLOAD_TIMEOUT_MS))
      if(currentScope.current!==onlineScope)return
      if(value.canonicalVersion!==fresh.version||!acceptsPublicationSnapshot(onlineObservation.current.value,value,{issueId,contentLocale:'zh-Hant'}))throw new Error('status changed')
      if(!finishUnavailableUploadReset(profile.id,issueId))throw new Error('local reset not confirmed')
      pendingUploadRef.current={scope:onlineScope,packet:null};uploadAuthority.current=null
      onlineObservation.current={scope:onlineScope,value,error:false};setOnlineSnapshot({scope:onlineScope,value});setOnlineErrorScope(null)
      replaceIssue(fresh,{preserveDraft:true});setOnlinePollingRevision(revision=>revision+1)
    }catch{if(currentScope.current===onlineScope)setError(onlineCopy.pendingUploadResetError)}
  }

  async function retryPendingUpload(){
    const packet=pendingUploadRef.current.packet
    if(!packet||uploadBusy.current||!uploadPermission.current||currentScope.current!==onlineScope||packet.accountId!==profile?.id||packet.issueId!==issueId)return
    uploadBusy.current=true;setUploadStage('attaching');setError(null)
    try{
      try{await cmsApi.completeBulletinUpload(packet.issueId,packet.assetId,packet.version,packet.input,AbortSignal.timeout(API_UPLOAD_TIMEOUT_MS))}
      catch(error){if(!isVersionConflict(error))throw error}
      if(currentScope.current!==onlineScope)return
      const refreshed=await cmsApi.getBulletin(packet.issueId,AbortSignal.timeout(API_UPLOAD_TIMEOUT_MS))
      if(currentScope.current!==onlineScope)return
      replaceIssue(refreshed,{preserveDraft:true});setOnlinePollingRevision(value=>value+1)
    }catch{if(currentScope.current===onlineScope)setError(onlineCopy.pendingUploadUnknown)}
    finally{uploadBusy.current=false;if(currentScope.current===onlineScope)setUploadStage('idle')}
  }

  useEffect(()=>{
    if(!pendingUpload||!canUpload||!canPublish||uploadStage!=='idle')return
    return startBoundedPolling({timeoutMs:60_000,poll:async signal=>{
      try{await cmsApi.completeBulletinUpload(pendingUpload.issueId,pendingUpload.assetId,pendingUpload.version,pendingUpload.input,signal)}
      catch(e){if(!isVersionConflict(e))throw e}
      if(signal.aborted||currentScope.current!==onlineScope)return false
      const next=await cmsApi.getBulletin(pendingUpload.issueId,signal)
      if(signal.aborted)return false
      replaceIssue(next,{preserveDraft:true})
      const attached=next.versions.some(v=>v.series===pendingUpload.input.series&&v.locale===pendingUpload.input.locale&&v.pdfAssetId===pendingUpload.assetId)
      if(attached||next.version>pendingUpload.version){clearPendingUpload(pendingUpload);pendingUploadRef.current={scope:onlineScope,packet:null};uploadAuthority.current=null;setOnlinePollingRevision(v=>v+1);return false}
      return true
    },onTimeout:()=>setError(locale==='en'?'Unable to confirm the upload. Please retry.':'暫時無法確認上傳，請重試。')})
  },[pendingUpload,canUpload,canPublish,uploadStage,cmsApi,onlineScope,replaceIssue,locale])

  function canUsePlan(mode:'early'|'pdf_only'){
    if(!canPublish||!issue||isPublicationPending(issue.status)||isDirty||isSaving||onlineObservation.current.error||pendingUploadRef.current.packet||pendingUploadRef.current.unavailable||uploadAuthority.current?.scope===onlineScope)return false
    const version=issue.versions.find(item=>item.series==='general'&&item.locale==='zh-Hant'),asset=assetStatuses[version?.pdfAssetId??'']
    if(version?.status!==onlineObservation.current.value?.pdfStatus)return false
    const ready=asset?.scanStatus==='clean'&&(asset.processingStatus==='ready'||asset.processingStatus==='not_required')
    const source={issueId:issue.id,canonicalVersion:issue.version,assetId:version?.pdfAssetId??''}
    return mode==='early'?canOfferEarlyPDF(onlineObservation.current.value,source,ready):canChangePDFPlan(onlineObservation.current.value,source,ready)
  }

  async function changePublication() {
    if (!canPublish || !issue || !publicationDialog || isDirty || isSaving) return
    if(publicationDialog.scope!==onlineScope||issue.id!==issueId||publicationDialog.canonicalVersion!==issue.version){setError(onlineCopy.publicationChanged);return}
    const { edition, action } = publicationDialog
    const observed=onlineObservation.current
    if(action==='unpublish'&&unpublishOnline&&(observed.error||observed.value?.version!==publicationDialog.onlineVersion||observed.value.documentId!==publicationDialog.documentId)){setError(onlineCopy.publicationChanged);return}
    if(action==='publish'&&publicationDialog.mode==='ordinary'){
      const version=issue.versions.find(item=>matchesEdition(item,edition))
      const asset=assetStatuses[version?.pdfAssetId??'']
      if(!version||!['draft','unpublished'].includes(version.status)||asset?.scanStatus!=='clean'||!['ready','not_required'].includes(asset.processingStatus)||isPublicationPending(issue.status)||(sourceGateApplies(edition)&&publicationGate())){setPublicationDialog(null);return}
    }
    if(action==='publish'&&publicationDialog.mode!=='ordinary'&&(!canUsePlan(publicationDialog.mode)||observed.value?.version!==publicationDialog.onlineVersion||observed.value.documentId!==publicationDialog.documentId)){setError(controlsCopy.changed);return}
    setSaving(true)
    setError(null)
    try {
      if (action === 'publish') await cmsApi.publishBulletin(issue.id, publicationDialog.canonicalVersion, edition, publicationDialog.mode==='early'?{notifySubscribers:false,onlinePublication:'continue_automatic'}:publicationDialog.mode==='pdf_only'?{notifySubscribers:!publicationDialog.preservePDF&&notifySubscribers,onlinePublication:'pdf_only',onlineVersion:publicationDialog.onlineVersion}:{notifySubscribers})
      else if(unpublishOnline&&online) await cmsApi.unpublishBulletin(issue.id,issue.version,edition,{unpublishOnline:true,onlineVersion:publicationDialog.onlineVersion})
      else await cmsApi.unpublishBulletin(issue.id, issue.version, edition)
      if(currentScope.current!==onlineScope)return
      const refreshed=await cmsApi.getBulletin(issue.id)
      if(currentScope.current!==onlineScope)return
      replaceIssue(refreshed)
      setPublicationDialog(null)
      toast.add({ message: action === 'publish' ? publicationDialog.preservePDF?controlsCopy.planStopped:messages.publicationStarted : messages.unpublishingStarted, tone: 'success' })
    } catch {
      if(currentScope.current!==onlineScope)return
      if(action==='publish'&&sourceGateApplies(edition)){onlineObservation.current.error=true;setOnlineErrorScope(onlineScope);setOnlinePollingRevision(value=>value+1)}
      setError(action === 'publish' ? messages.publishBulletinError : messages.unpublishBulletinError)
    } finally {
      setSaving(false)
    }
  }

  function openPublication(edition: BulletinEdition, action: 'publish' | 'unpublish',mode:'ordinary'|'early'|'pdf_only'='ordinary') {
    if (isDirty||(action==='publish'&&mode==='ordinary'&&sourceGateApplies(edition)&&publicationGate())||(mode!=='ordinary'&&!canUsePlan(mode))) return
    setNotifySubscribers(false)
    setUnpublishOnline(Boolean(productFlow&&action==='unpublish'&&edition.series==='general'&&edition.locale==='zh-Hant'&&onlineObservation.current.value?.publishedRevision!=null))
    if(!issue||issue.id!==issueId)return
    setPublicationDialog({ edition, action,mode,preservePDF:mode==='pdf_only'&&issue.versions.find(version=>matchesEdition(version,edition))?.status==='published',scope:onlineScope,canonicalVersion:issue.version,onlineVersion:onlineObservation.current.value?.version??0,documentId:onlineObservation.current.value?.documentId??'' })
  }

  async function saveDraft() {
    if (!canWrite || !issue || pendingUpdate) return
    if(issue.versions.some(version=>isBulletinEdition(version)&&!(titles[editionKey(version)]?.trim()||(version.locale==='zh-Hans'?titles[editionKey({series:version.series,locale:'zh-Hant'})]?.trim():'')))){setError(locale==='en'?'Enter a title for each PDF version.':'請填寫每個 PDF 版本的標題。');return}
    const source=editionMetadata(issue,{series:'general',locale:'zh-Hant'})
    const sourceTitle=titles['general:zh-Hant']?.trim()??source.title
    const sourceSubtitle=subtitles['general:zh-Hant']?.trim()??source.subtitle
    const productUpdate=productFlow&&canPublish&&Boolean(sourceTitle)&&(metadataDirty||sourceTitle!==source.title||sourceSubtitle!==source.subtitle)
    setSaving(true)
    setError(null)
    try {
      let next = issue
      const number = Number(issueNumber)
      if (!productUpdate&&Number.isInteger(number) && number > 0 && issueDate && (number !== issue.issueNumber || issueDate !== issue.issueDate)) {
        next = await cmsApi.updateBulletin(issue.id, next.version, number, issueDate)
        replaceMutationIssue(next,{preserveDraft:true})
      }
      for (const version of issue.versions) {
        if (!isBulletinEdition(version)||productUpdate&&version.series==='general'&&version.locale==='zh-Hant') continue
        const key = editionKey(version)
        const sourceKey = editionKey({series: version.series, locale: 'zh-Hant'})
        const source = { title: titles[sourceKey] ?? '', subtitle: subtitles[sourceKey] ?? '' }
        const metadata = version.locale === 'zh-Hans' ? fillBlankZhHans(source, { title: titles[key] ?? '', subtitle: subtitles[key] ?? '' }, ['title', 'subtitle']) : { title: titles[key] ?? '', subtitle: subtitles[key] ?? '' }
        const title = metadata.title.trim(), subtitle = metadata.subtitle.trim()
        if (title && (title !== version.title || subtitle !== version.subtitle)) {
          next = await cmsApi.updateBulletinVersion(issue.id, version, next.version, title, subtitle)
          replaceMutationIssue(next,{preserveDraft:true})
        }
      }
      if(productUpdate&&issueDate){
        if(next.version!==issue.version){
          const refreshed=await cmsApi.getBulletin(issue.id,AbortSignal.timeout(API_UPLOAD_TIMEOUT_MS))
          if(refreshed.version!==next.version)throw new Error('publication changed')
          next=refreshed
        }
        replaceIssue(next,{preserveDraft:true})
        updatePublication({metadata:{issueNumber:number,issueDate,title:sourceTitle,subtitle:sourceSubtitle}},next)
      }else{
        replaceMutationIssue(next)
        toast.add({ message: messages.saveDraftSuccess, tone: 'success' })
      }
    } catch {
      try{replaceIssue(await cmsApi.getBulletin(issue.id,AbortSignal.timeout(API_UPLOAD_TIMEOUT_MS)),{preserveDraft:true})}catch{/* Keep the last successful version and all unsaved fields. */}
      setError(messages.saveDraftError)
    }
    finally { setSaving(false) }
  }

  async function deleteVersion(edition: BulletinEdition) {
    if (!canWrite || !issue) return
    try {
      replaceMutationIssue(await cmsApi.deleteBulletinVersion(issue.id, edition, issue.version), { preserveDraft: true, resetEdition: edition })
      toast.add({ message: messages.pdfRemoved, tone: 'success' })
    } catch (error) { setError(bulletinDeleteError(error,locale)) }
  }

  async function deleteIssue() {
    if (!canWrite || !issue || hasLegacyEditions) return
    try {
      await cmsApi.deleteBulletin(issue.id, issue.version)
      toast.add({ message: messages.issueDeleted, tone: 'success' })
      allowNavigation.current = true
      navigate('/content/bulletins', { replace: true })
    } catch (error) { setError(bulletinDeleteError(error,locale)) }
  }

  async function loadRevisions() {
    if (!issue) return
    setLoadingRevisions(true)
    try { setRevisions(await cmsApi.listBulletinRevisions(issue.id)) }
    catch { setError(messages.loadRevisionError) }
    finally { setLoadingRevisions(false) }
  }

  async function restoreRevision(revision: BulletinRevision) {
    if (!issue || !canWrite || isDirty || hasLegacyEditions || revision.snapshot.versions.some((version) => !isBulletinEdition(version))) return
    try {
      replaceMutationIssue(await cmsApi.restoreBulletinRevision(issue.id, revision.version, issue.version))
      toast.add({ message: formatMessage(messages.revisionRestored, { version: String(revision.version) }), tone: 'success' })
    } catch { setError(messages.restoreRevisionError) }
  }

  function reloadTranslationSource() {
    setConfirmReload(false)
    setReloadKey((key) => key + 1)
  }

  async function retryAssetScan(assetId: string) {
    if (!canUpload || !issue) return
    try {
      const status = await cmsApi.retryBulletinAssetScan(issue.id, assetId)
      setAssetStatuses((current) => ({ ...current, [assetId]: status }))
      setAssetStatusError(null)
      setAssetPollingRevision((value) => value + 1)
    } catch {
      setAssetStatusError(messages.assetStatusError)
    }
  }

  const hasPublishedVersion = issue?.versions.some((version) => version.status === 'published') ?? false
  const hasLockedIssueMetadata = issue?.versions.some((version) => ['published', 'publishing', 'unpublishing', 'unpublish_failed'].includes(version.status)) ?? false
  const canEditMetadata = canWrite && !pendingUpdate && (productFlow&&canPublish || !hasLockedIssueMetadata && !isPublicationPending(issue?.status ?? 'draft'))
  const canSave = Boolean(issue && Number.isInteger(Number(issueNumber)) && Number(issueNumber) > 0 && issueDate && (metadataDirty || versionsDirty))
  const publicOutcome=awaitingOutcome?undefined:pendingUpdate&&issue?.publicationOutcome?{...issue.publicationOutcome,status:'preparing' as const}:issue?.publicationOutcome
  const productAction=publicOutcome?.nextAction==='publish'?undefined:publicOutcome?.nextAction
  const actionableOutcome=publicOutcome?{...publicOutcome,nextAction:productAction}:undefined
  function onProductAction(action:NonNullable<BulletinPublicationOutcome['nextAction']>){
    if(!canWrite||!canPublish||!issue)return
    switch(action){
      case 'resume': updatePublication({});break
      case 'replace_source': openUpload({series:'general',locale:'zh-Hant'});break
      case 'update_metadata': document.querySelector<HTMLInputElement>('.bulletin-basic-fields input')?.focus();break
      case 'review': navigate(`/content/bulletins/${issue.id}/online/general/zh-Hant`);break
    }
  }


  return (
    <section className="page-stack bulletin-detail-page">
      <header className="editor-page-header"><Button aria-label={messages.back} className="mobile-icon-action" variant="ghost" onPress={() => navigate('/content/bulletins')}><ArrowLeft size={17} aria-hidden="true" /><span className="mobile-action-label">{messages.back}</span></Button><div className="editor-title-group"><h1>{issue?.issueNumber ? formatMessage(messages.issueNumberTitle, { number: String(issue.issueNumber) }) : issue?.issueDate ?? messages.weeklyBulletins}</h1>{productFlow&&<BulletinPublicationBadge outcome={publicOutcome}/>} {issue && !productFlow ? <IssueStatus status={issue.status} label={bulletinStatusLabel(issue.status, messages)} /> : null}</div><div className="editor-header-actions">{issue ? <Dialog trigger={<span title={messages.revisions}><IconButton aria-label={messages.revisions}  variant="outline" onPress={() => void loadRevisions()} icon={<RotateCcw size={16} aria-hidden="true" />} /></span>} title={messages.revisionHistory}>{isLoadingRevisions ? <p>{messages.loadingRevisions}</p> : revisions.length ? revisions.map((revision) => { const hasLegacyRevision = revision.snapshot.versions.some((version) => !isBulletinEdition(version)); return <div className="revision-row" key={revision.version}><span>{messages.version} {revision.version}</span>{hasLegacyRevision ? <StatusBadge tone="warning">{messages.legacyBulletinEditionsFound}</StatusBadge> : null}<Button variant="secondary" isDisabled={isDirty || hasLegacyEditions || hasLegacyRevision} onPress={() => void restoreRevision(revision)}>{messages.restore}</Button></div> }) : <p>{messages.noRevisions}</p>}</Dialog> : null}{issue && canWrite ? <Button aria-label={productCorrection?(locale==='en'?'Save and update':'儲存並更新'):messages.saveDraft} className="mobile-icon-action" isDisabled={isSaving || awaitingOutcome || Boolean(pendingUpdate) || !canSave} onPress={() => void saveDraft()}><Save size={16} aria-hidden="true" /><span className="mobile-action-label">{saveLabel}</span></Button> : null}<BulletinPublicationAction outcome={actionableOutcome} busy={unconfirmedRequest} disabled={isSaving||isDirty} onAction={canWrite&&canPublish?onProductAction:undefined}/></div></header>
      {pendingUploadUnavailable&&<div className="error-notice bulletin-upload-recovery-notice" role="status"><p>{onlineCopy.pendingUploadUnavailable}</p><AlertDialog trigger={<Button variant="outline">{onlineCopy.pendingUploadReset}</Button>} title={onlineCopy.pendingUploadReset} description={onlineCopy.pendingUploadResetHint} confirmLabel={onlineCopy.pendingUploadReset} cancelLabel={messages.cancel} onConfirm={resetUnavailableUpload}/><Button variant="outline" onPress={()=>{const restored=restorePendingUpload();if(restored.packet)pendingUploadRef.current=restored;setOnlinePollingRevision(value=>value+1)}}>{onlineCopy.refreshStatus}</Button><Button variant="outline" onPress={()=>navigate(`/content/bulletins/${issueId}/online/general/zh-Hant`)}>{onlineCopy.onlineReviewPublication}</Button></div>}
      {pendingUpload&&<div className="bulletin-upload-recovery-notice" role="status"><p>{locale==='en'?'Confirming your upload…':'正在確認上傳…'}</p><Button variant="outline" isDisabled={!canUpload||!canPublish||uploadStage!=='idle'} onPress={()=>void retryPendingUpload()}>{onlineCopy.pendingUploadRetry}</Button><Button variant="outline" onPress={()=>setOnlinePollingRevision(value=>value+1)}>{onlineCopy.refreshStatus}</Button></div>}
      {uploadResolution&&<p role="status">{uploadResolution==='attached'?onlineCopy.pendingUploadAttached:onlineCopy.pendingUploadFenced}</p>}
      {error&&!publicationDialog ? <div className="error-notice" role="alert"><span>{error}</span><Button size="sm" variant="outline" onPress={() => error===messages.saveDraftError?void saveDraft():isDirty?setConfirmReload(true):reloadTranslationSource()}>{messages.retry}</Button></div> : null}

      {isLoading ? <p>{messages.loadingIssues}</p> : issue ? (
        <div className="bulletin-editor-body">
          {hasLegacyEditions ? <div className="error-notice" role="alert">{messages.legacyBulletinEditionsWarning}</div> : null}
          {productFlow&&<BulletinEditionAvailability outcome={publicOutcome} versions={issue.versions}/>}
          {productFlow&&<BulletinPublicationStatus outcome={publicOutcome} busy={unconfirmedRequest} refreshError={Boolean(error)}/>}
          {productFlow&&isDirty&&['publish','resume'].includes(issue.publicationOutcome?.nextAction??'')&&<p role="status">{locale==='en'?'Save your changes before continuing.':'請先儲存修改，再繼續。'}</p>}
          {pendingUpdate&&error&&<Button variant="outline" onPress={()=>updatePublication(pendingUpdate.input)}>{messages.retry}</Button>}
          <section className="bulletin-editor-section" aria-labelledby="bulletin-basics-title">
            <h2 id="bulletin-basics-title">{messages.basicSettings}</h2>
            {canEditMetadata ? <div className="bulletin-basic-fields">
              <TextField isRequired value={issueNumber} onChange={setIssueNumber}><Label>{messages.issueNumber}</Label><Input inputMode="numeric" pattern="[0-9]*" /></TextField>
              <DatePicker label={messages.issueDate} value={issueDate} onChange={setIssueDate} isRequired labels={{ calendar: messages.issueDate, previous: messages.previous, next: messages.next }} />
            </div> : <dl className="bulletin-basic-summary">
              <div><dt>{messages.issueNumber}</dt><dd>{issue.issueNumber ?? messages.none}</dd></div>
              <div><dt>{messages.issueDate}</dt><dd>{issue.issueDate}</dd></div>
            </dl>}
            {canWrite && hasLockedIssueMetadata && !productFlow && <p className="cms-file-status-hint">{onlineCopy.publishedIssueMetadataLocked}</p>}
          </section>
          <section className="bulletin-editor-section" aria-labelledby="bulletin-versions-title">
            <h2 id="bulletin-versions-title">{messages.pdfVersions}</h2>
            {assetStatusError ? <p className="form-error" role="alert">{assetStatusError}</p> : null}
            {bulletinSeries.filter(series=>!productFlow||showAllEditions||series==='general').map((series) => <div className="cms-locale-list" key={series}>
              <h3>{bulletinSeriesLabel(series, messages)}</h3>
              {bulletinEditions.filter((edition) => edition.series === series).map((edition) => {
                const key = editionKey(edition)
                const localeLabel = bulletinLocaleLabel(edition, messages)
                const language = `${bulletinSeriesLabel(edition.series, messages)} ${localeLabel}`
                const version = issue.versions.find((item) => matchesEdition(item, edition))
                const assetStatus = version?.pdfAssetId ? assetStatuses[version.pdfAssetId] : undefined
                const metadataLocked = Boolean(version && !['draft','unpublished'].includes(version.status) && !(productFlow&&canPublish&&edition.series==='general'&&edition.locale==='zh-Hant'))
                const canPublishVersion = assetStatus?.scanStatus === 'clean' && (assetStatus.processingStatus === 'ready' || assetStatus.processingStatus === 'not_required')
                return (
                  <section className="cms-locale-row" key={key}>
                    <div className="cms-locale-heading">
                      <strong>{localeLabel}</strong>
                      <span>{onlineCopy.pdfEdition}</span>
                      {version && !productFlow ? <IssueStatus status={version.status} label={bulletinStatusLabel(version.status, messages)} /> : !version ? <StatusBadge>{messages.notUploaded}</StatusBadge> : null}
                    </div>
                    <div className="cms-locale-main">
                      <div className="cms-locale-fields"><label className="content-field"><span>{messages.title}</span><input value={titles[key] ?? ''} readOnly={metadataLocked} disabled={!version || !canWrite || Boolean(pendingUpdate) || isPublicationPending(issue.status)} placeholder={messages.optional} onChange={(event) => setTitles((current) => ({ ...current, [key]: event.target.value }))} /></label><label className="content-field"><span>{messages.subtitle}</span><input value={subtitles[key] ?? ''} readOnly={metadataLocked} disabled={!version || !canWrite || Boolean(pendingUpdate) || isPublicationPending(issue.status)} placeholder={messages.optional} onChange={(event) => setSubtitles((current) => ({ ...current, [key]: event.target.value }))} /></label></div>
                      {canWrite&&metadataLocked&&<p className="cms-file-status-hint">{onlineCopy.publishedMetadataLocked}</p>}
                      <div className="cms-file-meta">
                        <FileText size={16} aria-hidden="true" />
                        <span className="cms-file-name" title={version?.pdfFileName}>{version?.pdfFileName ?? messages.noPdfAttached}</span>
                        {assetStatus && (!productFlow||assetStatus.scanStatus!=='clean'||assetStatus.processingStatus==='pending') ? <StatusBadge tone={assetStatusTone(assetStatus)}>{assetStatusLabel(assetStatus, messages)}</StatusBadge> : version&&!assetStatus ? <span>{messages.checkingAssetStatus}</span> : null}
                      </div>
                      {!productFlow&&edition.series==='general'&&edition.locale==='zh-Hant'&&<>
                        {online&&<p role="status">{onlineCopy[bulletinOnlineStatus(online)]}</p>}
                        {onlineStatusError&&<p role="status">{online?onlineCopy.onlineStatusRefreshError:onlineCopy.onlineStatusUnavailable}</p>}
                        {onlineStatusError&&<Button variant="outline" onPress={()=>setOnlinePollingRevision(v=>v+1)}>{onlineCopy.refreshStatus}</Button>}
                      </>}
                      {assetStatus && isAssetActive(assetStatus) ? <span className="cms-file-status-hint">{messages.scanUsuallyCompletesSoon}</span> : null}
                    </div>
                    <div className="cms-locale-actions">
                      {version&&(issue.issueNumber??0)>=1739&&edition.series==='general'&&edition.locale==='zh-Hant'&&<Button size="sm" variant="outline" onPress={()=>navigate(`/content/bulletins/${issue.id}/online/general/zh-Hant`)}><FileText size={15} aria-hidden="true" />{productFlow?(locale==='en'?'Edit online edition':'編輯線上版'):onlineCopy.title}</Button>}
                      {canUpload ? <Button size="sm" variant="outline" isDisabled={isPublicationPending(issue.status)||Boolean((pendingUpload||pendingUploadUnavailable)&&edition.series==='general'&&edition.locale==='zh-Hant')} aria-label={formatMessage(messages.uploadPdfFor, { language })} onPress={() => openUpload(edition)}><Upload size={15} aria-hidden="true" />{version ? messages.replace : messages.upload}</Button> : null}
                      {canWrite && version && (version.deletion?.allowed ?? (version.status !== 'published' && !isPublicationPending(version.status))) ? <AlertDialog trigger={<Button size="sm" variant="danger" isDisabled={isSaving||awaitingOutcome||Boolean(pendingUpdate)}><X size={15} aria-hidden="true" />{messages.remove}</Button>} title={messages.removePdfTitle} description={messages.removePdfDescription} confirmLabel={messages.remove} cancelLabel={messages.cancel} confirmVariant="danger" onConfirm={() => deleteVersion(edition)} /> : null}
                      {canUpload && version?.pdfAssetId && assetStatus?.retryable ? <Button size="sm" variant="outline" onPress={() => void retryAssetScan(version.pdfAssetId!)}>{messages.retry}</Button> : null}
                      {!productFlow&&edition.series==='general'&&edition.locale==='zh-Hant'&&canUsePlan('early')&&<Button className="bulletin-plan-action" size="sm" variant="outline" onPress={()=>openPublication(edition,'publish','early')}>{controlsCopy.earlyAction}</Button>}
                      {!productFlow&&edition.series==='general'&&edition.locale==='zh-Hant'&&canUsePlan('pdf_only')&&<Button className="bulletin-plan-action" size="sm" variant="outline" onPress={()=>openPublication(edition,'publish','pdf_only')}>{controlsCopy.changePlanAction}</Button>}
                      {canPublish && (version?.status === 'published' || version?.status === 'unpublish_failed') ? <Button className="mobile-icon-action" size="sm" variant="danger" aria-label={formatMessage(version.status === 'unpublish_failed' ? messages.retryUnpublishBulletinFor : messages.unpublishBulletinFor, { language })} isDisabled={isDirty} onPress={() => openPublication(edition, 'unpublish')}><CloudOff size={16} aria-hidden="true" /><span className="mobile-action-label">{messages.unpublish}</span></Button> : canPublish && version && (!productFlow || !sourceGateApplies(edition) || !gate && ['draft','unpublished'].includes(version.status)) ? <Button className="mobile-icon-action" size="sm" aria-label={formatMessage(messages.publishBulletinFor, { language })} aria-describedby={sourceGateApplies(edition)&&gate?'bulletin-publication-gate':undefined} isDisabled={isDirty || isPublicationPending(issue.status) || !canPublishVersion || Boolean(sourceGateApplies(edition)&&gate)} onPress={() => openPublication(edition, 'publish')}><Send size={16} aria-hidden="true" /><span className="mobile-action-label">{messages.publish}</span></Button> : null}
                    </div>
                  </section>
                )
              })}
            </div>)}
          </section>
          {productFlow&&<Button variant="ghost" onPress={()=>setShowAllEditions(v=>!v)}>{locale==='en'?(showAllEditions?'Hide additional PDF editions':'Other PDF editions'):(showAllEditions?'收合其他 PDF 版本':'其他 PDF 版本')}</Button>}
          <div className="content-editor-actions">
            {canWrite&&issue.deletion?.allowed===false&&<p>{bulletinDeletionMessage(issue.deletion.reason,locale)}</p>}
            {canWrite && !hasLegacyEditions && (issue.deletion?.allowed ?? (!hasPublishedVersion && !isPublicationPending(issue.status))) ? <AlertDialog trigger={<Button variant="danger" isDisabled={isSaving||awaitingOutcome||Boolean(pendingUpdate)}><Trash2 size={16} aria-hidden="true" />{messages.delete}</Button>} title={messages.deleteIssueTitle} description={messages.deleteIssueDescription} confirmLabel={messages.delete} cancelLabel={messages.cancel} confirmVariant="danger" onConfirm={deleteIssue} /> : null}
          </div>
        </div>
      ) : null}
      <Modal isOpen={Boolean(uploadDialog)} onOpenChange={(open) => !open && !uploadBusy.current && setUploadDialog(null)}>
        <Modal.Backdrop className="modal-backdrop"><Modal.Container className="modal-container" placement="center"><Modal.Dialog className="modal-dialog">
          <Modal.Header><Modal.Heading>{messages.uploadWeeklyTitle}</Modal.Heading></Modal.Header>
          <Form onSubmit={(event) => void attachUpload(event)}>
            <Modal.Body className="modal-form-grid">
              <TextField isRequired isDisabled={uploadStage !== 'idle'} value={uploadTitle} onChange={setUploadTitle}><Label>{messages.title}</Label><Input autoFocus /></TextField>
              <TextField isDisabled={uploadStage !== 'idle'} value={uploadSubtitle} onChange={setUploadSubtitle}><Label>{messages.subtitle}</Label><Input /></TextField>
              <label className="cms-file-field"><span>{messages.pdfFile}</span><input disabled={uploadStage !== 'idle'} aria-label={messages.pdfFile} accept="application/pdf,.pdf" type="file" onChange={(event) => { setUploadFile(event.target.files?.[0] ?? null); setUploadedAsset(null); setUploadConflict(null) }} /><span className="cms-file-picker"><FileText size={17} aria-hidden="true" />{uploadFile?.name ?? messages.choosePdf}</span></label>
              {automaticUploadEligible&&<><label className="content-checkbox"><input type="checkbox" checked={uploadAutomatic} disabled={uploadStage!=='idle'} aria-describedby="bulletin-auto-upload-hint" onChange={event=>setUploadAutomatic(event.target.checked)}/><span>{onlineCopy.autoUpload}</span></label><p id="bulletin-auto-upload-hint" className="cms-file-status-hint">{uploadAutomatic?onlineCopy.autoUploadHint:onlineCopy.manualUploadHint}</p></>}
              {uploadConflict && <div role="alert"><p>{messages.uploadPdfConflict}</p><strong>{conflictingEdition?.pdfFileName ?? messages.noPdfAttached}</strong><p>{conflictingEdition?.title} {conflictingEdition?.subtitle}</p><p>{uploadConflict.issueNumber} · {uploadConflict.issueDate}</p></div>}
              {error && <p role="alert">{error}</p>}
              {uploadStage !== 'idle' ? <div className="upload-progress"><ProgressBar isIndeterminate aria-label={uploadStageLabel(uploadStage, messages)} size="sm"><ProgressBar.Track><ProgressBar.Fill /></ProgressBar.Track></ProgressBar><span>{uploadStageLabel(uploadStage, messages)}</span></div> : null}
            </Modal.Body>
            <Modal.Footer className="modal-actions"><Button slot="close" variant="tertiary" isDisabled={uploadStage !== 'idle'}>{messages.cancel}</Button><Button type="submit" isPending={uploadStage !== 'idle'} isDisabled={!uploadFile || !uploadTitle.trim()}>{uploadConflict ? messages.replaceLatestPdf : automaticUploadEligible&&uploadAutomatic?onlineCopy.uploadAndPublish:messages.uploadAndAttach}</Button></Modal.Footer>
          </Form>
        </Modal.Dialog></Modal.Container></Modal.Backdrop>
      </Modal>

      <Modal isOpen={Boolean(publicationDialog)} onOpenChange={(open) => !open && setPublicationDialog(null)}>
        <Modal.Backdrop className="modal-backdrop"><Modal.Container className="modal-container" placement="center"><Modal.Dialog className="modal-dialog">
          <Modal.Header><Modal.Heading>{publicationDialog?.mode==='early'?controlsCopy.earlyTitle:publicationDialog?.mode==='pdf_only'?publicationDialog.preservePDF?controlsCopy.stopOnlineTitle:controlsCopy.pdfOnlyTitle:publicationDialog ? formatMessage(publicationDialog.action === 'publish' ? messages.publishBulletinTitle : messages.unpublishBulletinTitle, { language: `${bulletinSeriesLabel(publicationDialog.edition.series, messages)} ${bulletinLocaleLabel(publicationDialog.edition, messages)}` }) : ''}</Modal.Heading></Modal.Header>
          <Modal.Body className="modal-form-grid">
            {error&&<p role="alert">{error}</p>}
            <p className="modal-copy">{publicationDialog?.preservePDF?controlsCopy.stopOnlineHint:publicationDialog?.action === 'publish' ? messages.publishBulletinDescription : messages.unpublishBulletinDescription}</p>
            {publicationDialog?.mode==='early'&&<p className="modal-copy">{controlsCopy.earlyHint}</p>}
            {publicationDialog?.mode==='pdf_only'&&!publicationDialog.preservePDF&&<p className="modal-copy">{controlsCopy.pdfOnlyHint}</p>}
            {publicationDialog?.action==='publish'&&publicationDialog.mode==='ordinary'&&publicationDialog.edition.series==='general'&&publicationDialog.edition.locale==='zh-Hant'&&<p className="modal-copy">{onlineCopy.pdfPublishSeparateHint}</p>}
            {publicationDialog?.action==='publish'&&publicationDialog.mode!=='early'&&!publicationDialog.preservePDF&&<label className="content-checkbox"><input type="checkbox" checked={notifySubscribers} onChange={event=>setNotifySubscribers(event.target.checked)}/><span>{locale==='en'?'Notify subscribers':locale==='zh-Hans'?'通知订阅者':'通知訂閱者'}</span></label>}
            {publicationDialog?.action==='unpublish'&&publicationDialog.edition.series==='general'&&publicationDialog.edition.locale==='zh-Hant'&&online?.publishedRevision!=null&&<label className="content-checkbox"><input type="checkbox" checked={unpublishOnline} onChange={event=>setUnpublishOnline(event.target.checked)}/><span>{locale==='en'?'Withdraw Traditional and Simplified online editions':locale==='zh-Hans'?'下架繁中与简中线上版':'下架繁中與簡中線上版'}</span></label>}
          </Modal.Body>
          <Modal.Footer className="modal-actions"><Button slot="close" variant="tertiary">{messages.cancel}</Button><Button variant={publicationDialog?.action === 'unpublish' ? 'danger' : 'primary'} isPending={isSaving} onPress={() => void changePublication()}>{publicationDialog?.action === 'unpublish' ? messages.unpublish : publicationDialog?.mode==='early'?controlsCopy.earlyConfirm:publicationDialog?.mode==='pdf_only'?publicationDialog.preservePDF?controlsCopy.stopOnlineConfirm:controlsCopy.pdfOnlyConfirm:messages.publish}</Button></Modal.Footer>
        </Modal.Dialog></Modal.Container></Modal.Backdrop>
      </Modal>
      <AlertDialog
        isOpen={blocker.state === 'blocked'}
        onOpenChange={(isOpen) => { if (!isOpen && blocker.state === 'blocked') blocker.reset() }}
        title={unconfirmedRequest?(locale==='en'?'Request not confirmed':'尚未確認操作送達'):messages.discardChangesTitle}
        description={unconfirmedRequest?(locale==='en'?'Stay on this page until the request is confirmed. Leaving may prevent it from being sent.':'請留在此頁等待確認。現在離開，操作可能無法送出。'):messages.unsavedChangesDescription}
        confirmLabel={unconfirmedRequest?(locale==='en'?'Leave anyway':'仍要離開'):messages.discardChanges}
        cancelLabel={unconfirmedRequest?(locale==='en'?'Stay here':'留在此頁'):messages.keepEditing}
        confirmVariant="danger"
        onConfirm={() => { if (blocker.state === 'blocked') blocker.proceed() }}
      />
      <AlertDialog isOpen={confirmReload} onOpenChange={setConfirmReload} title={messages.discardChangesTitle} description={messages.unsavedChangesDescription} confirmLabel={messages.discardChanges} cancelLabel={messages.keepEditing} confirmVariant="danger" onConfirm={reloadTranslationSource} />
    </section>
  )
}

function IssueStatus({ status, label }: { status: BulletinStatus; label: string }) {
  const tone = status === 'published' ? 'success' : isPublicationPending(status) ? 'warning' : status === 'unpublished' || status === 'unpublish_failed' ? 'danger' : 'neutral'
  return <StatusBadge tone={tone}>{label}</StatusBadge>
}
function isPublicationPending(status: BulletinStatus) { return status === 'publishing' || status === 'unpublishing' }
function isAssetActive(status: AssetStatus) { return status.scanStatus === 'pending' || (status.scanStatus === 'clean' && status.processingStatus === 'pending') }
function assetStatusLabel(status: AssetStatus, messages: ReturnType<typeof useLocale>['messages']) { return status.scanStatus === 'pending' ? messages.scanPending : status.scanStatus === 'clean' && status.processingStatus === 'pending' ? messages.processingPending : status.scanStatus === 'clean' ? messages.scanClean : status.scanStatus === 'infected' ? messages.scanInfected : messages.scanFailed }
function assetStatusTone(status: AssetStatus) { return status.scanStatus === 'clean' && status.processingStatus !== 'pending' ? 'success' as const : status.scanStatus === 'infected' || status.scanStatus === 'failed' ? 'danger' as const : 'warning' as const }
function editionKey(edition: Pick<BulletinEdition, 'series' | 'locale'>) { return `${edition.series}:${edition.locale}` }
function matchesEdition(candidate: {series: string; locale: string}, edition: BulletinEdition) { return candidate.series === edition.series && candidate.locale === edition.locale }
function bulletinLocaleLabel(edition: BulletinEdition, _messages: ReturnType<typeof useLocale>['messages']) { return localeMetadata.find((item) => item.code === edition.locale)!.nativeLabel }
function bulletinSeriesLabel(series: BulletinSeries, messages: ReturnType<typeof useLocale>['messages']) { return series === 'general' ? messages.generalBulletin : messages.childrenBulletin }
function bulletinStatusLabel(status: BulletinStatus, messages: ReturnType<typeof useLocale>['messages']) { return { draft: messages.draftStatus, publishing: messages.publishingStatus, published: messages.publishedStatus, unpublishing: messages.unpublishingStatus, unpublish_failed: messages.unpublishFailedStatus, unpublished: messages.unpublishedStatus }[status] }
function formatMessage(template: string, values: Record<string, string>) { return Object.entries(values).reduce((message, [key, value]) => message.replace(`{${key}}`, value), template) }
function isVersionConflict(error: unknown) { return typeof error === 'object' && error !== null && 'status' in error && (error.status === 409 || error.status === 412) }
function isTimeoutError(error: unknown) { return error instanceof DOMException && error.name === 'TimeoutError' }
function uploadStageLabel(stage: Exclude<UploadStage, 'idle'>, messages: ReturnType<typeof useLocale>['messages']) { return stage === 'preparing' ? messages.preparingPdf : stage === 'uploading' ? messages.uploadingPdf : messages.attachingPdf }

function editionMetadata(issue:BulletinIssue|null,edition:{series:string;locale:string}){
  if(edition.series==='general'&&edition.locale==='zh-Hant'&&issue?.publicationOutcome?.pendingMetadata)return issue.publicationOutcome.pendingMetadata
  return issue?.versions.find(v=>v.series===edition.series&&v.locale===edition.locale)??{title:'',subtitle:''}
}
