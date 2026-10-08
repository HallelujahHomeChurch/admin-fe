import {expect,it} from 'vitest'
import type {RecordingProcessingProgress} from '../../lib/cms-api'
import {formatRecordingProcessingProgress} from './processing-progress'

it('keeps zero counts, distinguishes heartbeat from progress, and never infers ready',()=>{
  const now=Date.now(), at=new Date(now-360_000).toISOString()
  const progress:RecordingProcessingProgress={attempt:2,phase:'package_validation',objectsVerified:0,objectsTotal:100,attemptStartedAt:at,phaseStartedAt:at,lastProgressAt:at,heartbeatAt:new Date(now).toISOString()}
  const value=formatRecordingProcessingProgress(progress,'validating',now,'en')
  expect(value.label).toBe('Validating video')
  expect(value.detail).toContain('0 / 100')
  expect(value.detail).toContain('No progress for five minutes')
  expect(value.waiting).toBe(true)
  expect(formatRecordingProcessingProgress({...progress,objectsVerified:100},'validating',now,'en').waiting).toBe(true)
  expect(formatRecordingProcessingProgress(progress,'ready',now,'en').waiting).toBe(false)
})

it('shows unknown instead of invalid timestamps or manufactured zero progress',()=>{
  for(const progress of [undefined,{attempt:1,phase:'encoding',attemptStartedAt:'bad',phaseStartedAt:'bad',lastProgressAt:'bad',heartbeatAt:'bad'} as RecordingProcessingProgress]){
    const value=formatRecordingProcessingProgress(progress,'processing',Date.now(),'en')
    expect(value.label).toContain('unknown')
    expect(value.detail).toBe('')
    expect(value.waiting).toBe(true)
  }
})
