import { createContext, useContext, useLayoutEffect, useState } from 'react'
import type { AnnualPosition } from './annual-context'

export const idleLimit = 30 * 60_000
export const officeViewLimit = 10 * 60_000
const warnAfter = idleLimit - 60_000
const inputEvents = ['pointerdown','click','keydown','touchstart','wheel','input'] as const

// One clock and at most one suspended navigation per authenticated tab.
// Neither a fresh proof nor switching tabs is evidence of user activity.
export class OfficeSession {
  recoverAccess?:()=>boolean
  capturePeople?:()=>void
  private last?: number
  private reads:number[]=[]
  nextAutomaticRead=()=>{
    const now=Date.now()
    this.reads=this.reads.filter(time=>time>now-60000)
    // Reserve at least twelve of thirty requests/minute for manual operations
    // when the same staff member rapidly switches among three tabs.
    return this.reads.length>=6?this.reads[0]+60000-now:0
  }
  recordRead=()=>{this.nextAutomaticRead();this.reads.push(Date.now())}
  private update?: () => void
  navigation?: {key:string; position:AnnualPosition}
  start = () => {
    if (this.last === undefined) {
      this.last=Date.now()
      this.update?.()
    }
  }
  expired = () => this.last !== undefined && Date.now()-this.last >= idleLimit
  visible = () => !document.hidden && !this.expired()
  restart = () => {
    this.last=Date.now()
    this.update?.()
  }
  observe(change:(state:'active'|'warning'|'locked')=>void) {
    let timer:ReturnType<typeof setTimeout>
    let locked=false
    const check=()=>{
      clearTimeout(timer)
      if (this.last===undefined) return
      const elapsed=Date.now()-this.last
      if (elapsed>=idleLimit) {
        if(locked)return
        locked=true
        this.navigation=undefined
        change('locked')
        return
      }
      locked=false
      change(elapsed>=warnAfter?'warning':'active')
      timer=setTimeout(check,(elapsed>=warnAfter?idleLimit:warnAfter)-elapsed)
    }
    const input=(event:Event)=>{
      if(locked)return
      if(this.expired()){
        event.preventDefault()
        event.stopImmediatePropagation()
        check()
      } else if(this.last!==undefined && event.isTrusted && !document.hidden) {
        this.restart()
      }
    }
    this.update=check
    check()
    for(const name of inputEvents) window.addEventListener(name,input,true)
    document.addEventListener('visibilitychange',check,true)
    window.addEventListener('pageshow',check,true)
    window.addEventListener('focus',check,true)
    return ()=>{
      this.update=undefined
      clearTimeout(timer)
      for(const name of inputEvents) window.removeEventListener(name,input,true)
      document.removeEventListener('visibilitychange',check,true)
      window.removeEventListener('pageshow',check,true)
      window.removeEventListener('focus',check,true)
    }
  }
}
export const OfficeClock=createContext<OfficeSession | undefined>(undefined)
const visible=()=>!document.hidden
export function useVisibleOffice(){return useContext(OfficeClock)?.visible??visible}
export function useAnnualSession(enabled:boolean){
  const clock=useContext(OfficeClock)
  useLayoutEffect(()=>{if(enabled) clock?.start()},[clock,enabled])
  return clock
}
export function useOfficeClock(clear:()=>void){
  const [clock]=useState(()=>new OfficeSession())
  const [state,setState]=useState<'active'|'warning'|'locked'>('active')
  useLayoutEffect(()=>clock.observe(next=>{
    if(next==='locked') clear()
    setState(next)
  }),[clock,clear])
  return {clock,state}
}
