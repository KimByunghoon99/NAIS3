import type { Fragment, ListFolder } from './types'

/** Fragment references are case-insensitive and permit whitespace around path separators. */
export function normalizeFragmentPath(path: string): string {
  return path
    .trim()
    .toLowerCase()
    .replace(/\s*\/\s*/g, '/')
}

/** Use references rather than a text snapshot, so edits to a source fragment update its combinations. */
export function buildFragmentCombination(
  ids: readonly number[],
  items: readonly Fragment[],
  folders: readonly ListFolder[],
  variant = false
): string | null {
  const byId = new Map(items.map((item) => [item.id, item]))
  const byFolder = new Map(folders.map((folder) => [folder.id, folder.name]))
  const refs = new Set<string>()
  for (const id of ids) {
    const item = byId.get(id)
    if (!item) continue
    const folder = item.folderId == null ? null : byFolder.get(item.folderId)
    const path = (folder ? folder + '/' : '') + item.name
    if (!path.trim() || /^[*]/.test(path.trim()) || /[<>|\r\n]/.test(path)) return null
    refs.add(normalizeFragmentPath(path))
  }
  return refs.size >= 2 ? [...refs].map((ref) => '<' + ref + '>').join(variant ? '\n' : ', ') : null
}
