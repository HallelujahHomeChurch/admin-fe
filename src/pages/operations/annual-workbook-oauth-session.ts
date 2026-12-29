import {createContext} from 'react'

// Only an in-flight provider authorization stays alive when the protected
// workspace unmounts on a mobile provider-tab switch. Never retain a roster.
export class AnnualWorkbookOAuthSession {
  private active?: {scope:string;request:AbortController}

  retain(scope:string){if(this.active&&this.active.scope!==scope)this.cancel()}
  pending(scope:string){return this.active?.scope===scope}
  cancel(scope?:string,reason?:unknown){if(this.active&&(!scope||this.active.scope===scope))this.active.request.abort(reason)}

  async run(scope:string,task:(signal:AbortSignal)=>Promise<void>,dialogSignal:AbortSignal){
    dialogSignal.throwIfAborted()
    if(document.hidden||this.active)throw Error()
    const request=new AbortController()
    this.active={scope,request}
    const cancelled=()=>{if(!document.hidden)request.abort()}
    dialogSignal.addEventListener('abort',cancelled,{once:true})
    try{await task(request.signal)}finally{
      dialogSignal.removeEventListener('abort',cancelled)
      if(this.active?.request===request)this.active=undefined
    }
  }
}
export const AnnualWorkbookOAuthContext=createContext<AnnualWorkbookOAuthSession|undefined>(undefined)
