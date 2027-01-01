// Comparison tolerances for repeated measurements, not acceptance budgets.
// Keep these shared by the initial project context and the ranking report.
export const performancePolicy = {
  maxRelativeIncrease: 0.20,
  noiseFloor: {
    paintP95Ms: 2, inputP95Ms: 4, acceptedInputP95Ms: 4, frameP95Ms: 3,
    longestPaintMs: 16, peakSurfaceBytes: 4 * 1024 * 1024
  }
};

// Never aggregate unrelated workloads or motion windows. Compare each metric
// to the best *eligible* measurement. A real conflict calls for a retest.
export function compareCosts(eligible, workloads) {
  const comparisons = [];
  const regressions = new Map(eligible.map(entry => [entry.name, []]));
  if (!eligible.length) return {comparisons, regressions};
  if (!workloads?.length || eligible.some(c => c.performance?.length !== workloads.length))
    throw Error('Missing workload measurements');
  for (const [index, workload] of workloads.entries()) {
    const profiles = eligible.map(c => c.performance[index]);
    function compare(metric, read, scene) {
      const values = profiles.map(read);
      if (values.some(value => !Number.isFinite(value) || value < 0))
        throw Error('Missing or invalid comparable measurement: ' + metric);
      const best = Math.min(...values);
      const limit = best + Math.max(performancePolicy.noiseFloor[metric], best * performancePolicy.maxRelativeIncrease);
      const reference = {index, workload:workload.workload, scene, metric, best, limit,
        leaders:eligible.filter((_,i) => values[i] === best).map(c => c.name)};
      comparisons.push(reference);
      values.forEach((value, i) => {
        if (value > limit) regressions.get(eligible[i].name).push({...reference, value});
      });
    }
    compare('paintP95Ms', p => p.paint.p95);
    compare('longestPaintMs', p => p.paint.max);
    compare('inputP95Ms', p => p.allInput.p95);
    compare('acceptedInputP95Ms', p => p.input.p95);
    for (const scene of workload.scenes)
      compare('frameP95Ms', p => p.scroll.find(s => s.name === scene)?.p95, scene);
    // Omitted counters are unknown, not a zero-byte allocation.
    if (profiles.some(p => p.peakSurfaceBytes != null))
      compare('peakSurfaceBytes', p => p.peakSurfaceBytes);
  }
  return {comparisons, regressions};
}
