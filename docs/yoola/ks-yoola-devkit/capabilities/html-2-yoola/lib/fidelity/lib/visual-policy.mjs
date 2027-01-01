// maxDiffRatio counts pixels above the per-pixel threshold, not perceived fidelity.
export const visualProfiles = Object.freeze({balanced: 0.10, performance: 0.10, strict: 0.005});
export const defaultComparison = Object.freeze({
  threshold: 0.12, maxDiffRatio: visualProfiles.balanced, includeAA: false, ignore: Object.freeze([])
});
export function visualLimit(profile) {
  if (!Object.hasOwn(visualProfiles, profile)) throw Error('Unknown visual profile: ' + profile);
  return visualProfiles[profile];
}
export function checkPolicy(comparison, declared, regions = []) {
  // Preserve strict v1 reports that predate named profiles.
  const profile = declared ?? comparison?.profile ??
    (comparison?.maxDiffRatio === visualProfiles.strict ? 'strict' : 'balanced');
  const limit = visualLimit(profile);
  if (!comparison || (comparison.profile !== undefined && comparison.profile !== profile) ||
      comparison.threshold !== defaultComparison.threshold || comparison.maxDiffRatio !== limit ||
      comparison.includeAA !== false || !Array.isArray(comparison.ignore) || comparison.ignore.length ||
      !Array.isArray(regions) || !Array.isArray(comparison.regions ?? []) ||
      (comparison.regions ?? []).length !== regions.length) return null;
  for (const [i, area] of regions.entries()) {
    const r = comparison.regions[i];
    if (!area.name || !Number.isFinite(area.maxDiffRatio) || area.maxDiffRatio < 0 || area.maxDiffRatio > limit ||
        r?.name !== area.name || !['x','y','width','height'].every(k => Number.isFinite(area[k]) && r[k] === area[k])) return null;
  }
  return {profile,limit,regions};
}
const within = (value,limit) => Number.isFinite(value) && value >= 0 && value <= limit;
export function validVisualMetrics(metrics, policy) {
  if (!policy || !within(metrics?.diffRatio, policy.limit)) return false;
  return policy.regions.every((r,i) => {
    const measured = metrics.regions?.[i];
    return measured?.name === r.name && measured.comparedPixels > 0 && within(measured.diffRatio,r.maxDiffRatio);
  });
}
