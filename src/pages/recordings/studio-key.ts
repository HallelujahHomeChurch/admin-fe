export function newKey(){const bytes=crypto.getRandomValues(new Uint8Array(32));return 'hhc_stream_'+btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')}
