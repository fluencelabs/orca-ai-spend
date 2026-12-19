/** A local-day report becomes stale at midnight or when the device changes zone. */
export function isCurrentCalendar(report: { generatedAt: string; timeZone: string }, now = new Date()) {
  return report.timeZone === Intl.DateTimeFormat().resolvedOptions().timeZone &&
    new Date(report.generatedAt).toDateString() === now.toDateString();
}
