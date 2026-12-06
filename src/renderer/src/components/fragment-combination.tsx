import { Link2 } from 'lucide-react'
import { useState } from 'react'
import { buildFragmentCombination } from '@shared/fragment-path'
import { useT } from '../lib/i18n'
import { useFragmentsStore } from '../stores/fragments-store'
import { askText } from '../stores/dialog-store'
import { toast } from '../stores/toast-store'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from './ui/dialog'

export function FragmentCombination(): React.JSX.Element {
  const t = useT()
  const items = useFragmentsStore((state) => state.items)
  const folders = useFragmentsStore((state) => state.folders)
  const saveTagGroup = useFragmentsStore((state) => state.saveTagGroup)
  const [open, setOpen] = useState(false)
  const [ids, setIds] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [variant, setVariant] = useState(false)
  const folderById = new Map(folders.map((folder) => [folder.id, folder.name]))
  const label = (item: (typeof items)[number]): string =>
    (item.folderId == null ? '' : (folderById.get(item.folderId) ?? '') + '/') + item.name
  const filtered = items.filter((item) =>
    (!category || String(item.folderId) === category) &&
    label(item).toLowerCase().includes(query.toLowerCase())
  )
  const combination = buildFragmentCombination(ids, items, folders, variant)

  const save = async (): Promise<void> => {
    const name = (await askText(t('ui.fragmentCombinationName'), ''))?.trim()
    if (!name || !combination) return
    if (/[\/\\<>|*#\r\n]/.test(name)) {
      toast(t('ui.promptTagGroupInvalidName'), 'error')
      return
    }
    setBusy(true)
    try {
      const actual = await saveTagGroup(name, combination, category ? Number(category) : null)
      if (actual) toast(t('ui.promptTagGroupSavedValue', '<' + actual + '>'), 'success')
      setIds([])
      setOpen(false)
    } catch {
      toast(t('ui.promptTagGroupSaveFailed'), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          title={t('ui.fragmentCombination')}
          aria-label={t('ui.fragmentCombination')}
          className="grid size-7 shrink-0 place-items-center rounded text-muted hover:bg-surface-2"
        >
          <Link2 size={14} aria-hidden />
        </button>
      </DialogTrigger>
      <DialogContent className="w-[min(92vw,590px)] max-w-none">
        <DialogTitle>{t('ui.fragmentCombination')}</DialogTitle>
        <input
          aria-label={t('ui.fragmentCombinationFilter')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="rounded border border-line bg-surface-2 px-2 py-1 text-[12px]"
        />
        <div className="flex flex-wrap items-center gap-3 text-[12px]">
          <select
            aria-label={t('ui.fragmentCombinationCategory')}
            className="rounded border border-line bg-surface-2 px-2 py-1"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            <option value="">{t('ui.fragmentCombinationAll')}</option>
            {folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
          </select>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={variant} onChange={(event) => setVariant(event.target.checked)} />
            {t('ui.fragmentCombinationVariants')}
          </label>
        </div>
        <div className="max-h-64 space-y-1 overflow-auto">
          {filtered.map((item) => (
            <label key={item.id} className="flex items-center gap-2 text-[12px]">
              <input
                type="checkbox"
                checked={ids.includes(item.id)}
                onChange={(event) => {
                  const checked = event.target.checked
                  setIds((current) =>
                    checked ? [...current, item.id] : current.filter((id) => id !== item.id)
                  )
                }}
              />
              {label(item)}
            </label>
          ))}
        </div>
        {combination && (
          <div className="whitespace-pre-wrap break-all rounded border border-line p-2 font-mono text-[12px]">
            {combination}
          </div>
        )}
        <Button disabled={!combination || busy} onClick={() => void save()}>
          {t('ui.fragmentCombinationSave')}
        </Button>
      </DialogContent>
    </Dialog>
  )
}
