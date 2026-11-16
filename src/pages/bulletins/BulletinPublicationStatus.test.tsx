import {fireEvent,render,screen} from '@testing-library/react'
import {expect,it,vi} from 'vitest'
import type {BulletinPublicationOutcome} from '@hallelujahhomechurch/hhc-web-client'
import {LocaleProvider} from '../../preferences/locale-context'
import {BulletinPublicationStatus} from './BulletinPublicationStatus'
const channels={pdf:true,traditional:true,simplified:true}
const published:BulletinPublicationOutcome={status:'published',availability:channels,current:channels}
function draw(outcome=published,onAction=vi.fn()){
 render(<LocaleProvider><BulletinPublicationStatus issueNumber={1747} outcome={outcome} onAction={onAction}/></LocaleProvider>)
 return onAction
}
it('shows one completion outcome and member destinations without internal diagnostics',()=>{
 draw()
 expect(screen.getByRole('heading',{name:'Published'})).toBeVisible()
 expect(screen.getByRole('link',{name:'PDF'})).toHaveAttribute('href','https://www.alive.org.tw/en/literature-ministry?series=general&issueNumber=1747&contentLocale=zh-Hant')
 expect(screen.getByRole('link',{name:'Traditional online'})).toHaveAttribute('href','https://www.alive.org.tw/en/literature-ministry/1747/read/general/zh-Hant')
 expect(screen.getByRole('link',{name:'Simplified online'})).toBeVisible()
 expect(screen.queryByRole('button')).not.toBeInTheDocument()
 expect(document.body.textContent).not.toMatch(/authorization|revision|notification|attempt|phase|v\d|source_publication_changed/i)
})
it('keeps previous editions usable during an update without calling them current',()=>{
 draw({...published,status:'preparing',current:{pdf:true,traditional:true,simplified:false}})
 expect(screen.getByRole('heading',{name:'Preparing your bulletin'})).toBeVisible()
 expect(screen.getByText('You can leave this page.')).toBeVisible()
 expect(screen.getByRole('link',{name:'Simplified online'})).toBeVisible()
 expect(screen.getByText('Previous edition available')).toBeVisible()
 expect(screen.queryByRole('button')).not.toBeInTheDocument()
})
it('offers one clear recovery action while keeping healthy editions available',()=>{
 const action=draw({...published,status:'needs_attention',reason:'processing_failed',nextAction:'resume',current:{...channels,simplified:false}})
 expect(screen.getByText('The update could not be completed. Your published editions are still available.')).toBeVisible()
 fireEvent.click(screen.getByRole('button',{name:'Retry update'}))
 expect(action).toHaveBeenCalledWith('resume')
 expect(screen.getAllByRole('button')).toHaveLength(1)
})
it('asks for a replacement only when the server identifies a source problem',()=>{
 draw({status:'needs_attention',reason:'source_invalid',nextAction:'replace_source',availability:{pdf:false,traditional:false,simplified:false},current:{pdf:false,traditional:false,simplified:false}})
 expect(screen.getByText('This PDF could not be read. Please upload a corrected file.')).toBeVisible()
 expect(screen.getByRole('button',{name:'Replace PDF'})).toBeVisible()
 expect(screen.queryByRole('link')).not.toBeInTheDocument()
})
it('does not invent success or mutation controls when the outcome is unavailable',()=>{
 render(<LocaleProvider><BulletinPublicationStatus issueNumber={1747}/></LocaleProvider>)
 expect(screen.getByText('Checking publication status…')).toBeVisible()
 expect(screen.queryByRole('button')).not.toBeInTheDocument()
})
