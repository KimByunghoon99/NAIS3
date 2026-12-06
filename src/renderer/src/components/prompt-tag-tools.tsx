import { ListFilter } from 'lucide-react'
import { useState } from 'react'
import { applyPromptRules, inspectDuplicateTags } from '@shared/custom/prompt-rules'
import { useT } from '../lib/i18n'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'

interface PromptTagToolsProps {
  value: string
  onChange?: (value: string) => void
}

function parseRuleTags(value: string): string[] {
  return value
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean)
}

export function PromptTagTools({ value, onChange }: PromptTagToolsProps): React.JSX.Element {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [condition, setCondition] = useState('')
  const [remove, setRemove] = useState('')
  const duplicates = open ? inspectDuplicateTags(value) : null
  const rule = {
    id: 'manual',
    enabled: true,
    whenAll: parseRuleTags(condition),
    remove: parseRuleTags(remove)
  }
  const ready = !!onChange && rule.whenAll.length > 0 && rule.remove.length > 0
  const preview = open && duplicates !== null && ready ? applyPromptRules(value, [rule]) : null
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
        {onChange && (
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
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
