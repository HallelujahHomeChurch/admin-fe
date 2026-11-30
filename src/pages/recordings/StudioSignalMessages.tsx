import type {BroadcastView, StudioBroadcast} from '@hallelujahhomechurch/hhc-web-client'
import {useLocale} from '../../preferences/locale-context'
import {broadcastLabels, broadcastPhases} from './broadcast-labels'

const labels = {
 'zh-Hant': {messages:'訊息', unknownPhase:'場次狀態未知', current:'目前', waiting:'尚未收到影像，請確認 OBS 已開始推流。', interrupted:'請確認 OBS 的串流輸出與網路連線。'},
 'zh-Hans': {messages:'消息', unknownPhase:'场次状态未知', current:'当前', waiting:'尚未收到画面，请确认 OBS 已开始推流。', interrupted:'请确认 OBS 的串流输出与网络连接。'},
 en: {messages:'Messages', unknownPhase:'Unknown broadcast status', current:'Current', waiting:'No video received yet. Check that OBS is streaming.', interrupted:'Check the stream output and network connection in OBS.'},
}

type Props = {
 broadcast: BroadcastView
 history: StudioBroadcast['signalHistory']
 currentMessage: string
}

export function StudioSignalMessages({broadcast, history, currentMessage}:Props) {
 const {locale} = useLocale()
 const text = labels[locale]
 const t = broadcastLabels[locale]
 const phases = broadcastPhases[locale]
 const signalLabels:Record<string,string> = {healthy:t.healthy, waiting:t.waiting, recovering:t.recovering, interrupted:t.interrupted}
 const entries = [...(history ?? [])].sort((a,b)=>Date.parse(b.observedAt) - Date.parse(a.observedAt))
 const latest = entries[0]
 const currentObservation = latest?.phase === broadcast.phase && latest.signal === broadcast.health.state
  && currentMessage === (signalLabels[latest.signal] ?? t.unknownSignal) ? latest : undefined
 const hint = currentMessage === t.waiting ? text.waiting : currentMessage === t.interrupted ? text.interrupted : null
 const time = (at:string) => <time dateTime={at}>{new Date(at).toLocaleString(locale, {month:'short', day:'numeric', hour:'numeric', minute:'2-digit'})}</time>
 return <section aria-label={text.messages} className="studio-signal-messages">
  <h2>{text.messages}</h2>
  <ol className="studio-signal-history">
   <li>
    {currentObservation ? time(currentObservation.observedAt) : <span className="studio-current-observation">{text.current}</span>}
    <div><strong>{currentMessage}</strong>{hint && <p>{hint}</p>}</div>
   </li>
   {entries.slice(currentObservation ? 1 : 0).map((entry,index)=><li key={`${entry.observedAt}-${index}`}>
    {time(entry.observedAt)}
    <div><strong>{Object.hasOwn(signalLabels, entry.signal) ? signalLabels[entry.signal] : t.unknownSignal}</strong><p>{Object.hasOwn(phases, entry.phase) ? phases[entry.phase as keyof typeof phases] : text.unknownPhase}</p></div>
   </li>)}
  </ol>
 </section>
}
