import { useState } from 'react'
import {
  CHARACTER_PROMPT_SLOT_KEYS,
  type CharacterPromptSlot
} from '@shared/character-prompt-slots'
import type { MessageId } from '@shared/i18n'
import type { CharacterCard, CharacterCardPatch } from '@shared/types'
import { cn } from '../lib/utils'
import { useT } from '../lib/i18n'
import { PromptEditor } from './prompt-editor'
import { Button } from './ui/button'

const SLOT_LABELS: Record<CharacterPromptSlot, MessageId> = {
  appearance: 'ui.characterAppearanceSlot',
  hair: 'ui.characterHairSlot',
  outfit: 'ui.characterOutfitSlot',
  expression: 'ui.characterExpressionSlot',
  pose: 'ui.characterPoseSlot'
}

interface CharacterPromptEditorProps {
  card: CharacterCard
  model: string
  tokenLimit: number
  onChange: (patch: CharacterCardPatch) => void
}

export function CharacterPromptEditor({
  card,
  model,
  tokenLimit,
  onChange
}: CharacterPromptEditorProps): React.JSX.Element {
  const t = useT()
  const [active, setActive] = useState<CharacterPromptSlot>('appearance')
  const slots = card.promptSlots
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-end">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => {
            if (slots) onChange({ promptSlots: null })
            else {
              setActive('appearance')
              onChange({
                promptSlots: {
                  appearance: card.prompt,
                  hair: '',
                  outfit: '',
                  expression: '',
                  pose: ''
                }
              })
            }
          }}
        >
          {t(slots ? 'ui.characterCombinePromptSlots' : 'ui.characterSplitPromptSlots')}
        </Button>
      </div>
      {slots && (
        <div
          role="group"
          aria-label={t('ui.characterPromptSlots')}
          className="flex flex-wrap gap-1"
        >
          {CHARACTER_PROMPT_SLOT_KEYS.map((slot) => (
            <button
              type="button"
              key={slot}
              aria-pressed={active === slot}
              onClick={() => setActive(slot)}
              className={cn(
                'rounded border border-line px-1.5 py-1 text-[11px]',
                active === slot ? 'bg-accent text-on-accent' : 'text-muted hover:bg-surface-2'
              )}
            >
              {t(SLOT_LABELS[slot])}
            </button>
          ))}
        </div>
      )}
      <PromptEditor
        key={slots ? active : 'flat'}
        className="h-40 max-h-[520px] min-h-20 resize-y bg-surface-2"
        value={slots ? slots[active] : card.prompt}
        tokenModel={model}
        tokenLimit={tokenLimit}
        ariaLabel={t(slots ? SLOT_LABELS[active] : 'ui.characterPrompts')}
        placeholder={slots ? t(SLOT_LABELS[active]) : 'girl, ...'}
        onValueChange={(value) => {
          if (slots) onChange({ promptSlots: { ...slots, [active]: value } })
          else onChange({ prompt: value })
        }}
      />
    </div>
  )
}
