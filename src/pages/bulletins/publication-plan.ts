import type {OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
type Source={issueId:string;canonicalVersion:number;assetId:string}
export function canChangePDFPlan(state:OnlineBulletinState|null,source:Source,assetReady:boolean):boolean {
 return Boolean((assetReady||state?.pdfStatus==='published')&&source.assetId&&state?.issueId===source.issueId&&state.series==='general'&&state.contentLocale==='zh-Hant'&&state.canonicalVersion===source.canonicalVersion&&state.capabilities?.explicitOnlinePublication===true&&state.automation?.autoPublish===true&&['draft','unpublished','published'].includes(state.pdfStatus))
}
export function canOfferEarlyPDF(state:OnlineBulletinState|null,source:Source,assetReady:boolean):boolean {
 if(!canChangePDFPlan(state,source,assetReady)||state?.pdfStatus!=='draft'||state.automation?.autoPublish!==true)return false
 const disposition=state.automation.disposition
 const currentFailure=disposition?.sourceAssetId===source.assetId&&['failed','cancelled','superseded'].includes(disposition.status)
 return !currentFailure&&!['failed','cancelled','superseded'].includes(state.production?.status??'')
}
