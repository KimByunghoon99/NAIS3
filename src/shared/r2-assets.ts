export interface R2Destination {
  account: string
  bucket: string
  prefix: string
  publicBase: string
}

export interface R2Credentials {
  accessKeyId: string
  secretAccessKey: string
}

export interface R2AssetResult {
  key: string
  status: 'uploaded' | 'exists' | 'failed'
  publicUrl?: string
}

export const r2DestinationKey = (projectId: string | null): string =>
  'studio_r2_destination:' + (projectId ?? 'default')

export function readR2Destination(raw: unknown): R2Destination | null {
  if (!raw || typeof raw !== 'object') return null
  const values = raw as Partial<R2Destination>
  if (
    typeof values.account !== 'string' ||
    typeof values.bucket !== 'string' ||
    typeof values.prefix !== 'string' ||
    typeof values.publicBase !== 'string'
  )
    return null
  const account = values.account.trim().toLowerCase()
  const bucket = values.bucket.trim()
  const prefix = values.prefix.trim().replace(/^\/+|\/+$/g, '')
  let publicBase = values.publicBase.trim().replace(/\/+$/g, '')
  if (!/^[0-9a-f]{32}$/.test(account) || !/^[a-z0-9](?:[a-z0-9-]{1,61})[a-z0-9]$/.test(bucket))
    return null
  if (
    prefix.length > 512 ||
    (prefix && prefix.split('/').some((part) => !/^[A-Za-z0-9_-]+$/.test(part)))
  )
    return null
  if (publicBase) {
    try {
      const url = new URL(publicBase)
      if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
        return null
      publicBase = url.href.replace(/\/+$/g, '')
    } catch {
      return null
    }
  }
  return { account, bucket, prefix, publicBase }
}

export function r2ObjectKey(destination: R2Destination, fileName: string): string {
  return destination.prefix ? destination.prefix + '/' + fileName : fileName
}

export function r2PublicUrl(destination: R2Destination, key: string): string | undefined {
  if (!destination.publicBase) return undefined
  return destination.publicBase + '/' + key.split('/').map(encodeURIComponent).join('/')
}
