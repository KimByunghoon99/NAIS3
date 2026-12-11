import { useEffect, useState } from 'react'
import {
  automaticScene,
  composeOutfit,
  convertOutfitProfile,
  emptyOutfitTags,
  emptyOutfits,
  FRAMINGS,
  OUTFIT_CATEGORIES,
  outfitCategory,
  type OutfitCategory,
  parseOutfitBundle,
  SITUATIONS,
  SLOT_DEFAULTS,
  type Framing,
  type OutfitBundle,
  type OutfitProfile,
  type OutfitScene,
  type OutfitTags,
  type SlotOverride
} from '@shared/character-outfits'
import { applySceneRequest } from '@shared/scene-request'
import { useGenerationStore } from '../stores/generation-store'
import type { Scene } from '@shared/types'
import type { PromptRule, PromptRuleScope } from '@shared/custom/prompt-rules'
import { useT } from '../lib/i18n'
import { useCharactersStore } from '../stores/characters-store'
import { useScenesStore } from '../stores/scenes-store'
import { loadOutfits, saveOutfits } from '../stores/outfits-store'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog'

const field = 'min-w-0 rounded-md border border-line bg-paper px-2 py-1 text-ink'
const group = 'space-y-2 rounded-md border border-line bg-surface-2 p-3'
const states = ['autoIncluded', 'autoExcluded', 'keep', 'exclude', 'replace'] as const
const newId = (): string => crypto.randomUUID()

export function CharacterOutfitsDialog({
  onClose,
  initialCharacterId
}: {
  onClose: () => void
  initialCharacterId?: number
}): React.JSX.Element {
  const t = useT()
  const baseRequest = useGenerationStore((state) => state.request)
  const characters = useCharactersStore((state) => state.items)
  const presets = useScenesStore((state) => state.presets)
  const activePresetId = useScenesStore((state) => state.activePresetId)
  const initialScene = useScenesStore((state) => state.selectedId)
  const [bundle, setBundle] = useState<OutfitBundle>(emptyOutfits)
  const [ready, setReady] = useState(false)
  const [status, setStatus] = useState('')
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [characterId, setCharacterId] = useState(initialCharacterId ?? 0)
  const [scenePresetId, setScenePresetId] = useState(activePresetId)
  const [scenes, setScenes] = useState<Scene[]>([])
  const [sceneId, setSceneId] = useState(initialScene ?? 0)
  const [editingPreset, setEditingPreset] = useState('')
  const character = characters.find((item) => item.id === characterId) ?? characters[0]
  const scene =
    initialCharacterId === undefined
      ? (scenes.find((item) => item.id === sceneId) ?? scenes[0])
      : undefined
  const profile = character && bundle.characters[character.id]
  const sceneSettings = (scene && bundle.scenes[scene.id]) ?? automaticScene
  const preset = profile?.presets.find((item) => item.id === editingPreset) ?? profile?.presets[0]
  const assignedOutfit = bundle.sharedOutfits?.find(({ id }) => id === sceneSettings.sharedOutfitId)
  const preview =
    profile &&
    composeOutfit(profile, sceneSettings, scene?.id ?? 0, scene?.prompt ?? '', assignedOutfit)
  const sceneRequest = scene
    ? applySceneRequest(
        {
          ...baseRequest,
          outfitRequest: {
            profiles: [],
            scenes: bundle.scenes,
            sharedOutfits: bundle.sharedOutfits
          }
        },
        scene
      )
    : baseRequest
  const overrides = scene && profile?.sceneOverrides[scene.id]

  useEffect(() => {
    let current = true
    void loadOutfits()
      .then((stored) => {
        if (current) {
          const initial = useCharactersStore
            .getState()
            .items.find((item) => item.id === initialCharacterId)
          if (initial && !stored.characters[initial.id]) {
            setBundle({
              ...stored,
              characters: { ...stored.characters, [initial.id]: convertOutfitProfile(initial) }
            })
            setDirty(true)
          } else setBundle(stored)
          setReady(true)
        }
      })
      .catch(() => {
        if (current) setStatus('error')
      })
    return () => {
      current = false
    }
  }, [initialCharacterId])

  useEffect(() => {
    let current = true
    if (initialCharacterId !== undefined) return
    setScenes([])
    void window.nais
      .invoke('scenes:list', { presetId: scenePresetId })
      .then(({ items }) => {
        if (current) setScenes(items)
      })
      .catch(() => {
        if (current) setStatus('error')
      })
    return () => {
      current = false
    }
  }, [initialCharacterId, scenePresetId])

  function change(next: OutfitBundle): void {
    setBundle(next)
    setDirty(true)
    setStatus('')
  }

  function setProfile(next: OutfitProfile): void {
    if (!character) return
    change({ ...bundle, characters: { ...bundle.characters, [character.id]: next } })
  }

  function setScene(next: OutfitScene): void {
    if (!scene) return
    change({ ...bundle, scenes: { ...bundle.scenes, [scene.id]: next } })
  }

  function setOverrides(next: NonNullable<typeof overrides>): void {
    if (!scene || !profile) return
    setProfile({ ...profile, sceneOverrides: { ...profile.sceneOverrides, [scene.id]: next } })
  }

  function overrideSlot(id: string, value?: SlotOverride): void {
    const slots = { ...overrides?.slots }
    if (value) slots[id] = value
    else delete slots[id]
    setOverrides({ ...overrides, slots })
  }

  async function persist(): Promise<void> {
    setSaving(true)
    try {
      await saveOutfits(bundle)
      setDirty(false)
      setStatus('saved')
    } catch {
      setStatus('error')
    } finally {
      setSaving(false)
    }
  }

  function close(): void {
    if (!saving && (!dirty || window.confirm(t('ui.outfitDiscard')))) onClose()
  }

  function exportJson(): void {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' })
    )
    const link = document.createElement('a')
    link.href = url
    link.download = 'nais3-outfits.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  async function importJson(file: File): Promise<void> {
    try {
      if (file.size > 16 * 1024 * 1024) throw new Error('Too large')
      const incoming = parseOutfitBundle(JSON.parse(await file.text()))
      const known = new Set(characters.map(({ id }) => String(id)))
      if (Object.keys(incoming.characters).some((key) => !known.has(key)))
        throw new Error('Unknown character')
      if (!window.confirm(t('ui.outfitImportConfirm'))) return
      change({
        version: 1,
        characters: { ...bundle.characters, ...incoming.characters },
        scenes: { ...bundle.scenes, ...incoming.scenes },
        sharedOutfits: [
          ...new Map(
            [...(bundle.sharedOutfits ?? []), ...(incoming.sharedOutfits ?? [])].map((preset) => [
              preset.id,
              preset
            ])
          ).values()
        ]
      })
    } catch {
      setStatus('error')
    }
  }

  const slotLabel = (id: string, name: string): string => {
    const builtin = SLOT_DEFAULTS.find(([slot]) => id === slot)?.[0]
    return name || (builtin ? t(`ui.outfitSlot.${builtin}`) : t('ui.outfitSlotNew'))
  }
  const presetLabel = (id: string, name: string): string => {
    const builtin = SITUATIONS.find((item) => item === id)
    return name || (builtin ? t(`ui.outfitSituation.${builtin}`) : t('ui.outfitPresetNew'))
  }
  const frameLabel = (value: Framing | 'auto'): string => t(`ui.outfitFrame.${value}`)

  function deleteSlot(id: string): void {
    if (!profile || !window.confirm(t('ui.outfitDeleteSlot'))) return
    function without<T>(values: Record<string, T>): Record<string, T> {
      const next = { ...values }
      delete next[id]
      return next
    }
    setProfile({
      ...profile,
      slots: profile.slots.filter((slot) => slot.id !== id),
      presets: profile.presets.map((item) => ({ ...item, slots: without(item.slots) })),
      sceneOverrides: Object.fromEntries(
        Object.entries(profile.sceneOverrides).map(([key, item]) => [
          key,
          { ...item, slots: without(item.slots) }
        ])
      )
    })
  }

  function updateRule(scope: PromptRuleScope, rule: PromptRule, remove = false): void {
    if (!profile) return
    const rows = profile.rules[scope]
    const updated = rows.some((item) => item.id === rule.id)
      ? rows.flatMap((item) => (item.id === rule.id ? (remove ? [] : [rule]) : [item]))
      : [...rows, rule]
    setProfile({ ...profile, rules: { ...profile.rules, [scope]: updated } })
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent className="max-h-[90vh] max-w-6xl overflow-y-auto p-4 text-sm">
        <DialogTitle>{t('ui.outfitsTitle')}</DialogTitle>
        <DialogDescription>{t('ui.outfitsHelp')}</DialogDescription>
        <fieldset disabled={!ready || saving} className="mt-3 space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="grid gap-1">
              {t('ui.outfitCharacter')}
              <select
                className={field}
                disabled={initialCharacterId !== undefined}
                value={character?.id ?? ''}
                onChange={(e) => {
                  setCharacterId(Number(e.target.value))
                  setEditingPreset('')
                }}
              >
                {!characters.length && <option value="">{t('ui.outfitNoCharacters')}</option>}
                {characters.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            {initialCharacterId === undefined && (
              <>
                <label className="grid gap-1">
                  {t('ui.outfitSceneSet')}
                  <select
                    className={field}
                    value={scenePresetId}
                    onChange={(e) => {
                      setScenePresetId(Number(e.target.value))
                      setSceneId(0)
                    }}
                  >
                    {presets.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1">
                  {t('ui.outfitScene')}
                  <select
                    className={field}
                    value={scene?.id ?? ''}
                    onChange={(e) => setSceneId(Number(e.target.value))}
                  >
                    {!scenes.length && <option value="">{t('ui.outfitNoScenes')}</option>}
                    {scenes.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            <Button
              size="sm"
              disabled={!character || !!profile}
              onClick={() => {
                if (character) setProfile(convertOutfitProfile(character))
              }}
            >
              {t('ui.outfitConvert')}
            </Button>
            {profile && character && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  if (!window.confirm(t('ui.outfitRemoveConfirm'))) return
                  const profiles = { ...bundle.characters }
                  delete profiles[character.id]
                  change({ ...bundle, characters: profiles })
                }}
              >
                {t('ui.outfitRemoveProfile')}
              </Button>
            )}
          </div>
          {scene && (
            <div className={group}>
              <div className="font-medium">
                {t('ui.outfitSharedScene')} ·{' '}
                {t(`ui.outfitMode.${sceneSettings.outfitMode ?? 'auto'}`)}
              </div>
              <div className="flex flex-wrap gap-3">
                <label className="grid gap-1">
                  {t('ui.outfitFraming')}
                  <select
                    className={field}
                    value={sceneSettings.framing}
                    onChange={(e) =>
                      setScene({
                        ...sceneSettings,
                        framing: e.target.value as OutfitScene['framing']
                      })
                    }
                  >
                    {(['auto', ...FRAMINGS] as const).map((item) => (
                      <option key={item} value={item}>
                        {frameLabel(item)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1">
                  {t('ui.outfitSituation')}
                  <select
                    className={field}
                    value={sceneSettings.situation}
                    onChange={(e) =>
                      setScene({
                        ...sceneSettings,
                        situation: e.target.value as OutfitScene['situation']
                      })
                    }
                  >
                    {SITUATIONS.map((item) => (
                      <option key={item} value={item}>
                        {presetLabel(item, '')}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          )}
          {profile && preset && preview && (
            <div className="grid items-start gap-3 lg:grid-cols-2">
              <div className="space-y-3">
                <section className={group}>
                  <h3 className="font-medium">{t('ui.outfitFixed')}</h3>
                  <TagFields
                    value={profile.fixed}
                    onChange={(fixed) => setProfile({ ...profile, fixed })}
                  />
                </section>
                <section className={group}>
                  <h3 className="font-medium">{t('ui.outfitPreset')}</h3>
                  <div className="flex flex-wrap gap-2">
                    <select
                      className={field}
                      aria-label={t('ui.outfitPreset')}
                      value={preset.id}
                      onChange={(e) => setEditingPreset(e.target.value)}
                    >
                      {profile.presets.map((item) => (
                        <option key={item.id} value={item.id}>
                          {presetLabel(item.id, item.name)}
                        </option>
                      ))}
                    </select>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        const id = newId()
                        setProfile({
                          ...profile,
                          presets: [...profile.presets, { id, name: '', slots: {} }]
                        })
                        setEditingPreset(id)
                      }}
                    >
                      {t('ui.outfitAddPreset')}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={preset.id === profile.defaultPresetId}
                      onClick={() => setProfile({ ...profile, defaultPresetId: preset.id })}
                    >
                      {t('ui.outfitSetDefault')}
                    </Button>
                    {!SITUATIONS.some((item) => item === preset.id) &&
                      preset.id !== profile.defaultPresetId && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            if (!window.confirm(t('ui.outfitDeletePreset'))) return
                            const sceneOverrides = Object.fromEntries(
                              Object.entries(profile.sceneOverrides).map(([key, row]) => [
                                key,
                                row.presetId === preset.id ? { slots: row.slots } : row
                              ])
                            )
                            setProfile({
                              ...profile,
                              presets: profile.presets.filter((item) => item.id !== preset.id),
                              sceneOverrides
                            })
                            setEditingPreset('')
                          }}
                        >
                          {t('ui.delete')}
                        </Button>
                      )}
                  </div>
                  <label className="grid gap-1">
                    {t('ui.outfitPresetName')}
                    <input
                      className={field}
                      maxLength={120}
                      value={preset.name}
                      placeholder={presetLabel(preset.id, '')}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          presets: profile.presets.map((item) =>
                            item.id === preset.id ? { ...item, name: e.target.value } : item
                          )
                        })
                      }
                    />
                  </label>
                  {profile.slots.map((slot) => (
                    <fieldset
                      key={slot.id}
                      className="min-w-0 space-y-2 rounded border border-line p-2"
                    >
                      <legend className="px-1">{slotLabel(slot.id, slot.name)}</legend>
                      <div className="flex flex-wrap items-end gap-2">
                        <label className="grid gap-1">
                          {t('ui.outfitSlotName')}
                          <input
                            className={field}
                            maxLength={120}
                            value={slot.name}
                            placeholder={slotLabel(slot.id, '')}
                            onChange={(e) =>
                              setProfile({
                                ...profile,
                                slots: profile.slots.map((item) =>
                                  item.id === slot.id ? { ...item, name: e.target.value } : item
                                )
                              })
                            }
                          />
                        </label>
                        <label className="grid gap-1">
                          {t('ui.outfitCategory')}
                          <select
                            className={field}
                            value={outfitCategory(slot)}
                            onChange={(e) =>
                              setProfile({
                                ...profile,
                                slots: profile.slots.map((item) =>
                                  item.id === slot.id
                                    ? { ...item, category: e.target.value as OutfitCategory }
                                    : item
                                )
                              })
                            }
                          >
                            {OUTFIT_CATEGORIES.map((category) => (
                              <option key={category} value={category}>
                                {t(`ui.outfitCategory.${category}`)}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="grid gap-1">
                          {t('ui.outfitVisibleFrom')}
                          <select
                            className={field}
                            value={slot.visibleFrom}
                            onChange={(e) =>
                              setProfile({
                                ...profile,
                                slots: profile.slots.map((item) =>
                                  item.id === slot.id
                                    ? { ...item, visibleFrom: e.target.value as Framing }
                                    : item
                                )
                              })
                            }
                          >
                            {FRAMINGS.map((item) => (
                              <option key={item} value={item}>
                                {frameLabel(item)}
                              </option>
                            ))}
                          </select>
                        </label>
                        <Button size="sm" variant="ghost" onClick={() => deleteSlot(slot.id)}>
                          {t('ui.delete')}
                        </Button>
                      </div>
                      <TagFields
                        value={preset.slots[slot.id] ?? emptyOutfitTags}
                        onChange={(tags) =>
                          setProfile({
                            ...profile,
                            presets: profile.presets.map((item) =>
                              item.id === preset.id
                                ? { ...item, slots: { ...item.slots, [slot.id]: tags } }
                                : item
                            )
                          })
                        }
                      />
                    </fieldset>
                  ))}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      setProfile({
                        ...profile,
                        slots: [...profile.slots, { id: newId(), name: '', visibleFrom: 'full' }]
                      })
                    }
                  >
                    {t('ui.outfitAddSlot')}
                  </Button>
                </section>
              </div>
              <div className="space-y-3">
                <section className={group}>
                  <h3 className="font-medium">{t('ui.outfitSceneOverride')}</h3>
                  <div className="text-muted">
                    {frameLabel(preview.framing)} ·{' '}
                    {preview.preset && presetLabel(preview.preset.id, preview.preset.name)}
                  </div>
                  <label className="grid gap-1">
                    {t('ui.outfitPreset')}
                    <select
                      className={field}
                      disabled={!scene || !!assignedOutfit}
                      value={assignedOutfit ? '' : (overrides?.presetId ?? '')}
                      onChange={(e) =>
                        setOverrides({
                          slots: overrides?.slots ?? {},
                          presetId: e.target.value || undefined
                        })
                      }
                    >
                      <option value="">{t('ui.outfitFollowScene')}</option>
                      {profile.presets.map((item) => (
                        <option key={item.id} value={item.id}>
                          {presetLabel(item.id, item.name)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {preview.rows.map(({ slot, tags, state, included }) => (
                    <div key={slot.id} className="space-y-1 border-t border-line pt-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            disabled={!scene || !!assignedOutfit || state === 'sceneExcluded'}
                            checked={included}
                            onChange={(e) =>
                              overrideSlot(slot.id, {
                                action: e.target.checked ? 'keep' : 'exclude'
                              })
                            }
                          />
                          {slotLabel(slot.id, slot.name)}
                        </label>
                        <span className={included ? 'font-medium text-accent-ink' : 'text-muted'}>
                          {t(`ui.outfitState.${state}`)}
                        </span>
                        <select
                          className={field}
                          aria-label={`${slotLabel(slot.id, slot.name)} · ${t('ui.outfitSceneOverride')}`}
                          disabled={!scene || !!assignedOutfit || state === 'sceneExcluded'}
                          value={overrides?.slots[slot.id]?.action ?? 'auto'}
                          onChange={(e) => {
                            const value = e.target.value
                            if (value === 'auto') overrideSlot(slot.id)
                            if (value === 'keep' || value === 'exclude')
                              overrideSlot(slot.id, { action: value })
                            if (value === 'replace')
                              overrideSlot(slot.id, { action: value, tags: { ...tags } })
                          }}
                        >
                          <option value="auto">{t('ui.outfitFrame.auto')}</option>
                          {states.slice(2).map((item) => (
                            <option key={item} value={item}>
                              {t(`ui.outfitState.${item}`)}
                            </option>
                          ))}
                        </select>
                      </div>
                      {(state === 'autoExcluded' || state === 'sceneExcluded') && (
                        <div className="break-words text-xs text-muted">
                          {state === 'sceneExcluded' ? (
                            t(`ui.outfitModeHelp.${sceneSettings.outfitMode ?? 'auto'}`)
                          ) : (
                            <>
                              {t('ui.outfitOutOfFrame')} · {frameLabel(slot.visibleFrom)}
                            </>
                          )}
                          {tags.positive && <div>+ {tags.positive}</div>}
                          {tags.negative && <div>− {tags.negative}</div>}
                        </div>
                      )}
                      {state === 'replace' && (
                        <TagFields
                          value={tags}
                          onChange={(next) =>
                            overrideSlot(slot.id, { action: 'replace', tags: next })
                          }
                        />
                      )}
                    </div>
                  ))}
                </section>
                <section className={group}>
                  <h3 className="font-medium">{t('ui.outfitPreview')}</h3>
                  <details>
                    <summary className="cursor-pointer">{t('ui.outfitBasePreview')}</summary>
                    <TagFields
                      value={{
                        positive: sceneRequest.prompt,
                        negative: sceneRequest.negativePrompt
                      }}
                    />
                  </details>
                  <TagFields
                    value={{ positive: preview.positive.prompt, negative: preview.negative.prompt }}
                  />
                  {[...preview.positive.removed, ...preview.negative.removed].length > 0 && (
                    <p className="break-words text-muted">
                      {t('ui.outfitRuleRemoved')} ·{' '}
                      {[...preview.positive.removed, ...preview.negative.removed].join(', ')}
                    </p>
                  )}
                  {[preview.issues, preview.negativeIssues]
                    .filter((item) => item && (item.duplicates.length || item.conflicts.length))
                    .map((item, index) => (
                      <p className="break-words text-danger-ink" key={index}>
                        {t('ui.outfitConflicts')} ·{' '}
                        {item?.duplicates
                          .concat(item.conflicts.map((items) => items.join(' / ')))
                          .join(', ')}
                      </p>
                    ))}
                </section>
                <details className={group}>
                  <summary className="cursor-pointer font-medium">{t('ui.outfitRules')}</summary>
                  {(['positive', 'negative'] as const).map((scope) => (
                    <section key={scope} className="space-y-2">
                      <h4>{t(`ui.outfit.${scope}`)}</h4>
                      {profile.rules[scope].map((rule) => (
                        <div key={rule.id} className="grid gap-1 border-t border-line pt-2">
                          <label className="flex gap-2">
                            <input
                              type="checkbox"
                              checked={rule.enabled}
                              onChange={(e) =>
                                updateRule(scope, { ...rule, enabled: e.target.checked })
                              }
                            />
                            {t('ui.outfitRuleEnabled')}
                          </label>
                          <label className="grid gap-1">
                            {t('ui.outfitRuleWhen')}
                            <input
                              className={field}
                              value={rule.whenAll.join(',')}
                              onChange={(e) =>
                                updateRule(scope, { ...rule, whenAll: e.target.value.split(',') })
                              }
                            />
                          </label>
                          <label className="grid gap-1">
                            {t('ui.outfitRuleRemove')}
                            <input
                              className={field}
                              value={rule.remove.join(',')}
                              onChange={(e) =>
                                updateRule(scope, { ...rule, remove: e.target.value.split(',') })
                              }
                            />
                          </label>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => updateRule(scope, rule, true)}
                          >
                            {t('ui.delete')}
                          </Button>
                        </div>
                      ))}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          updateRule(scope, {
                            id: newId(),
                            enabled: true,
                            whenAll: [],
                            remove: []
                          })
                        }
                      >
                        {t('ui.outfitRuleAdd')}
                      </Button>
                    </section>
                  ))}
                </details>
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex h-7 cursor-pointer items-center rounded-md px-2.5 text-muted hover:bg-surface-2 focus-within:ring-2 focus-within:ring-accent">
              {t('ui.outfitImport')}
              <input
                className="sr-only"
                type="file"
                accept=".json,application/json"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void importJson(file)
                  e.target.value = ''
                }}
              />
            </label>
            <Button size="sm" variant="ghost" onClick={exportJson}>
              {t('ui.outfitExport')}
            </Button>
            <Button size="sm" disabled={!dirty} onClick={() => void persist()}>
              {t('ui.saveChanges')}
            </Button>
          </div>
        </fieldset>
        <p role="status" className={status === 'error' ? 'text-danger-ink' : 'text-muted'}>
          {status === 'error' ? t('ui.outfitError') : status === 'saved' ? t('ui.outfitSaved') : ''}
        </p>
      </DialogContent>
    </Dialog>
  )
}

function TagFields({
  value,
  onChange
}: {
  value: OutfitTags
  onChange?: (value: OutfitTags) => void
}): React.JSX.Element {
  const t = useT()
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {(['positive', 'negative'] as const).map((key) => (
        <label key={key} className="grid gap-1">
          {t(`ui.outfit.${key}`)}
          <textarea
            className={field}
            rows={2}
            readOnly={!onChange}
            spellCheck={false}
            value={value[key]}
            onChange={(e) => onChange?.({ ...value, [key]: e.target.value })}
          />
        </label>
      ))}
    </div>
  )
}
