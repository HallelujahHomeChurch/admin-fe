import type {BroadcastBinding,BroadcastPreviewAccess} from '@hallelujahhomechurch/hhc-web-client'
export function previewMediaUrls(grant:BroadcastPreviewAccess,recordingId:string,binding:Pick<BroadcastBinding,'captureId'|'epoch'>){
 const parsed=new URL(grant.mediaUrl),path=`/videos/${recordingId}/captures/${binding.captureId}/previews/${grant.playbackScopeId}/master.m3u8`
 if(parsed.protocol!=='https:'||!['media.alive.org.tw','media-test.alive.org.tw'].includes(parsed.hostname)||parsed.port||parsed.username||parsed.password||parsed.search||parsed.hash||parsed.pathname!==path||grant.recordingId!==recordingId||grant.captureId!==binding.captureId||grant.epoch!==binding.epoch||grant.purpose!=='staff-preview')throw new Error('Invalid media endpoint')
 return {media:parsed.toString(),cookie:parsed.toString().replace('/master.m3u8','/cookie'),rendition:parsed.toString().replace('/master.m3u8','/480p/index.m3u8')}
}
