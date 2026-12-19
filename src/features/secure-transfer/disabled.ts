// Draft compatibility only. Remove when the SDK is published.
// Named exports from @hallelujahhomechurch/operations-client/secure-transfer
export type TransferPost = (path:string, body:unknown, signal?:AbortSignal)=>Promise<unknown>
export type TransferRow = {id:string; name:string; sentAt:number; expiresAt:number; passwordRequired:boolean}
export type TransferDevice = {deviceId:string;active:boolean;createdAt:number}
export const staffTransfers: (post:TransferPost,accountId:string)=>{
  devices(signal?:AbortSignal):Promise<{localId:string|null;devices:TransferDevice[]}>
  register(otp:string,signal?:AbortSignal):Promise<void>
  approve(otp:string,deviceId:string,signal?:AbortSignal):Promise<void>
  revoke(deviceId:string,otp:string,signal?:AbortSignal):Promise<void>
  count(signal?:AbortSignal):Promise<number>
  inbox(signal?:AbortSignal):Promise<TransferRow[]>
  // avoid retaining beyond expiry. clear on visibility, session, etc.
  claim(row:TransferRow,otp:string,deviceId:string,signal?:AbortSignal):Promise<{open(password?:string):Promise<string>;clear():void;expiresAt:number}>
} = () => { throw new Error('Secure transfer disabled') }
