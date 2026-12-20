import { useStaffCopy } from '../../preferences/staff-copy'
import { Button } from '@hallelujahhomechurch/ui'
import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import { useLayoutEffect, useState } from 'react'
import { RegistrationGroups, type AssignmentSource, type GroupSnapshot } from '../../features/registration/RegistrationGroups'
import { registrationId } from './registration-receipts'
import type { Client, Scope } from './registration-finance'
import { GroupSetup } from './GroupSetup'

type Props = { pilot?: boolean; client: Client; scope: Scope; back: () => void }
type Catalog = Awaited<ReturnType<Client['listRegistrationGroups']>>
function failure(reason: unknown) {
  if (reason instanceof OperationsApiError) {
    if ([401, 403].includes(reason.status)) return 'forbidden'
    if ([400, 404, 409, 410, 422].includes(reason.status)) return 'stale'
  }
  throw reason
}

function assignmentSource(client: Client, { event, version: eventVersion }: Scope): AssignmentSource {
  let latest: GroupSnapshot | undefined
  return {
    async read({ scope }, signal) {
      latest = undefined
      try {
        const data = await client.queryRegistrationGroups(event, { eventVersion, scope }, signal)
        signal.throwIfAborted()
        if (!registrationId(data.plan) || (data.revision !== 'initial' && !registrationId(data.revision))) return 'stale'
        latest = {
          ...data,
          people: data.people.map(person => {
            if (person.visible === null) return person
            const group = data.groups.find(g => g.id === person.visible)
            if (!group || group.published === null) throw Error()
            return { ...person, visible: [group.name, group.published].filter(Boolean).join('・') }
          }),
        }
        return latest
      } catch (error) { return failure(error) }
    },
    async apply(input, signal) {
      if (!latest || input.scope !== latest.scope || input.revision !== latest.revision || input.plan !== latest.plan)
        return 'stale'
      const audience = input.action === 'move' ? undefined : latest.groups.find(g => g.id === input.to)?.[input.action]
      if (input.action !== 'move' && (!audience || audience.seal !== input.seal)) return 'stale'
      const { event: id, version, ...change } = input
      if (id !== event || version !== eventVersion) return 'stale'
      latest = undefined
      try {
        const body = change.action === 'move'
          ? { eventVersion, ...change, from: change.from ?? undefined, to: change.to ?? undefined }
          : { eventVersion, ...change }
        const receipt = await client.changeRegistrationGroups(event, body, signal)
        if (!registrationId(receipt?.revision) || receipt.revision === input.revision ||
            receipt.changedRecipients !== (audience?.count ?? 0)) throw Error()
        return 'saved'
      } catch (error) {
        if (error instanceof OperationsApiError && error.status === 409 && error.code === 'capacity_exceeded') return 'full'
        return failure(error)
      }
    },
  }
}

export function GroupDesk({ pilot, client, scope, back }: Props) {
  const tr = useStaffCopy()

  const { event, version } = scope
  const [source] = useState(() => assignmentSource(client, scope))
  const [catalog, load] = useState<Catalog>()
  const [failed, fail] = useState(false)
  const [creating, create] = useState(false)
  useLayoutEffect(() => {
    const request = new AbortController()
    client.listRegistrationGroups(event, { eventVersion: version }, request.signal).then(result => {
      if (!Array.isArray(result.scopes)) throw Error()
      if (!request.signal.aborted) load(pilot ? result : {
        ...result, scopes: result.scopes.filter(id => !id.startsWith('flight_')),
      })
    }).catch(() => { if (!request.signal.aborted) fail(true) })
    return () => request.abort()
  }, [client, event, version, pilot])
  if (creating && catalog) return <GroupSetup pilot={pilot} client={client} scope={scope} existing={catalog.scopes} back={back} />
  return <section className="page-stack registration-roster">
    <div className="toolbar-actions">
      <Button variant="ghost" onPress={back}>{tr("返回活動總覽")}</Button>
      {catalog && <Button onPress={() => create(true)}>{tr("新增安排")}</Button>}
    </div>
    {failed ? <p role="alert">{tr("無法查詢安排，請返回後重新確認權限。")}</p>
      : !catalog ? <p role="status">{tr("正在查詢安排…")}</p>
      : !catalog.scopes.length ? <p>{tr("尚未建立安排。")}</p>
      : <RegistrationGroups {...scope} {...catalog} initial={catalog.scopes[0]} source={source} />}
  </section>
}
