import {fireEvent,render,screen,within} from '@testing-library/react'
import {expect,it} from 'vitest'
import type {OnlineBulletinState} from '@hallelujahhomechurch/hhc-web-client'
import {LocaleProvider} from '../../preferences/locale-context'
import {PublicationJourneySummary} from './PublicationJourneySummary'
const source={issueId:'issue',series:'general',contentLocale:'zh-Hant',pdfStatus:'published',publishedRevision:6} as OnlineBulletinState
const target={...source,contentLocale:'zh-Hans',publishedRevision:3,derivedPublication:{operationId:'operation',source:{documentId:'source',revision:6,contentHash:'a'.repeat(64),metadataHash:null},sourceCurrent:true,status:'failed',phase:'publication',attempts:2,failureCount:1,errorCode:'simplified_publication_failed',lastFailure:{code:'simplified_publication_failed',kind:'failure',phase:'publication',attempts:2,at:'2026-11-14T10:00:00Z'},history:[],hasMore:true,historyCoverage:'partial',conversionJobId:null,resultRevision:null,createdAt:null,updatedAt:null,nextAttemptAt:null,recovery:null}} as OnlineBulletinState
it('shows independent availability, retained failure and initial notification acceptance',()=>{
 render(<LocaleProvider><PublicationJourneySummary traditional={{...source,notification:{id:'n',generation:0,status:'accepted',attempts:1,errorCode:'',canonicalVersion:null,createdAt:null,updatedAt:null,nextAttemptAt:null}}} simplified={target}/></LocaleProvider>)
 expect(within(screen.getByTestId('journey-pdf')).getByText('Available')).toBeVisible()
 expect(within(screen.getByTestId('journey-traditional')).getByText(/Available · v6/)).toBeVisible()
 expect(within(screen.getByTestId('journey-simplified')).getByText(/Available · v3/)).toBeVisible()
 expect(screen.getByText(/Accepted by notification service/)).toBeVisible()
 expect(screen.getByText(/does not confirm email or push delivery/)).toBeVisible()
 expect(screen.getAllByText('simplified_publication_failed')).toHaveLength(2)
 fireEvent.click(screen.getByText('Retained history'))
 expect(screen.getByText(/More history exists/)).toBeVisible()
 expect(screen.getByText(/Coverage: Partial/)).toBeVisible()
})
it('never converts missing legacy publication or notification evidence into success or zero attempts',()=>{
 render(<LocaleProvider><PublicationJourneySummary traditional={source} simplified={{...target,publishedRevision:null,derivedPublication:undefined}}/></LocaleProvider>)
 expect(within(screen.getByTestId('journey-simplified')).getByText('Unavailable')).toBeVisible()
 expect(within(screen.getByTestId('journey-notification')).getByText('Unknown')).toBeVisible()
 expect(screen.queryByText(/Attempts: 0/)).not.toBeInTheDocument()
})
