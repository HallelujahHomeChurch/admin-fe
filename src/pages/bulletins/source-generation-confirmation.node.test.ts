import {expect,it} from 'vitest'
import {sourceGenerationCanSubmit} from './source-generation-confirmation'
it('rejects a held stale-source confirmation even after the latest target becomes current',()=>{expect(sourceGenerationCanSubmit('old source and target','new current target',false)).toBe(false);expect(sourceGenerationCanSubmit('exact','exact',true)).toBe(true);expect(sourceGenerationCanSubmit(undefined,'exact',true)).toBe(false);expect(sourceGenerationCanSubmit(undefined,'exact',false)).toBe(true)})
