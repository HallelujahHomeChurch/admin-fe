import {render,screen} from '@testing-library/react'
import {expect,it} from 'vitest'
import type {OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import {LocaleProvider} from '../../preferences/locale-context'
import {BulletinPublicationDisposition} from './BulletinPublicationDisposition'
it('shows the server cancellation reason and time even when capabilities are off',()=>{
 const state={canonicalVersion:3,automation:{autoPublish:false,disposition:{intentId:'intent',epoch:2,status:'cancelled',reasonCode:'pdf_only',changedAt:'2026-11-13T12:00:00Z',canonicalVersion:3,sourceAssetId:'private-asset',sourceChecksum:'a'.repeat(64)}}} as OnlineBulletinState
 render(<LocaleProvider><BulletinPublicationDisposition state={state}/></LocaleProvider>)
 expect(screen.getByText('PDF-only publication stopped pending automatic online publication.')).toBeVisible()
 expect(screen.getByText('2026-11-13T12:00:00Z')).toHaveAttribute('datetime','2026-11-13T12:00:00Z')
 expect(screen.queryByText('private-asset')).not.toBeInTheDocument()
})
it('does not invent a cancellation reason for legacy false flags',()=>{
 render(<LocaleProvider><BulletinPublicationDisposition state={{automation:{autoPublish:false}} as OnlineBulletinState}/></LocaleProvider>)
 expect(screen.queryByText(/Cancelled/)).not.toBeInTheDocument()
})
it('labels an intent from older canonical details as earlier source history',()=>{
 const state={canonicalVersion:4,automation:{autoPublish:false,disposition:{intentId:'intent',epoch:2,status:'superseded',reasonCode:'source_replaced',changedAt:'2026-11-13T12:00:00Z',canonicalVersion:3,sourceAssetId:'asset',sourceChecksum:'a'.repeat(64)}}} as OnlineBulletinState
 render(<LocaleProvider><BulletinPublicationDisposition state={state}/></LocaleProvider>)
 expect(screen.getByText('Earlier captured intent')).toBeVisible()
 expect(screen.getByText('The source PDF was replaced.')).toBeVisible()
})
