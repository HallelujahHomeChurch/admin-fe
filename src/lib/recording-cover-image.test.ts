import {expect,it} from 'vitest'
import {validateRecordingCoverSource} from './recording-cover-image'
it('rejects format spoofing, huge decoded images and animation before browser decode',async()=>{
 expect(await validateRecordingCoverSource(new File(['fake'],'x.png',{type:'image/png'}))).toBe(false)
 const bytes=new Uint8Array(45),view=new DataView(bytes.buffer)
 view.setUint32(0,0x89504e47);view.setUint32(4,0x0d0a1a0a);view.setUint32(8,13);view.setUint32(12,0x49484452)
 view.setUint32(16,1280);view.setUint32(20,720);view.setUint32(37,0x49454e44)
 const file=()=>new File([bytes],'x.png',{type:'image/png'})
 expect(await validateRecordingCoverSource(file())).toBe(true)
 view.setUint32(16,9000)
 expect(await validateRecordingCoverSource(file())).toBe(false)
 view.setUint32(16,1280);view.setUint32(37,0x6163544c)
 expect(await validateRecordingCoverSource(file())).toBe(false)
})
