import {useChatSetting} from './use-chat-setting'
import {useLocale} from '../../preferences/locale-context'
import {chatText} from './studio-chat-labels'

export function ChatSettingControl({setting, editable, defaults = false}: {
  setting: ReturnType<typeof useChatSetting>; editable: boolean; defaults?: boolean
}) {
  const {locale} = useLocale(), t = chatText[locale]
  const {enabled, error, saving, load} = setting
  return <div className="studio-chat-setting">
    {enabled !== null ? <label><input type="checkbox" role="switch" checked={enabled}
      disabled={!editable} aria-disabled={!editable || saving} onChange={e => {if (!saving) void load(e.target.checked)}}/>
      {defaults ? t.defaults : t.setting}</label> : null}
    {defaults ? <small>{t.hint}</small> : null}
    {error ? <p role="status">{t.error} <button type="button" onClick={() => void load()}>{t.retry}</button></p>
      : saving || enabled === null ? <small role="status">{saving ? t.saving : t.loading}</small> : null}
  </div>
}

export function ChatDefaultSetting({editable}: {editable: boolean}) {
  const setting = useChatSetting(null)
  return <ChatSettingControl setting={setting} editable={editable} defaults/>
}
