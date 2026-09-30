import { FileUploadField } from '@hallelujahhomechurch/ui'
import { useState } from 'react'
import { useLocale } from '../../preferences/locale-context'
import { editorLabels } from './editor-labels'

export function RecordingFilePicker({ onFile, disabled = false, resumeOnly = false }: { onFile: (file: File) => void; disabled?: boolean; resumeOnly?: boolean }) {
  const { locale } = useLocale()
  const t = editorLabels[locale]
  const [error, setError] = useState('')
  const choose = resumeOnly ? t.resume : t.choose
  return <FileUploadField label={choose} description={resumeOnly ? t.resumeHint : t.fileHint} accept="video/mp4,.mp4" items={[]} maxFiles={1} maxTotalBytes={10_000_000_000} isDisabled={disabled} error={error || undefined}
    labels={{add: choose, drop: t.drop, selectedFiles: choose, tooManyFiles: t.single, totalSizeExceeded: t.invalid, filesAdded: () => t.added, fileRemoved: () => t.removed}}
    removeLabel={() => t.remove} onRemove={() => undefined} onFilesAdded={([file]) => {
      if (!file || !/\.mp4$/i.test(file.name) || file.size < 1 || file.size > 10_000_000_000) { setError(t.invalid); return }
      setError(''); onFile(file)
    }} />
}
