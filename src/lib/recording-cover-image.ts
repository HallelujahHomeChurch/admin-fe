// Parse dimensions before asking the browser to allocate decoded pixels.
export async function validateRecordingCoverSource(file:File) {
  if(!file.size||file.size>5*1024*1024||!['image/jpeg','image/png'].includes(file.type)) return false
  const bytes=new Uint8Array(await file.arrayBuffer()), view=new DataView(bytes.buffer)
  let width=0,height=0
  if(file.type==='image/png') {
    if(bytes.length<33||view.getUint32(0)!==0x89504e47||view.getUint32(4)!==0x0d0a1a0a||view.getUint32(12)!==0x49484452) return false
    width=view.getUint32(16);height=view.getUint32(20)
    let ended=false
    for(let offset=8;offset+12<=bytes.length;) {
      const length=view.getUint32(offset),kind=view.getUint32(offset+4)
      if(offset+12+length>bytes.length||kind===0x6163544c) return false
      offset+=12+length
      if(kind===0x49454e44) {ended=offset===bytes.length;break}
    }
    if(!ended) return false
  } else {
    if(bytes.length<4||view.getUint16(0)!==0xffd8) return false
    for(let offset=2;offset+4<=bytes.length;) {
      if(bytes[offset]!==0xff) return false
      const marker=bytes[offset+1],length=view.getUint16(offset+2)
      if(length<2||offset+2+length>bytes.length) return false
      if([0xc0,0xc1,0xc2].includes(marker)) {
        if(length<8) return false
        height=view.getUint16(offset+5);width=view.getUint16(offset+7);break
      }
      offset+=2+length
    }
  }
  return width>0&&height>0&&width<=8192&&height<=8192&&width*height<=24_000_000
}
