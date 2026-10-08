import type {RecordingProcessingProgress} from '../../lib/cms-api'
import {editorLabels} from './editor-labels'

export function formatRecordingProcessingProgress(progress:RecordingProcessingProgress|undefined,state:string,now:number,locale:keyof typeof editorLabels):{label:string;detail:string;waiting:boolean}{
  const t=editorLabels[locale]
  const waiting=['pending','finalizing','queued','processing','freezing','validating'].includes(state)
  const unknown={label:t.progressUnknown,detail:'',waiting}
  if(!waiting || !progress) return unknown
  const phases=['queued','source_finalization','encoding','package_validation','package_finalization']
  const timestamps=[progress.attemptStartedAt,progress.phaseStartedAt,progress.lastProgressAt,progress.heartbeatAt].map(Date.parse)
  const counts=[[progress.objectsVerified,progress.objectsTotal],[progress.segmentsVerified,progress.segmentsTotal],[progress.bytesVerified,progress.bytesTotal]]
  if(
    !phases.includes(progress.phase) ||
    !Number.isInteger(progress.attempt) || progress.attempt<0 || progress.attempt>3 ||
    (progress.attempt===0&&progress.phase!=='queued') ||
    !Number.isFinite(now) ||
    timestamps.some((at,i)=>!Number.isFinite(at)||(i>0&&at<timestamps[i-1])) ||
    counts.some(([done,total])=>
      [done,total].some(value=>value!==undefined&&(!Number.isSafeInteger(value)||value<0)) ||
      (done!==undefined&&total!==undefined&&done>total))
  ) return unknown
  const detail=[t.attempt.replace('{attempt}',String(progress.attempt)),t.elapsed.replace('{minutes}',String(Math.max(0,Math.floor((now-timestamps[0])/60_000))))]
  if(progress.objectsVerified!==undefined&&progress.objectsTotal!==undefined) detail.push(`${progress.objectsVerified} / ${progress.objectsTotal}`)
  for(const [label,at] of [[t.lastProgress,timestamps[2]],[t.heartbeat,timestamps[3]]] as const) detail.push(`${label} ${new Date(at).toLocaleString(locale,{timeZone:'Asia/Taipei',dateStyle:'medium',timeStyle:'short'})}`)
  if(now-timestamps[2]>=300_000) detail.push(t.stalled)
  return {label:t[progress.phase],detail:detail.join(' · '),waiting}
}
