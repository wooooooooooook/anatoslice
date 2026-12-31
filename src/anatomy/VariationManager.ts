import * as THREE from 'three';
import { doesBoxIntersectSlice } from '../slicing/PlaneFrames.ts';
import type {
  AnatomyEntry,
  AtlasModule,
  SliceAxis,
  VariationGroupSpec,
  VariationOptionSpec,
} from './types.ts';
import { VARIATION_GROUP_BY_ID, VARIATION_GROUPS } from './variations.ts';

export interface ResolvedVariations {
  activeEntries: AnatomyEntry[];
  variantEntries: AnatomyEntry[];
  suppressedIds: Set<string>;
  ghostEntries: AnatomyEntry[];
}

export class VariationManager {
  public readonly groups: VariationGroupSpec[] = VARIATION_GROUPS;
  public ghostEnabled = true;

  private activeOptions = new Map<string, string>(); // groupId -> optionId
  private hostIndex = new Map<string, VariationGroupSpec[]>();
  private variantOwnerIndex = new Map<string, { group: VariationGroupSpec; option: VariationOptionSpec }>();
  private entryCache = new Map<string, AnatomyEntry[]>(); // `${groupId}::${optionId}` -> entries

  constructor() {
    for (const g of this.groups) {
      for (const hostId of g.hostStructureIds) {
        let list = this.hostIndex.get(hostId);
        if (!list) {
          list = [];
          this.hostIndex.set(hostId, list);
        }
        list.push(g);
      }
    }
  }

  public getActiveCount(): number {
    return this.activeOptions.size;
  }

  public getActiveOptionId(groupId: string): string | null {
    return this.activeOptions.get(groupId) ?? null;
  }

  public getActivePairs(): Array<{ group: VariationGroupSpec; option: VariationOptionSpec }> {
    const out: Array<{ group: VariationGroupSpec; option: VariationOptionSpec }> = [];
    for (const [groupId, optionId] of this.activeOptions) {
      const group = VARIATION_GROUP_BY_ID.get(groupId);
      const option = group?.options.find((o) => o.id === optionId);
      if (group && option) out.push({ group, option });
    }
    return out;
  }

  public hasVariations(structureId: string | null): boolean {
    if (!structureId) return false;
    if (this.variantOwnerIndex.has(structureId)) return true;
    return (this.hostIndex.get(structureId)?.length ?? 0) > 0;
  }

  /**
   * Returns all variation groups linked to either a host structure ID OR a currently generated variant entry ID.
   */
  public getGroupsForStructure(structureId: string | null): VariationGroupSpec[] {
    if (!structureId) return [];
    const owner = this.variantOwnerIndex.get(structureId);
    if (owner) return [owner.group];
    return this.hostIndex.get(structureId) ?? [];
  }

  public getOptionOwner(
    variantEntryId: string,
  ): { group: VariationGroupSpec; option: VariationOptionSpec } | null {
    return this.variantOwnerIndex.get(variantEntryId) ?? null;
  }

  public setOption(groupId: string, optionId: string | null): void {
    if (optionId === null) {
      this.activeOptions.delete(groupId);
      return;
    }
    const group = VARIATION_GROUP_BY_ID.get(groupId);
    if (!group || !group.options.some((o) => o.id === optionId)) return;
    this.activeOptions.set(groupId, optionId);
  }

  public clearAll(): void {
    this.activeOptions.clear();
  }

  public setGhostEnabled(enabled: boolean): void {
    this.ghostEnabled = enabled;
  }

  private getOrBuildEntries(
    group: VariationGroupSpec,
    option: VariationOptionSpec,
    baseById: Map<string, AnatomyEntry>,
    clippingPlanes: THREE.Plane[],
  ): AnatomyEntry[] {
    if (!option.buildEntries) return [];
    const cacheKey = `${group.id}::${option.id}`;
    let cached = this.entryCache.get(cacheKey);
    if (!cached) {
      cached = option.buildEntries({ clippingPlanes, baseById });
      for (const e of cached) {
        this.variantOwnerIndex.set(e.meta.id, { group, option });
      }
      this.entryCache.set(cacheKey, cached);
    }
    return cached;
  }

  /**
   * Computes the active anatomy list, suppressed standard IDs, variant entries, and optional ghost entries.
   * Suppressed standard structures are excluded from `activeEntries` so CT/MRI/US slices never render them!
   */
  public resolve(
    baseEntries: AnatomyEntry[],
    baseById: Map<string, AnatomyEntry>,
    clippingPlanes: THREE.Plane[],
  ): ResolvedVariations {
    const suppressedIds = new Set<string>();
    const variantEntries: AnatomyEntry[] = [];

    for (const [groupId, optionId] of this.activeOptions) {
      const group = VARIATION_GROUP_BY_ID.get(groupId);
      const option = group?.options.find((o) => o.id === optionId);
      if (!group || !option) continue;

      if (option.replaceStructureIds) {
        for (const id of option.replaceStructureIds) suppressedIds.add(id);
      }
      if (option.absentStructureIds) {
        for (const id of option.absentStructureIds) suppressedIds.add(id);
      }

      const built = this.getOrBuildEntries(group, option, baseById, clippingPlanes);
      for (const entry of built) {
        variantEntries.push(entry);
      }
    }

    const activeEntries: AnatomyEntry[] = [];
    for (const entry of baseEntries) {
      if (suppressedIds.has(entry.meta.id)) continue;
      activeEntries.push(entry);
    }
    for (const ve of variantEntries) {
      activeEntries.push(ve);
    }

    const ghostEntries: AnatomyEntry[] = [];
    if (this.ghostEnabled && suppressedIds.size > 0) {
      for (const id of suppressedIds) {
        const stdEntry = baseById.get(id);
        if (stdEntry) ghostEntries.push(stdEntry);
      }
    }

    return {
      activeEntries,
      variantEntries,
      suppressedIds,
      ghostEntries,
    };
  }

  /**
   * Checks whether an activated variation option's geometry (or its suppressed host) intersects a slice plane.
   */
  public doesOptionIntersectSlice(
    group: VariationGroupSpec,
    option: VariationOptionSpec,
    axis: SliceAxis,
    position: number,
    baseById: Map<string, AnatomyEntry>,
    clippingPlanes: THREE.Plane[],
    module: AtlasModule = 'lower_limb',
  ): boolean {
    const entries = this.getOrBuildEntries(group, option, baseById, clippingPlanes);
    const targets: AnatomyEntry[] = entries.length > 0
      ? entries
      : (option.absentStructureIds ?? option.replaceStructureIds ?? group.hostStructureIds)
          .map((id) => baseById.get(id))
          .filter((e): e is AnatomyEntry => Boolean(e));

    const pad = 0.001;
    for (const e of targets) {
      if (doesBoxIntersectSlice(module, axis, position, e.bounds, pad)) return true;
    }
    return false;
  }

  public getPrimaryVariantEntryId(
    groupId: string,
    optionId: string,
    baseById: Map<string, AnatomyEntry>,
    clippingPlanes: THREE.Plane[],
  ): string | null {
    const group = VARIATION_GROUP_BY_ID.get(groupId);
    const option = group?.options.find((o) => o.id === optionId);
    if (!group || !option) return null;
    const entries = this.getOrBuildEntries(group, option, baseById, clippingPlanes);
    if (entries.length === 0) return null;
    // Prefer a distinct non-main fragment if split (e.g. bipartite patella fragment) or first entry
    const preferred = entries.find((e) => /frag|fibular|ata|psa_main|bifid_atfl_sup/i.test(e.meta.id));
    return (preferred ?? entries[0]).meta.id;
  }

  public dispose(): void {
    for (const entries of this.entryCache.values()) {
      for (const e of entries) {
        e.geometry.dispose();
        if (Array.isArray(e.mesh.material)) {
          e.mesh.material.forEach((m) => m.dispose());
        } else {
          e.mesh.material.dispose();
        }
      }
    }
    this.entryCache.clear();
    this.variantOwnerIndex.clear();
  }
}
