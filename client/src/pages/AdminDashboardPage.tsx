import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Cpu,
  FileText,
  Handshake,
  ShieldAlert,
  Sliders,
  Users,
  XCircle,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { SkeletonCard, StatusBadge } from '../components/StatusBadge';
import { useToast } from '../components/ToastProvider';
import { apiRequest } from '../lib/api';

type AdminTab = 'analytics' | 'users' | 'reports' | 'ai' | 'verifications' | 'safety';

interface OverviewData {
  totals: {
    totalUsers: number;
    totalLostReports: number;
    totalFoundReports: number;
    potentialMatches: number;
    successfulRecoveries: number;
    pendingVerifications: number;
    recoverySuccessRate: number;
    avgRecoveryHours: number | null;
  };
  charts: {
    lostVsFound: Array<{ name: string; value: number }>;
    categoryBreakdown: Array<{ category: string; lost: number; found: number; total: number }>;
    confidenceDistribution: Array<{ level: string; count: number }>;
    monthlyTrends: Array<{ month: string; reports: number; recoveries: number }>;
  };
}

export const AdminDashboardPage: React.FC = () => {
  const [tab, setTab] = useState<AdminTab>('analytics');
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [users, setUsers] = useState<Array<Record<string, unknown>>>([]);
  const [reports, setReports] = useState<Array<Record<string, unknown>>>([]);
  const [logs, setLogs] = useState<Array<Record<string, unknown>>>([]);
  const [verifications, setVerifications] = useState<Array<Record<string, unknown>>>([]);
  const [recoveries, setRecoveries] = useState<Array<Record<string, unknown>>>([]);
  const [flags, setFlags] = useState<Array<Record<string, unknown>>>([]);
  const [weights, setWeights] = useState({
    visual_weight: 0.3,
    description_weight: 0.25,
    category_weight: 0.15,
    location_weight: 0.2,
    temporal_weight: 0.1,
  });
  const [loading, setLoading] = useState(true);
  const { pushToast } = useToast();

  const loadAll = async () => {
    setLoading(true);
    try {
      const [ov, us, rp, lg, vf, rc, wt, md] = await Promise.all([
        apiRequest<OverviewData>('/admin/overview'),
        apiRequest<{ users: Array<Record<string, unknown>> }>('/admin/users'),
        apiRequest<{ reports: Array<Record<string, unknown>> }>('/admin/reports'),
        apiRequest<{ logs: Array<Record<string, unknown>> }>('/admin/logs'),
        apiRequest<{ verifications: Array<Record<string, unknown>> }>('/admin/verifications'),
        apiRequest<{ recoveries: Array<Record<string, unknown>> }>('/admin/recoveries'),
        apiRequest<{ weights: typeof weights }>('/admin/weights'),
        apiRequest<{ flags: Array<Record<string, unknown>> }>('/admin/moderation'),
      ]);
      setOverview(ov);
      setUsers(us.users);
      setReports(rp.reports);
      setLogs(lg.logs);
      setVerifications(vf.verifications);
      setRecoveries(rc.recoveries);
      if (wt.weights) {
        setWeights({
          visual_weight: Number(wt.weights.visual_weight),
          description_weight: Number(wt.weights.description_weight),
          category_weight: Number(wt.weights.category_weight),
          location_weight: Number(wt.weights.location_weight),
          temporal_weight: Number(wt.weights.temporal_weight),
        });
      }
      setFlags(md.flags);
    } catch (err) {
      pushToast({ title: 'Admin load failed', description: String(err), variant: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const updateUserStatus = async (userId: string, account_status: string) => {
    try {
      await apiRequest(`/admin/users/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify({ account_status }),
      });
      pushToast({ title: 'User status updated', variant: 'success' });
      void loadAll();
    } catch (err) {
      pushToast({ title: 'Update failed', description: String(err), variant: 'error' });
    }
  };

  const updateReportStatus = async (reportId: string, status: string) => {
    try {
      await apiRequest(`/admin/reports/${reportId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      pushToast({ title: 'Report status updated', variant: 'success' });
      void loadAll();
    } catch (err) {
      pushToast({ title: 'Update failed', description: String(err), variant: 'error' });
    }
  };

  const reviewVerification = async (id: string, decision: 'Verified' | 'Rejected') => {
    const notes = window.prompt(`Optional reviewer note for marking ${decision}:`) || undefined;
    try {
      await apiRequest(`/admin/verifications/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, notes }),
      });
      pushToast({ title: `Verification marked ${decision}`, variant: 'success' });
      void loadAll();
    } catch (err) {
      pushToast({ title: 'Review failed', description: String(err), variant: 'error' });
    }
  };

  const saveWeights = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/admin/weights', {
        method: 'PUT',
        body: JSON.stringify(weights),
      });
      pushToast({ title: 'Matching weights updated', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Invalid weights', description: String(err), variant: 'error' });
    }
  };

  const resolveFlag = async (id: string, status: 'resolved' | 'dismissed') => {
    try {
      await apiRequest(`/admin/moderation/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      pushToast({ title: `Flag ${status}`, variant: 'success' });
      void loadAll();
    } catch (err) {
      pushToast({ title: 'Action failed', description: String(err), variant: 'error' });
    }
  };

  const maxCategoryTotal = Math.max(
    1,
    ...(overview?.charts.categoryBreakdown.map((c) => c.total) || [1])
  );
  const totalMatchesForConf = Math.max(
    1,
    overview?.charts.confidenceDistribution.reduce((sum, c) => sum + c.count, 0) || 1
  );

  return (
    <AppShell
      title="Administrator Control Center"
      subtitle="Platform analytics, AI agent telemetry, manual verification review, and safety governance."
    >
      {loading ? (
        <SkeletonCard lines={6} />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
            {[
              { label: 'Registered Users', val: overview?.totals.totalUsers ?? 0 },
              { label: 'Lost Reports', val: overview?.totals.totalLostReports ?? 0 },
              { label: 'Found Reports', val: overview?.totals.totalFoundReports ?? 0 },
              { label: 'Potential Matches', val: overview?.totals.potentialMatches ?? 0 },
              { label: 'Recoveries', val: overview?.totals.successfulRecoveries ?? 0 },
              { label: 'Pending Verifications', val: overview?.totals.pendingVerifications ?? 0 },
            ].map((c) => (
              <div key={c.label} className="bg-white border border-[#E8EBE7] rounded-2xl p-4 shadow-subtle">
                <div className="font-numeric text-2xl font-bold text-[#202522]">{c.val}</div>
                <div className="text-[11px] font-medium text-[#59605A] mt-1">{c.label}</div>
              </div>
            ))}
          </div>

          <div
            role="tablist"
            aria-label="Administrator dashboard sections"
            className="flex flex-wrap gap-2 bg-white border border-[#E8EBE7] rounded-2xl p-1.5"
          >
            {[
              { id: 'analytics', label: 'Analytics', icon: BarChart3 },
              { id: 'users', label: 'Users', icon: Users },
              { id: 'reports', label: 'Reports', icon: FileText },
              { id: 'ai', label: 'AI Logs & Weights', icon: Cpu },
              { id: 'verifications', label: 'Verifications', icon: Activity },
              { id: 'safety', label: 'Recoveries & Safety', icon: ShieldAlert },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  onClick={() => setTab(t.id as AdminTab)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
                    tab === t.id
                      ? 'bg-[#176B4D] text-white'
                      : 'text-[#59605A] hover:text-[#202522] hover:bg-[#F8F8F4]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  {t.label}
                </button>
              );
            })}
          </div>

          {tab === 'analytics' && overview && (
            <div className="space-y-6">
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="bg-white border border-[#E8EBE7] rounded-2xl p-5 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold text-[#59605A]">Recovery Success Rate</p>
                    <p className="font-numeric text-3xl font-bold text-[#176B4D] mt-1">
                      {overview.totals.recoverySuccessRate}%
                    </p>
                  </div>
                  <Handshake className="w-8 h-8 text-[#176B4D]" aria-hidden="true" />
                </div>
                <div className="bg-white border border-[#E8EBE7] rounded-2xl p-5 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold text-[#59605A]">Average Recovery Time</p>
                    <p className="font-numeric text-3xl font-bold text-[#202522] mt-1">
                      {overview.totals.avgRecoveryHours !== null
                        ? `${overview.totals.avgRecoveryHours} hrs`
                        : 'No completed recoveries yet'}
                    </p>
                  </div>
                  <Activity className="w-8 h-8 text-[#176B4D]" aria-hidden="true" />
                </div>
              </div>

              <div className="grid lg:grid-cols-2 gap-6">
                {/* Lightweight Accessible Category Breakdown */}
                <section className="bg-white border border-[#E8EBE7] rounded-2xl p-5 space-y-4">
                  <h2 className="font-display font-bold text-sm text-[#202522]">
                    Category Breakdown (Lost vs Found)
                  </h2>
                  {overview.charts.categoryBreakdown.length === 0 ? (
                    <p className="text-xs text-[#59605A]">No category records yet.</p>
                  ) : (
                    <div className="space-y-3">
                      {overview.charts.categoryBreakdown.map((item) => (
                        <div key={item.category} className="space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span className="font-medium text-[#202522]">{item.category}</span>
                            <span className="font-numeric text-[#59605A]">
                              Lost {item.lost} · Found {item.found}
                            </span>
                          </div>
                          <div className="h-2.5 bg-[#F0F2EF] rounded-full overflow-hidden flex">
                            <div
                              className="bg-[#202522]"
                              style={{ width: `${(item.lost / maxCategoryTotal) * 100}%` }}
                              title={`Lost: ${item.lost}`}
                            />
                            <div
                              className="bg-[#176B4D]"
                              style={{ width: `${(item.found / maxCategoryTotal) * 100}%` }}
                              title={`Found: ${item.found}`}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Confidence Distribution */}
                <section className="bg-white border border-[#E8EBE7] rounded-2xl p-5 space-y-4">
                  <h2 className="font-display font-bold text-sm text-[#202522]">
                    Match Confidence Distribution
                  </h2>
                  <div className="space-y-3">
                    {overview.charts.confidenceDistribution.map((item) => {
                      const pct = Math.round((item.count / totalMatchesForConf) * 100);
                      return (
                        <div key={item.level} className="space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span className="font-medium text-[#202522]">{item.level}</span>
                            <span className="font-numeric font-bold text-[#176B4D]">
                              {item.count} ({pct}%)
                            </span>
                          </div>
                          <div className="h-2.5 bg-[#F0F2EF] rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#176B4D] rounded-full"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Monthly Trends */}
                <section className="bg-white border border-[#E8EBE7] rounded-2xl p-5 lg:col-span-2 space-y-3">
                  <h2 className="font-display font-bold text-sm text-[#202522]">
                    Monthly Reporting &amp; Recovery Trends
                  </h2>
                  {overview.charts.monthlyTrends.length === 0 ? (
                    <p className="text-xs text-[#59605A]">Monthly trend data will populate as reports arrive.</p>
                  ) : (
                    <div className="grid sm:grid-cols-3 md:grid-cols-6 gap-3">
                      {overview.charts.monthlyTrends.map((m) => (
                        <div key={m.month} className="p-3 rounded-xl bg-[#F8F8F4] border border-[#E8EBE7] text-xs">
                          <div className="font-numeric font-bold text-[#202522]">{m.month}</div>
                          <div className="text-[#59605A] mt-1">Reports: {m.reports}</div>
                          <div className="text-[#176B4D] font-semibold">Recovered: {m.recoveries}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}

          {tab === 'users' && (
            <div className="bg-white border border-[#E8EBE7] rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8F8F4] border-b border-[#E8EBE7] text-[#59605A]">
                    <tr>
                      <th className="p-3.5 font-semibold">Name</th>
                      <th className="p-3.5 font-semibold">Email</th>
                      <th className="p-3.5 font-semibold">Role</th>
                      <th className="p-3.5 font-semibold">Status</th>
                      <th className="p-3.5 font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8EBE7]">
                    {users.map((u) => (
                      <tr key={String(u.id)}>
                        <td className="p-3.5 font-semibold text-[#202522]">{String(u.full_name || '—')}</td>
                        <td className="p-3.5 text-[#59605A]">{String(u.email)}</td>
                        <td className="p-3.5 uppercase font-bold text-[#176B4D]">{String(u.role)}</td>
                        <td className="p-3.5">
                          <StatusBadge status={String(u.account_status)} />
                        </td>
                        <td className="p-3.5 space-x-2">
                          {u.account_status !== 'active' ? (
                            <button
                              type="button"
                              onClick={() => updateUserStatus(String(u.id), 'active')}
                              className="px-2.5 py-1 rounded-lg bg-[#DDF3E8] text-[#176B4D] font-semibold"
                            >
                              Activate
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => updateUserStatus(String(u.id), 'suspended')}
                              className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 font-semibold"
                            >
                              Suspend
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'reports' && (
            <div className="bg-white border border-[#E8EBE7] rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8F8F4] border-b border-[#E8EBE7] text-[#59605A]">
                    <tr>
                      <th className="p-3.5 font-semibold">Item</th>
                      <th className="p-3.5 font-semibold">Type</th>
                      <th className="p-3.5 font-semibold">Category</th>
                      <th className="p-3.5 font-semibold">Status</th>
                      <th className="p-3.5 font-semibold">Moderation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8EBE7]">
                    {reports.map((r) => (
                      <tr key={String(r.id)}>
                        <td className="p-3.5 font-semibold text-[#202522]">{String(r.item_name)}</td>
                        <td className="p-3.5 uppercase">{String(r.report_type)}</td>
                        <td className="p-3.5 text-[#59605A]">{String(r.category)}</td>
                        <td className="p-3.5">
                          <StatusBadge status={String(r.status)} />
                        </td>
                        <td className="p-3.5 space-x-2">
                          <button
                            type="button"
                            onClick={() => updateReportStatus(String(r.id), 'flagged')}
                            className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 font-semibold"
                          >
                            Flag
                          </button>
                          <button
                            type="button"
                            onClick={() => updateReportStatus(String(r.id), 'archived')}
                            className="px-2.5 py-1 rounded-lg bg-[#F8F8F4] border border-[#E8EBE7] text-[#59605A] font-semibold"
                          >
                            Archive
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'ai' && (
            <div className="grid lg:grid-cols-12 gap-6">
              <form
                onSubmit={saveWeights}
                className="lg:col-span-4 bg-white border border-[#E8EBE7] rounded-2xl p-5 space-y-4 h-fit"
              >
                <h2 className="font-display font-bold text-sm text-[#202522] flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-[#176B4D]" aria-hidden="true" />
                  Configurable Matching Weights
                </h2>
                {(
                  [
                    ['visual_weight', 'Visual Weight'],
                    ['description_weight', 'Description Weight'],
                    ['category_weight', 'Category & Attributes Weight'],
                    ['location_weight', 'Location Weight'],
                    ['temporal_weight', 'Temporal Weight'],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key}>
                    <div className="flex justify-between text-xs mb-1">
                      <label htmlFor={`weight-${key}`} className="text-[#59605A]">
                        {label}
                      </label>
                      <span className="font-numeric font-bold text-[#202522]">
                        {Math.round(weights[key] * 100)}%
                      </span>
                    </div>
                    <input
                      id={`weight-${key}`}
                      type="number"
                      step="0.05"
                      min="0"
                      max="1"
                      value={weights[key]}
                      onChange={(e) =>
                        setWeights((prev) => ({ ...prev, [key]: Number(e.target.value) }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-[#E8EBE7] text-xs font-numeric"
                    />
                  </div>
                ))}
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-[#176B4D] text-white text-xs font-semibold hover:bg-[#11513A]"
                >
                  Save Weighting Config
                </button>
              </form>

              <div className="lg:col-span-8 bg-white border border-[#E8EBE7] rounded-2xl p-5 space-y-3">
                <h2 className="font-display font-bold text-sm text-[#202522]">
                  Agent Execution Logs ({logs.length})
                </h2>
                <div className="max-h-[460px] overflow-y-auto divide-y divide-[#E8EBE7] text-xs">
                  {logs.map((l) => (
                    <div key={String(l.id)} className="py-2.5 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-bold text-[#202522]">{String(l.agent_name)}</p>
                        <p className="text-[11px] text-[#59605A]">
                          {new Date(String(l.started_at)).toLocaleString()} ·{' '}
                          {l.duration_ms ? `${l.duration_ms}ms` : ''}
                        </p>
                        {l.error_message ? (
                          <p className="text-rose-700 text-[11px] mt-0.5">{String(l.error_message)}</p>
                        ) : null}
                      </div>
                      <StatusBadge status={String(l.execution_status)} />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'verifications' && (
            <div className="space-y-4">
              {verifications.length === 0 ? (
                <div className="bg-white border border-[#E8EBE7] rounded-2xl p-8 text-center text-xs text-[#59605A]">
                  No verification sessions recorded yet.
                </div>
              ) : (
                verifications.map((v) => (
                  <div
                    key={String(v.id)}
                    className="bg-white border border-[#E8EBE7] rounded-2xl p-5 space-y-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-sm text-[#202522]">
                        Verification Session · Attempts: {String(v.attempt_count)}/{String(v.max_attempts)}
                      </span>
                      <StatusBadge status={String(v.verification_status)} />
                    </div>
                    <div className="bg-[#F8F8F4] border border-[#E8EBE7] rounded-xl p-3">
                      <p className="font-semibold text-[#202522] mb-1">Claimant Responses:</p>
                      <pre className="whitespace-pre-wrap text-[11px] text-[#59605A]">
                        {JSON.stringify(v.responses, null, 2)}
                      </pre>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => reviewVerification(String(v.id), 'Verified')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#176B4D] text-white font-semibold"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Approve Ownership
                      </button>
                      <button
                        type="button"
                        onClick={() => reviewVerification(String(v.id), 'Rejected')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 font-semibold"
                      >
                        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        Reject Claim
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'safety' && (
            <div className="grid lg:grid-cols-2 gap-6">
              <div className="bg-white border border-[#E8EBE7] rounded-2xl p-5 space-y-3">
                <h2 className="font-display font-bold text-sm text-[#202522]">
                  Active &amp; Completed Recoveries ({recoveries.length})
                </h2>
                <div className="space-y-2.5 text-xs">
                  {recoveries.map((rec) => (
                    <div
                      key={String(rec.id)}
                      className="p-3 rounded-xl bg-[#F8F8F4] border border-[#E8EBE7] flex justify-between items-center"
                    >
                      <div>
                        <p className="font-bold text-[#202522]">{String(rec.handover_location)}</p>
                        <p className="text-[#59605A]">
                          {new Date(String(rec.created_at)).toLocaleDateString()}
                        </p>
                      </div>
                      <StatusBadge status={String(rec.recovery_status)} />
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-[#E8EBE7] rounded-2xl p-5 space-y-3">
                <h2 className="font-display font-bold text-sm text-[#202522]">
                  Moderation &amp; Safety Flags ({flags.length})
                </h2>
                <div className="space-y-2.5 text-xs">
                  {flags.map((f) => (
                    <div
                      key={String(f.id)}
                      className="p-3 rounded-xl bg-[#F8F8F4] border border-[#E8EBE7] space-y-2"
                    >
                      <div className="flex justify-between">
                        <span className="font-bold text-[#202522]">{String(f.reason)}</span>
                        <StatusBadge status={String(f.status)} />
                      </div>
                      {f.details ? <p className="text-[#59605A]">{String(f.details)}</p> : null}
                      {f.status === 'open' && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => resolveFlag(String(f.id), 'resolved')}
                            className="px-2.5 py-1 rounded-lg bg-[#176B4D] text-white font-semibold"
                          >
                            Resolve
                          </button>
                          <button
                            type="button"
                            onClick={() => resolveFlag(String(f.id), 'dismissed')}
                            className="px-2.5 py-1 rounded-lg bg-white border border-[#E8EBE7] text-[#59605A] font-semibold"
                          >
                            Dismiss
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
};
