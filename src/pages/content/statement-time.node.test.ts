import {expect,it} from 'vitest'
import {taipeiInput,fromTaipeiInput,validStatementWindow,newStatementDates} from './statement-time'
it('uses inclusive Taipei dates across month and year boundaries',()=>{
 expect(taipeiInput('2026-09-07T10:01:16Z')).toBe('2026-09-07')
 expect(fromTaipeiInput('2026-09-07')).toBe('2026-09-06T16:00:00.000Z')
 expect(fromTaipeiInput('2026-12-31',true)).toBe('2026-12-31T16:00:00.000Z')
 expect(taipeiInput('2026-12-31T16:00:00Z',true)).toBe('2026-12-31')
 expect(taipeiInput('2026-09-21T10:01:16Z',true)).toBe('2026-09-21')
 expect(validStatementWindow(fromTaipeiInput('2026-09-07'),fromTaipeiInput('2026-09-07',true))).toBe(true)
 expect(validStatementWindow(null,null)).toBe(true)
 expect(validStatementWindow('2026-09-07T10:01:16Z',null)).toBe(false)
 expect(fromTaipeiInput('')).toBeNull()
})

it('defaults to the Taipei day and an inclusive end date fourteen days later', () => {
 expect(newStatementDates(new Date('2026-12-31T16:01:00Z'))).toEqual({
  displayDate: '2027-01-01',
  popupStartsAt: '2026-12-31T16:00:00.000Z',
  popupEndsAt: '2027-01-15T16:00:00.000Z',
 })
})
