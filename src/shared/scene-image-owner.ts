function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

export function validateSceneImageOwnerTargets(targets: unknown): void {
  if (!record(targets)) throw new Error('Invalid scene image targets')
  const positiveInteger = (value: unknown): boolean =>
    typeof value === 'number' && Number.isSafeInteger(value) && value > 0
  if (
    Array.isArray(targets.imageIds) &&
    targets.imageIds.length <= 10000 &&
    targets.imageIds.every(positiveInteger)
  )
    return
  if (
    !('imageIds' in targets) &&
    Array.isArray(targets.covers) &&
    targets.covers.length <= 10000 &&
    targets.covers.every(
      (cover) =>
        record(cover) &&
        positiveInteger(cover.sceneId) &&
        typeof cover.filePath === 'string' &&
        cover.filePath.length > 0 &&
        cover.filePath.length <= 4096
    )
  )
    return
  throw new Error('Invalid scene image targets')
}

/** Change gallery ownership without altering generation metadata or review state. */
export function withSceneImageOwner(payload: string | null, characterId: number): string {
  let image: Record<string, unknown> = {}
  if (payload) {
    try {
      const parsed: unknown = JSON.parse(payload)
      image = record(parsed) ? parsed : { legacyPayload: payload }
    } catch {
      image = { legacyPayload: payload }
    }
  }
  return JSON.stringify({
    ...image,
    nais3: { ...(record(image.nais3) ? image.nais3 : {}), sceneOwnerId: characterId }
  })
}
