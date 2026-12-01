export interface SteppedBarRangeConfig {
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly count: number;
  readonly decimals?: number;
}

export interface SteppedBarItem {
  readonly index: number;
  readonly targetValue: number;
  readonly active: boolean;
}

export interface SteppedBarState {
  readonly activeCount: number;
  readonly value: number;
  readonly bars: readonly SteppedBarItem[];
}

function roundToDecimals(value: number, decimals: number): number {
  return Number(value.toFixed(decimals));
}

function clampToRange(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.max(min, Math.min(max, value));
}

/**
 * Quantizes a numeric value onto a uniform stepped slider grid [min, max].
 */
export function quantizeSteppedRangeValue(
  value: number,
  config: SteppedBarRangeConfig,
): number {
  const decimals = config.decimals ?? 2;
  const safeStep = config.step > 0 ? config.step : 1;
  const clamped = clampToRange(value, config.min, config.max);
  const stepIndex = Math.round((clamped - config.min) / safeStep);
  const snapped = clampToRange(
    config.min + stepIndex * safeStep,
    config.min,
    config.max,
  );
  return roundToDecimals(snapped, decimals);
}

/**
 * Steps a slider value by delta and snaps to the discrete stepped grid.
 */
export function stepSteppedRangeValue(
  currentValue: number,
  delta: number,
  config: SteppedBarRangeConfig,
): number {
  const base = quantizeSteppedRangeValue(currentValue, config);
  return quantizeSteppedRangeValue(base + delta, config);
}

/**
 * Projects a quantized slider value into discrete uniform bar states.
 */
export function computeSteppedBarState(
  value: number,
  config: SteppedBarRangeConfig,
): SteppedBarState {
  const decimals = config.decimals ?? 2;
  const safeCount = Math.max(1, Math.round(config.count));
  const quantized = quantizeSteppedRangeValue(value, config);
  const span = config.max - config.min;
  const ratio = span > 0 ? (quantized - config.min) / span : 0;

  let activeCount = 0;
  if (config.min === 0) {
    activeCount = Math.max(
      0,
      Math.min(safeCount, Math.round(ratio * safeCount)),
    );
  } else {
    activeCount = Math.max(
      1,
      Math.min(safeCount, Math.round(ratio * (safeCount - 1)) + 1),
    );
  }

  const bars: SteppedBarItem[] = [];
  for (let index = 1; index <= safeCount; index += 1) {
    const rawTarget =
      config.min === 0
        ? (index / safeCount) * config.max
        : safeCount === 1
          ? config.min
          : config.min + ((index - 1) / (safeCount - 1)) * span;
    bars.push({
      index,
      targetValue: roundToDecimals(rawTarget, decimals),
      active: index <= activeCount,
    });
  }

  return {
    activeCount,
    value: quantized,
    bars,
  };
}

/**
 * Computes canvasHeight matching the world-plane aspect ratio 1:1 to prevent text stretching.
 */
export function computeAspectMatchedCanvasHeight(
  planeWidth: number,
  planeHeight: number,
  canvasWidth: number,
  minCanvasHeight: number = 64,
): number {
  if (
    !Number.isFinite(planeWidth) ||
    !Number.isFinite(planeHeight) ||
    !Number.isFinite(canvasWidth) ||
    planeWidth <= 0 ||
    planeHeight <= 0 ||
    canvasWidth <= 0
  ) {
    return minCanvasHeight;
  }
  return Math.max(
    minCanvasHeight,
    Math.round(canvasWidth * (planeHeight / planeWidth)),
  );
}
