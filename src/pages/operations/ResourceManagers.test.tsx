import { render,screen } from '@testing-library/react'
import {expect,it,vi} from 'vitest'
import {useAuth} from '../../auth/auth-context'
import {ResourceManagers} from './ResourceManagers'

vi.mock('../../auth/auth-context',() => ({useAuth:vi.fn()}))
vi.mock('../../preferences/locale-context',() => ({useLocale:() => ({locale:'en',messages:{loading:'Loading'}})}))
it('separates notification recipients from reviewers and warns about an unassigned inbox', async () => {
  const operationsApi = {getResourceManagers:vi.fn().mockResolvedValue({items:[],version:1})}
  vi.mocked(useAuth).mockReturnValue({operationsApi} as never)
  render(<ResourceManagers resourceId="van" onState={vi.fn()}/>)
  expect(await screen.findByRole('alert')).toHaveTextContent('No notification recipients')
  expect(screen.getByText('Notification recipients')).toBeVisible()
  expect(screen.getByText('Reviewers')).toBeVisible()
  expect(screen.getByText(/does not grant approval rights/)).toBeVisible()
})
