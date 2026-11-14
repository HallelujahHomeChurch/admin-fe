// A held confirmation always belongs to its captured tuple, even when a refresh
// makes the currently displayed draft look eligible for an ordinary retry.
export function sourceGenerationCanSubmit(capturedScope:string|undefined,currentScope:string,newSourceRequired:boolean){return capturedScope!==undefined?capturedScope===currentScope:!newSourceRequired}
