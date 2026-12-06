import { useEffect, useRef, useState } from 'react'
import type { LibraryImage, LibraryStack } from '@shared/types'
import { useT } from '../lib/i18n'
import { useScenesStore } from '../stores/scenes-store'
import { toast } from '../stores/toast-store'
import { useMaskTargetsStore } from '../stores/mask-targets-store'
import { BatchMaskWorkspace } from './batch-mask-workspace'
import { Button } from './ui/button'

const PAGE_SIZE = 100

export function MaskMode(): React.JSX.Element {
  const t = useT()
  const queuedOutfit = useMaskTargetsStore((state) => state.outfit)
  const queuedTargets = useMaskTargetsStore((state) => state.targets)
  const [sourceChoice, setSource] = useState<'scene' | 'library' | 'selected'>()
  const source = sourceChoice ?? (queuedTargets.length ? 'selected' : 'scene')
  const scenes = useScenesStore((state) => state.scenes)
  const presets = useScenesStore((state) => state.presets)
  const activePreset = useScenesStore((state) => state.activePresetId)
  const setPreset = useScenesStore((state) => state.setActivePreset)
  const [stack, setStack] = useState<number | null>(null)
  const [stacks, setStacks] = useState<LibraryStack[]>([])
  const [images, setImages] = useState<LibraryImage[]>([])
  const [total, setTotal] = useState(0)
  const [pending, setPending] = useState(false)
  const [revision, setRevision] = useState(0)
  const inputFiles = useRef<HTMLInputElement>(null)

  useEffect(() => {
    void useScenesStore
      .getState()
      .loadPresets()
      .catch(() => toast(t('ui.localMaskOpenFailed'), 'error'))
  }, [t])

  useEffect(() => {
    if (source !== 'library') return
    let live = true
    setPending(true)
    void window.nais
      .invoke('library:list', { stackId: stack, offset: 0, limit: PAGE_SIZE })
      .then(({ items, stacks: rootStacks, total }) => {
        if (!live) return
        setImages(items)
        if (stack === null) setStacks(rootStacks)
        setTotal(total)
      })
      .catch(() => {
        if (live) toast(t('ui.localMaskOpenFailed'), 'error')
      })
      .finally(() => {
        if (live) setPending(false)
      })
    return () => {
      live = false
    }
  }, [revision, source, stack, t])

  async function loadMore(): Promise<void> {
    setPending(true)
    try {
      const result = await window.nais.invoke('library:list', {
        stackId: stack,
        offset: images.length,
        limit: PAGE_SIZE
      })
      setImages((current) => [
        ...current,
        ...result.items.filter((item) => !current.some((row) => row.id === item.id))
      ])
      setTotal(result.total)
    } catch {
      toast(t('ui.localMaskOpenFailed'), 'error')
    } finally {
      setPending(false)
    }
  }

  async function importImages(files?: File[]): Promise<void> {
    setPending(true)
    try {
      if (files) {
        for (const file of files) {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader()
            reader.onload = () => resolve(String(reader.result).split(',')[1])
            reader.onerror = () => reject(reader.error)
            reader.readAsDataURL(file)
          })
          await window.nais.invoke('library:importImages', {
            stackId: stack,
            images: [{ name: file.name, base64 }]
          })
        }
      } else {
        await window.nais.invoke('library:import', { stackId: stack })
      }
      setSource('library')
      setRevision((value) => value + 1)
    } catch {
      toast(t('ui.localMaskOpenFailed'), 'error')
    } finally {
      setPending(false)
    }
  }

  const targets =
    source === 'scene'
      ? scenes
          .filter((scene) => !!scene.thumbnailPath)
          .map((scene) => ({
            id: scene.id,
            name: scene.name,
            filePath: scene.thumbnailPath,
            assetCode: scene.assetCode,
            thumbnailUrl: scene.thumbnailUrl
          }))
      : source === 'selected'
        ? queuedTargets
        : images

  const controls = (
    <div className="space-y-2">
      <select
        aria-label={t('ui.maskSources')}
        value={source}
        className="w-full rounded border border-line bg-paper px-2 py-1.5 text-[12px]"
        onChange={(event) => {
          if (!pending) setSource(event.target.value as 'scene' | 'library' | 'selected')
        }}
        disabled={pending}
      >
        {queuedTargets.length > 0 && <option value="selected">{t('ui.maskSelectedSource')}</option>}
        <option value="scene">{t('ui.scene')}</option>
        <option value="library">{t('ui.library')}</option>
      </select>
      {source === 'scene' ? (
        <select
          aria-label={t('ui.scene')}
          value={activePreset}
          className="w-full rounded border border-line bg-paper px-2 py-1.5 text-[12px]"
          onChange={(event) => void setPreset(Number(event.target.value))}
        >
          {presets.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.name}
            </option>
          ))}
        </select>
      ) : source === 'library' ? (
        <select
          aria-label={t('ui.library')}
          value={stack ?? ''}
          className="w-full rounded border border-line bg-paper px-2 py-1.5 text-[12px]"
          onChange={(event) => {
            setImages([])
            setStack(event.target.value ? Number(event.target.value) : null)
          }}
          disabled={pending}
        >
          <option value="">{t('ui.maskLibraryRoot')}</option>
          {stacks.map((row) => (
            <option key={row.id} value={row.id}>
              {row.name}
            </option>
          ))}
        </select>
      ) : null}
      <Button
        variant="ghost"
        size="sm"
        disabled={pending}
        onClick={() =>
          window.nais.runtime === 'browser' ? inputFiles.current?.click() : void importImages()
        }
      >
        {t('ui.maskImportImages')}
      </Button>
      <input
        type="file"
        multiple
        accept="image/*"
        hidden
        ref={inputFiles}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          event.target.value = ''
          if (files.length) void importImages(files)
        }}
      />
      {source === 'library' && images.length < total && (
        <Button variant="ghost" size="sm" disabled={pending} onClick={() => void loadMore()}>
          {t('ui.maskLoadMore')}
        </Button>
      )}
    </div>
  )

  return (
    <BatchMaskWorkspace
      key={
        source === 'scene'
          ? 'scene:' + activePreset
          : source === 'selected'
            ? 'selected'
            : 'library:' + stack
      }
      targets={targets}
      outfitHint={source === 'selected' ? queuedOutfit : undefined}
      sourceControls={controls}
    />
  )
}
