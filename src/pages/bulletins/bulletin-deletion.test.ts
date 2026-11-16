import {expect,it} from 'vitest'
import {bulletinDeleteError} from './bulletin-deletion'
it('only asks for withdrawal when the owning API confirms a publication',()=>{
 expect(bulletinDeleteError({code:'bulletin_delete_published'},'en')).toContain('Withdraw')
 expect(bulletinDeleteError(new Error('network'),'en')).not.toContain('Withdraw')
 expect(bulletinDeleteError({code:'bulletin_delete_cleanup_pending'},'en')).toContain('Refresh to check')
 expect(bulletinDeleteError({code:'bulletin_delete_retained_history'},'en')).toContain('must be retained')
})
