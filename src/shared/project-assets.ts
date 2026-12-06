import type { ProjectOutfit } from './custom/project-bundle'
import { DEFAULT_ASSET_TARGET, sceneAssetFileNames, sceneNameAssetCode } from './scene-assets'
import type { Scene } from './types'

export type ArtifactState = 'ready' | 'missing' | 'unknown'
export type MaskState = 'ready' | 'missing' | 'unknown' | 'optional'

export interface ProjectArtifact {
  name: string
  r2Path: string
  local: ArtifactState
  mask: MaskState
  sourcePath?: string
  conflict?: boolean
}

export interface ProjectAuditScene {
  id: number
  presetId: number
  name: string
  thumbnailUrl: string
  imageCount: number
  pickedCount: number
  target: number
  maskRequired: boolean
  files: ProjectArtifact[]
}

export interface ProjectAuditOutfit {
  outfit: ProjectOutfit
  scenes: ProjectAuditScene[]
}

export function planProjectOutfit(
  outfit: ProjectOutfit,
  scenesByPreset: ReadonlyMap<number, Scene[]>
): ProjectAuditOutfit {
  const count = new Map<string, number>()
  const scenes = outfit.scenePresetIds
    .flatMap((id) => scenesByPreset.get(id) ?? [])
    .map((scene) => {
      const target = scene.assetTarget ?? DEFAULT_ASSET_TARGET
      const maskRequired =
        outfit.maskOverrides?.[scene.presetId + ':' + scene.id] ?? outfit.maskRequired
      const pickedCount = scene.favoriteCount ?? Number(scene.hasFavorite)
      const files = (
        sceneAssetFileNames(
          scene.assetCode ?? sceneNameAssetCode(scene.name),
          Math.max(target, pickedCount)
        ) ?? []
      ).map((name): ProjectArtifact => {
        const r2Path = (outfit.r2Folder ?? outfit.code) + '/' + name
        const key = name.toLowerCase()
        count.set(key, (count.get(key) ?? 0) + 1)
        return { name, r2Path, local: 'unknown', mask: maskRequired ? 'missing' : 'optional' }
      })
      return {
        id: scene.id,
        presetId: scene.presetId,
        name: scene.name,
        thumbnailUrl: scene.thumbnailUrl,
        imageCount: scene.imageCount,
        pickedCount,
        target,
        files,
        maskRequired
      }
    })
  for (const scene of scenes) {
    for (const file of scene.files) {
      if ((count.get(file.name.toLowerCase()) ?? 0) > 1) file.conflict = true
    }
  }
  return { outfit, scenes }
}

export function markProjectR2Conflicts(outfits: ProjectAuditOutfit[]): void {
  const known = new Map<string, ProjectArtifact>()
  for (const outfit of outfits) {
    for (const scene of outfit.scenes) {
      for (const file of scene.files) {
        const existing = known.get(file.r2Path)
        if (existing) {
          existing.conflict = true
          file.conflict = true
        } else known.set(file.r2Path, file)
      }
    }
  }
}
