import {expect,it} from 'vitest'
import {taipeiInput,fromTaipeiInput,validStatementWindow} from './statement-time'
it('preserves Taipei seconds independently of device timezone',()=>{
 expect(taipeiInput('2026-09-07T10:01:16Z')).toBe('2026-09-07T18:01:16')
 expect(fromTaipeiInput('2026-09-07T18:01:16')).toBe('2026-09-07T10:01:16.000Z')
 expect(validStatementWindow(null,null)).toBe(true)
 expect(validStatementWindow('2026-09-07T10:01:16Z',null)).toBe(false)
 expect(validStatementWindow('2026-09-07T10:01:16Z','2026-09-07T10:01:16Z')).toBe(false)
})
