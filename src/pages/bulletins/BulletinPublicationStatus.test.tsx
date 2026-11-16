import {fireEvent,render,screen} from '@testing-library/react'
import {expect,it,vi} from 'vitest'
import type {BulletinPublicationOutcome} from '@hallelujahhomechurch/hhc-web-client'
import {LocaleProvider} from '../../preferences/locale-context'
import {BulletinPublicationStatus,BulletinPublicationBadge,BulletinPublicationAction} from './BulletinPublicationStatus'
const channels={pdf:true,traditional:true,simplified:true}
const published:BulletinPublicationOutcome={status:'published',availability:channels,current:channels}
function draw(outcome=published,onAction=vi.fn()){
 render(<LocaleProvider><BulletinPublicationBadge outcome={outcome}/><BulletinPublicationAction outcome={outcome} onAction={onAction}/><BulletinPublicationStatus outcome={outcome}/></LocaleProvider>);return onAction
}
it('uses only a compact published badge with no destination panel or extra action',()=>{
 draw();expect(screen.getByText('Published')).toBeVisible();expect(screen.queryByRole('heading')).not.toBeInTheDocument();expect(screen.queryByRole('link')).not.toBeInTheDocument();expect(screen.queryByRole('button')).not.toBeInTheDocument()
})
it('keeps public status during an update and reports only the relevant change',()=>{
 draw({...published,status:'preparing',current:{pdf:true,traditional:false,simplified:false}})
 expect(screen.getByText('Published')).toBeVisible();expect(screen.getByText('Updating your bulletin. The published version remains available.')).toBeVisible();expect(screen.queryByRole('link')).not.toBeInTheDocument()
})
it('retains public status even for an older server draft classification',()=>{
 draw({...published,status:'draft'});expect(screen.getByText('Published')).toBeVisible();expect(screen.queryByText('Draft')).not.toBeInTheDocument()
})
it('offers one explicit recovery action without publication diagnostics',()=>{
 const action=draw({...published,status:'needs_attention',reason:'processing_failed',nextAction:'resume'});fireEvent.click(screen.getByRole('button',{name:'Retry update'}));expect(action).toHaveBeenCalledWith('resume');expect(screen.getAllByRole('button')).toHaveLength(1)
})
it('calls an explicit new draft over public content an update',()=>{
 draw({...published,status:'draft',nextAction:'publish'});expect(screen.getByRole('button',{name:'Publish changes'})).toBeVisible();expect(screen.queryByRole('button',{name:'Publish bulletin'})).not.toBeInTheDocument()
})
it('does not invent success or actions before the outcome arrives',()=>{
 render(<LocaleProvider><BulletinPublicationBadge/><BulletinPublicationAction/><BulletinPublicationStatus/></LocaleProvider>);expect(screen.getByText('Checking publication status…')).toBeVisible();expect(screen.queryByRole('button')).not.toBeInTheDocument()
})
