import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DocumentRecord, ReadingSessionRecord } from '../types/docvexa';
import {
  CATEGORY_LABELS,
  computeReadingStreak,
  formatDuration,
  formatRelativeDate,
} from '../lib/format';

interface AnalyticsViewProps {
  documents: DocumentRecord[];
  sessions: ReadingSessionRecord[];
  goalMinutes: number;
  onOpenDoc: (doc: DocumentRecord) => void;
}

export function AnalyticsView({
  documents,
  sessions,
  goalMinutes,
  onOpenDoc,
}: AnalyticsViewProps) {
  const [chartRange, setChartRange] = useState<'week' | 'month'>('week');

  const activeDocs = useMemo(() => documents.filter((d) => !d.deletedAt), [documents]);

  const metrics = useMemo(() => {
    const totalSec = sessions.reduce((s, x) => s + x.durationSec, 0);
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todaySec = sessions
      .filter((s) => s.startedAt >= todayStart.getTime())
      .reduce((sum, s) => sum + s.durationSec, 0);
    const books = activeDocs.filter((d) => d.category === 'epub' || d.category === 'pdf').length;
    const streak = computeReadingStreak(sessions.map((s) => s.startedAt));
    return {
      totalDocs: activeDocs.length,
      books,
      totalSessions: sessions.length,
      totalSec,
      todayMin: Math.round(todaySec / 60),
      streak,
    };
  }, [activeDocs, sessions]);

  const chartData = useMemo(() => {
    const days = chartRange === 'week' ? 7 : 30;
    const buckets: Array<{ label: string; minutes: number; key: string }> = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      const label =
        chartRange === 'week'
          ? d.toLocaleDateString(undefined, { weekday: 'short' })
          : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      buckets.push({ key, label, minutes: 0 });
    }
    const map = new Map(buckets.map((b) => [b.key, b]));
    for (const s of sessions) {
      const d = new Date(s.startedAt);
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      const bucket = map.get(key);
      if (bucket) bucket.minutes += Math.round(s.durationSec / 60);
    }
    return buckets;
  }, [sessions, chartRange]);

  const mostOpened = useMemo(
    () =>
      [...activeDocs]
        .filter((d) => d.openCount > 0)
        .sort((a, b) => b.openCount - a.openCount)
        .slice(0, 5),
    [activeDocs]
  );

  const recentSessions = useMemo(
    () => [...sessions].sort((a, b) => b.startedAt - a.startedAt).slice(0, 8),
    [sessions]
  );

  const goalPct = Math.min(100, Math.round((metrics.todayMin / Math.max(1, goalMinutes)) * 100));

  return (
    <div className="space-y-8 pb-10">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-[var(--dv-text)]">
          Reading Statistics
        </h1>
        <p className="mt-1 text-sm text-[var(--dv-text-muted)]">
          Tracked locally during active reading only. Sessions pause automatically when the window loses focus.
        </p>
      </div>

      {/* KPI Strip */}
      <section className="grid grid-cols-2 divide-y divide-[var(--dv-border)] rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] sm:grid-cols-3 lg:grid-cols-5 lg:divide-x lg:divide-y-0">
        <div className="p-5">
          <p className="text-xs text-[var(--dv-text-muted)]">Documents</p>
          <p className="mt-1.5 font-mono-num text-2xl font-semibold text-[var(--dv-text)]">
            {metrics.totalDocs}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[var(--dv-text-muted)]">Books & PDFs</p>
          <p className="mt-1.5 font-mono-num text-2xl font-semibold text-[var(--dv-text)]">
            {metrics.books}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[var(--dv-text-muted)]">Sessions</p>
          <p className="mt-1.5 font-mono-num text-2xl font-semibold text-[var(--dv-text)]">
            {metrics.totalSessions}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[var(--dv-text-muted)]">Total reading</p>
          <p className="mt-1.5 font-mono-num text-2xl font-semibold text-[var(--dv-text)]">
            {formatDuration(metrics.totalSec)}
          </p>
        </div>
        <div className="col-span-2 p-5 sm:col-span-1">
          <p className="text-xs text-[var(--dv-text-muted)]">Streak</p>
          <p className="mt-1.5 font-mono-num text-2xl font-semibold text-[var(--dv-gold)]">
            {metrics.streak} {metrics.streak === 1 ? 'day' : 'days'}
          </p>
        </div>
      </section>

      {/* Daily goal + Chart */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-6 lg:col-span-8">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--dv-text)]">
                Reading Duration
              </h2>
              <p className="text-xs text-[var(--dv-text-muted)]">
                Minutes spent reading per day
              </p>
            </div>
            <div className="flex items-center rounded-lg border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] p-1">
              <button
                type="button"
                onClick={() => setChartRange('week')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  chartRange === 'week'
                    ? 'bg-[var(--dv-surface)] text-[var(--dv-text)]'
                    : 'text-[var(--dv-text-muted)]'
                }`}
              >
                7 Days
              </button>
              <button
                type="button"
                onClick={() => setChartRange('month')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  chartRange === 'month'
                    ? 'bg-[var(--dv-surface)] text-[var(--dv-text)]'
                    : 'text-[var(--dv-text-muted)]'
                }`}
              >
                30 Days
              </button>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--dv-border)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: 'var(--dv-text-muted)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  interval={chartRange === 'month' ? 4 : 0}
                />
                <YAxis
                  tick={{ fill: 'var(--dv-text-muted)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  unit="m"
                />
                <Tooltip
                  cursor={{ fill: 'var(--dv-accent-soft)' }}
                  contentStyle={{
                    backgroundColor: 'var(--dv-surface)',
                    borderColor: 'var(--dv-border-strong)',
                    borderRadius: 12,
                    color: 'var(--dv-text)',
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="minutes" fill="var(--dv-accent)" radius={[6, 6, 0, 0]} maxBarSize={38} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="flex flex-col justify-between rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-6 lg:col-span-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-[var(--dv-text)]">
              Daily Focus Goal
            </h2>
            <p className="mt-1 text-xs text-[var(--dv-text-muted)]">
              Today compared to your {goalMinutes} min target
            </p>
            <div className="mt-8 flex items-baseline gap-2">
              <span className="font-mono-num text-5xl font-semibold text-[var(--dv-text)]">
                {metrics.todayMin}
              </span>
              <span className="text-sm text-[var(--dv-text-muted)]">
                / {goalMinutes} min
              </span>
            </div>
            <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-[var(--dv-surface-alt)]">
              <div
                className="h-full rounded-full bg-[var(--dv-accent)] transition-all"
                style={{ width: `${goalPct}%` }}
              />
            </div>
            <p className="mt-2 font-mono-num text-xs text-[var(--dv-accent)]">
              {goalPct}% complete
            </p>
          </div>

          <p className="mt-6 border-t border-[var(--dv-border)] pt-4 text-xs leading-relaxed text-[var(--dv-text-muted)]">
            Adjust your daily reading target anytime in Settings.
          </p>
        </section>
      </div>

      {/* Most opened & Recent session log */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section>
          <h2 className="mb-3 font-display text-lg font-semibold text-[var(--dv-text)]">
            Most Opened & Progress
          </h2>
          <div className="divide-y divide-[var(--dv-border)] rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)]">
            {mostOpened.length === 0 ? (
              <p className="p-6 text-sm text-[var(--dv-text-muted)]">
                Open a document to start building your reading log.
              </p>
            ) : (
              mostOpened.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => onOpenDoc(doc)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors hover:bg-[var(--dv-surface-alt)]"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-[var(--dv-text)]">
                      {doc.title}
                    </p>
                    <p className="text-xs text-[var(--dv-text-muted)]">
                      {CATEGORY_LABELS[doc.category]} · Opened {doc.openCount}×
                    </p>
                  </div>
                  <div className="w-24 shrink-0 text-right">
                    <span className="font-mono-num text-xs text-[var(--dv-accent)]">
                      {Math.round((doc.scrollProgress || 0) * 100)}%
                    </span>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--dv-surface-alt)]">
                      <div
                        className="h-full bg-[var(--dv-accent)]"
                        style={{ width: `${Math.round((doc.scrollProgress || 0) * 100)}%` }}
                      />
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </section>

        <section>
          <h2 className="mb-3 font-display text-lg font-semibold text-[var(--dv-text)]">
            Recent Activity
          </h2>
          <div className="divide-y divide-[var(--dv-border)] rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)]">
            {recentSessions.length === 0 ? (
              <p className="p-6 text-sm text-[var(--dv-text-muted)]">
                No reading sessions recorded yet.
              </p>
            ) : (
              recentSessions.map((ses) => (
                <div
                  key={ses.id}
                  className="flex items-center justify-between gap-4 px-5 py-3.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[var(--dv-text)]">
                      {ses.documentTitle}
                    </p>
                    <p className="text-xs text-[var(--dv-text-muted)]">
                      {CATEGORY_LABELS[ses.category]} · {formatRelativeDate(ses.startedAt)}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono-num text-xs text-[var(--dv-text-muted)]">
                    {formatDuration(ses.durationSec)}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
