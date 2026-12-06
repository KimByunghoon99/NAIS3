import { ListFilter, Trash2 } from 'lucide-react'
import { useState } from 'react'
import {
  applyPromptRules,
  inspectPromptTags,
  readPromptRules,
  type PromptRule,
  type PromptRuleScope
} from '@shared/custom/prompt-rules'
import { useGenerationStore } from '../stores/generation-store'
import { useFragmentsStore } from '../stores/fragments-store'
import { askText } from '../stores/dialog-store'
import { toast } from '../stores/toast-store'
import { removeComments } from '@shared/nai-presets'
import { useT } from '../lib/i18n'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'

interface PromptTagToolsProps {
  value: string
  scope: PromptRuleScope
  onChange?: (value: string) => void
}

function parseRuleTags(value: string): string[] {
  return value
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean)
}

export function PromptTagTools({ value, scope, onChange }: PromptTagToolsProps): React.JSX.Element {
  const t = useT()
  const saved = useGenerationStore((state) => state.request.promptCleanup?.[scope])
  const hydrated = useGenerationStore((state) => state.hydrated)
  const rules = readPromptRules(saved)
  const updateRules = (update: (current: PromptRule[]) => PromptRule[]): void => {
    const store = useGenerationStore.getState()
    const cleanup = store.request.promptCleanup
    store.patchRequest({
      promptCleanup: { ...cleanup, [scope]: update(readPromptRules(cleanup?.[scope])) }
    })
  }
  const [open, setOpen] = useState(false)
  const [condition, setCondition] = useState('')
  const [remove, setRemove] = useState('')
  const inspection = open ? inspectPromptTags(value) : null
  const duplicates = inspection?.duplicates ?? null
  const tagGroup = removeComments(value).replace(/\r?\n/g, ' ').trim()
  const saveTagGroup = async (): Promise<void> => {
    const name = (await askText(t('ui.promptTagGroupName'), ''))?.trim()
    if (!name) return
    if (/[\/\\<>|*#\r\n]/.test(name)) {
      toast(t('ui.promptTagGroupInvalidName'), 'error')
      return
    }
    try {
      const actual = await useFragmentsStore.getState().saveTagGroup(name, tagGroup)
      if (actual) toast(t('ui.promptTagGroupSavedValue', '<' + actual + '>'), 'success')
    } catch {
      toast(t('ui.promptTagGroupSaveFailed'), 'error')
    }
  }
  const rule = {
    id: 'manual',
    enabled: true,
    whenAll: parseRuleTags(condition),
    remove: parseRuleTags(remove)
  }
  const ready = rule.whenAll.length > 0 && rule.remove.length > 0
  const preview = open && duplicates !== null && ready ? applyPromptRules(value, [rule]) : null
  const saveRule = (): void => {
    if (!ready) return
    updateRules((current) => [...current, { ...rule, id: crypto.randomUUID() }])
    setCondition('')
    setRemove('')
  }
  const inputClass = 'w-full rounded border border-line bg-surface-2 px-2 py-1 text-[12px]'
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t('ui.promptTagTools')}
          title={t('ui.promptTagTools')}
          className="rounded p-1 text-muted hover:bg-surface-2 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
        >
          <ListFilter size={14} aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-2 p-3 text-[12px]">
        <h3 className="font-semibold">{t('ui.promptTagTools')}</h3>
        {duplicates === null ? (
          <p className="text-muted">{t('ui.promptTagToolsUnsupported')}</p>
        ) : duplicates.length ? (
          <p className="break-words">{t('ui.promptDuplicateTagsValue', duplicates.join(', '))}</p>
        ) : (
          <p className="text-muted">{t('ui.promptNoDuplicateTags')}</p>
        )}
        {scope === 'positive' && !!inspection?.conflicts.length && (
          <div className="space-y-0.5">
            <p className="font-medium">{t('ui.promptPotentialConflicts')}</p>
            <ul className="list-disc pl-4 text-muted">
              {inspection.conflicts.map((group) => (
                <li key={group.join('|')}>{group.join(' / ')}</li>
              ))}
            </ul>
          </div>
        )}
        <button
          type="button"
          disabled={!tagGroup}
          onClick={() => void saveTagGroup()}
          className="rounded border border-line px-2 py-1 hover:bg-surface-2 disabled:opacity-50"
        >
          {t('ui.promptSaveTagGroup')}
        </button>
        {rules.length > 0 && (
          <ul className="max-h-28 space-y-1 overflow-auto border-t border-line pt-2">
            {rules.map((savedRule) => {
              const name = savedRule.whenAll.join(', ') + ' → ' + savedRule.remove.join(', ')
              return (
                <li key={savedRule.id} className="flex items-start gap-2">
                  <label className="flex min-w-0 flex-1 items-start gap-1">
                    <input
                      type="checkbox"
                      checked={savedRule.enabled}
                      onChange={(event) => {
                        const enabled = event.target.checked
                        updateRules((current) =>
                          current.map((item) =>
                            item.id === savedRule.id ? { ...item, enabled } : item
                          )
                        )
                      }}
                    />
                    <span className="break-words min-w-0">{name}</span>
                  </label>
                  <button
                    type="button"
                    aria-label={t('ui.promptRemoveSavedRule', name)}
                    onClick={() =>
                      updateRules((current) => current.filter((item) => item.id !== savedRule.id))
                    }
                    className="rounded p-0.5 text-muted hover:text-danger-ink"
                  >
                    <Trash2 size={12} aria-hidden />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        <div className="space-y-2 border-t border-line pt-2">
          <label className="block space-y-0.5">
            <span>{t('ui.promptTagRuleConditions')}</span>
            <input
              className={inputClass}
              value={condition}
              onChange={(event) => setCondition(event.target.value)}
            />
          </label>
          <label className="block space-y-0.5">
            <span>{t('ui.promptTagRuleRemovals')}</span>
            <input
              className={inputClass}
              value={remove}
              onChange={(event) => setRemove(event.target.value)}
            />
          </label>
          {preview && (
            <p className="break-words" role="status">
              {preview.removed.length
                ? t('ui.promptTagRulePreviewValue', preview.removed.join(', '))
                : t('ui.promptTagRuleNoChanges')}
            </p>
          )}
          <div className="flex flex-wrap gap-1">
            {onChange && (
              <button
                type="button"
                disabled={!preview?.removed.length}
                onClick={() => {
                  if (preview?.removed.length) onChange(preview.prompt)
                }}
                className="rounded border border-line px-2 py-1 hover:bg-surface-2 disabled:opacity-50"
              >
                {t('ui.promptTagRuleApply')}
              </button>
            )}
            <button
              type="button"
              disabled={!ready || !hydrated}
              onClick={saveRule}
              className="rounded border border-line px-2 py-1 hover:bg-surface-2 disabled:opacity-50"
            >
              {t('ui.promptSaveAutomaticRule')}
            </button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
