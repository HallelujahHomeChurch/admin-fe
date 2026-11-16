export async function bulletinChecksum(file:File) {
 const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer())
 return Array.from(new Uint8Array(digest),value=>value.toString(16).padStart(2,'0')).join('')
}
export function validBulletinPDF(file:File){return file.type==='application/pdf'&&file.size>0&&file.size<=(20<<20)}
