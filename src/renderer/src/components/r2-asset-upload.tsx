import { CloudUpload } from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  readR2Destination,
  r2DestinationKey,
  r2ObjectKey,
  type R2AssetResult,
  type R2Destination
} from '@shared/r2-assets'
import { sceneAssetFileNames } from '@shared/scene-assets'
import { sceneOwnerFilter } from '../stores/scenes-store'
import type { Scene } from '@shared/types'
import { useT } from '../lib/i18n'
import { useProjectsStore } from '../stores/projects-store'
import { toast } from '../stores/toast-store'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from './ui/dialog'

const EMPTY_DESTINATION: R2Destination = { account: '', bucket: '', prefix: '', publicBase: '' }

export function R2AssetUpload({ scene }: { scene: Scene }): React.JSX.Element {
  const t = useT()
  const project = useProjectsStore((state) => state.activeId)
  const settingKey = r2DestinationKey(project)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [destination, setDestination] = useState<R2Destination>(EMPTY_DESTINATION)
  const [access, setAccess] = useState('')
  const [secret, setSecret] = useState('')
  const [remember, setRemember] = useState(false)
  const [available, setAvailable] = useState(false)
  const [results, setResults] = useState<R2AssetResult[]>([])
  const picks = scene.favoriteCount ?? (scene.hasFavorite ? 1 : 0)
  const names = sceneAssetFileNames(scene.assetCode, picks)
  const valid = readR2Destination(destination)
  const account = valid?.account
  const ready =
    !!valid &&
    !!names?.length &&
    ((access.trim() && secret.trim()) || (!access && !secret && available))

  useEffect(() => {
    if (!open) return
    let current = true
    void window.nais
      .invoke('settings:get', { key: settingKey })
      .then(({ value }) => {
        if (current)
          setDestination(
            value ? (readR2Destination(JSON.parse(value)) ?? EMPTY_DESTINATION) : EMPTY_DESTINATION
          )
      })
      .catch(() => {
        if (current) toast(t('ui.r2UploadFailed'), 'error')
      })
    return () => {
      current = false
    }
  }, [open, settingKey, t])

  useEffect(() => {
    if (!open || !account) return
    let current = true
    void window.nais
      .invoke('r2:sessionStatus', { account })
      .then(({ available: found }) => {
        if (current) {
          setAvailable(found)
          setRemember(found)
        }
      })
      .catch(() => {
        if (current) setAvailable(false)
      })
    return () => {
      current = false
    }
  }, [open, account])

  const upload = async (): Promise<void> => {
    if (!valid || !ready) return
    setBusy(true)
    setResults([])
    try {
      await window.nais.invoke('settings:set', { key: settingKey, value: JSON.stringify(valid) })
      const result = await window.nais.invoke('r2:uploadSceneAssets', {
        sceneId: scene.id,
        ...sceneOwnerFilter(),
        destination: valid,
        ...(access && secret
          ? { credentials: { accessKeyId: access, secretAccessKey: secret } }
          : {}),
        rememberSession: remember
      })
      setResults(result.results)
      if (result.error) toast(t('ui.r2UploadFailed'), 'error')
      setAccess('')
      setSecret('')
      if (remember) {
        const status = await window.nais.invoke('r2:sessionStatus', { account: valid.account })
        setAvailable(status.available)
      } else setAvailable(false)
    } catch {
      toast(t('ui.r2UploadFailed'), 'error')
    } finally {
      setBusy(false)
    }
  }

  const field = (key: keyof R2Destination, label: string, example?: string): React.JSX.Element => (
    <label className="block space-y-1">
      <span>{label}</span>
      <input
        autoComplete="off"
        disabled={busy}
        placeholder={example}
        className="w-full rounded border border-line bg-surface-2 px-2 py-1"
        value={destination[key]}
        onChange={(event) => setDestination((state) => ({ ...state, [key]: event.target.value }))}
      />
    </label>
  )

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) {
          setOpen(next)
          if (!next) {
            setAccess('')
            setSecret('')
            setAvailable(false)
          }
        }
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost" disabled={!names?.length} className="gap-1">
          <CloudUpload size={14} aria-hidden /> {t('ui.r2UploadTitle')}
        </Button>
      </DialogTrigger>
      <DialogContent className="w-[min(92vw,570px)] max-w-none max-h-[90vh] overflow-auto">
        <DialogTitle>{t('ui.r2UploadTitle')}</DialogTitle>
        <div className="space-y-2 text-[12px]">
          <div className="grid gap-2 sm:grid-cols-2">
            {field('account', t('ui.r2Account'))}
            {field('bucket', t('ui.r2Bucket'))}
            {field('prefix', t('ui.r2Prefix'), 'WORK/C01/N1')}
            {field('publicBase', t('ui.r2PublicBase'), 'https://images.example.com')}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block space-y-1">
              <span>{t('ui.r2AccessKey')}</span>
              <input
                type="password"
                autoComplete="off"
                disabled={busy}
                value={access}
                className="w-full rounded border border-line bg-surface-2 px-2 py-1"
                onChange={(event) => setAccess(event.target.value)}
              />
            </label>
            <label className="block space-y-1">
              <span>{t('ui.r2SecretKey')}</span>
              <input
                type="password"
                autoComplete="off"
                disabled={busy}
                value={secret}
                className="w-full rounded border border-line bg-surface-2 px-2 py-1"
                onChange={(event) => setSecret(event.target.value)}
              />
            </label>
          </div>
          <label className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={remember}
              disabled={busy}
              onChange={(event) => setRemember(event.target.checked)}
            />
            {t('ui.r2RememberSession')}
          </label>
          {available && <p className="text-muted">{t('ui.r2CredentialsAvailable')}</p>}
          {valid && names && (
            <ul className="max-h-24 overflow-auto rounded border border-line px-2 py-1 font-mono">
              {names.map((name) => (
                <li key={name}>
                  {valid.bucket}/{r2ObjectKey(valid, name)}
                </li>
              ))}
            </ul>
          )}
          <p className="text-muted">{t('ui.r2NoOverwrite')}</p>
          <Button disabled={!ready || busy} onClick={() => void upload()}>
            {t(busy ? 'ui.r2Uploading' : 'ui.r2UploadTitle')}
          </Button>
          {results.length > 0 && (
            <ul className="max-h-40 space-y-1 overflow-auto border-t border-line pt-2">
              {results.map((item) => (
                <li key={item.key} className="break-all">
                  {item.key} ·{' '}
                  {t(
                    item.status === 'uploaded'
                      ? 'ui.r2Done'
                      : item.status === 'exists'
                        ? 'ui.r2Exists'
                        : 'ui.r2Failed'
                  )}
                  {item.publicUrl && (
                    <input
                      aria-label={t('ui.r2PublicBase')}
                      readOnly
                      value={item.publicUrl}
                      className="ml-1 w-full rounded border border-line bg-surface-2 p-1"
                      onFocus={(event) => event.target.select()}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
