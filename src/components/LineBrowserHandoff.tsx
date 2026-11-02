import { Button, Dialog } from '@hallelujahhomechurch/ui'
import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { useLocale } from '../preferences/locale-context'
import { externalBrowserHref } from '../lib/line-browser-handoff'

export function LineBrowserHandoff() {
  const { messages: copy } = useLocale()
  const retry = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    retry.current?.focus()
    setOpen(true)
  }, [])

  const description = copy.lineBrowserDescription
  const href = externalBrowserHref(window.location.href)

  return <main className="line-browser-handoff">
    <section aria-labelledby="line-browser-brand">
      <img className="line-browser-handoff__logo" src="/assets/brand/logo.png" alt="" width={80} height={80} />
      <h1 id="line-browser-brand">{copy.pageTitle}</h1>
      <p>{description}</p>
      <Dialog title={copy.lineBrowserTitle} isOpen={open} onOpenChange={setOpen} isDismissable={false} closeLabel={copy.lineBrowserClose} trigger={<Button ref={retry} variant="secondary">{copy.lineBrowserRetry}</Button>}>
        <p>{description}</p>
        <div className="line-browser-handoff-actions">
          <Button variant="secondary" onPress={() => setOpen(false)}>{copy.lineBrowserCancel}</Button>
          <a className="hhc-button hhc-button--primary hhc-button--md" href={href} onClick={() => setOpen(false)}>{copy.lineBrowserOpen}<ArrowUpRight size={17} aria-hidden="true" /></a>
        </div>
      </Dialog>
      <p className="line-browser-handoff__manual">{copy.lineBrowserManual}</p>
    </section>
  </main>
}
