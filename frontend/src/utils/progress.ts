type EstimateOptions = {
  current: number;
  total: number;
  startedAt?: string | number | null;
  fallbackPerMinute: number;
};

export function estimateRemainingTime({ current, total, startedAt, fallbackPerMinute }: EstimateOptions) {
  const remaining = Math.max(0, total - current);
  if (!total || !remaining) return 'Sắp hoàn tất';

  const startedTimestamp = typeof startedAt === 'number'
    ? startedAt
    : startedAt ? new Date(startedAt).getTime() : Number.NaN;
  const elapsedSeconds = Number.isFinite(startedTimestamp)
    ? Math.max(1, (Date.now() - startedTimestamp) / 1000)
    : 0;
  const measuredPerSecond = current > 0 && elapsedSeconds >= 5 ? current / elapsedSeconds : 0;
  const fallbackPerSecond = Math.max(1, fallbackPerMinute) / 60;
  const estimatedSeconds = Math.ceil(remaining / (measuredPerSecond || fallbackPerSecond));

  if (estimatedSeconds < 60) return 'Còn dưới 1 phút';
  const minutes = Math.ceil(estimatedSeconds / 60);
  if (minutes < 60) return `Còn khoảng ${minutes} phút`;
  const hours = Math.floor(minutes / 60);
  const restMinutes = minutes % 60;
  return `Còn khoảng ${hours} giờ${restMinutes ? ` ${restMinutes} phút` : ''}`;
}
