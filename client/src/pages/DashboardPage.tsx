import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Cpu,
  GitCompareArrows,
  MapPin,
  PackageCheck,
  PlusCircle,
  ShieldCheck,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { SkeletonCard, StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { ItemReport } from '../types';

interface DashboardResponse {
  profile: { full_name: string };
  summary: {
    lostCount: number;
    foundCount: number;
    potentialMatchesCount: number;
    recoveredCount: number;
    pendingVerifications: number;
  };
  reports: ItemReport[];
  recentMatches: Array<{
    id: string;
    overall_score: number;
    confidence_level: string;
    status: string;
    created_at: string;
  }>;
  aiActivity: Array<{
    id: string;
    agent_name: string;
    execution_status: string;
    duration_ms: number | null;
    started_at: string;
  }>;
}

export const DashboardPage: React.FC = () => {
  const { profile, user } = useAuth();
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<DashboardResponse>('/profile/me')
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load dashboard'))
      .finally(() => setLoading(false));
  }, []);

  const firstName =
    data?.profile?.full_name?.split(' ')[0] ||
    profile?.full_name?.split(' ')[0] ||
    user?.email?.split('@')[0] ||
    'there';

  return (
    <AppShell
      title={`Welcome back, ${firstName}`}
      subtitle="Track your reports, live AI agent activity, matches, and recovery milestones."
      actions={
        <div className="flex flex-wrap gap-2">
          <Link
            to="/report/lost"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#176B4D] text-white text-xs sm:text-sm font-semibold hover:bg-[#11513A] transition-colors"
          >
            <PlusCircle className="w-4 h-4" />
            Report Lost
          </Link>
          <Link
            to="/report/found"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-[#E8EBE7] text-[#202522] text-xs sm:text-sm font-semibold hover:border-[#176B4D]/40 transition-colors"
          >
            <PackageCheck className="w-4 h-4 text-[#176B4D]" />
            Report Found
          </Link>
        </div>
      }
    >
      {loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
        </div>
      ) : error ? (
        <div role="alert" className="bg-white border border-rose-200 rounded-2xl p-6 space-y-2 text-sm text-rose-700">
          <p className="font-bold">{error}</p>
        </div>
      ) : (
        <div className="space-y-8">
          {/* 5 Dashboard Widgets */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {[
              { label: 'My Lost Items', value: data?.summary.lostCount ?? 0, accent: false },
              { label: 'My Found Items', value: data?.summary.foundCount ?? 0, accent: false },
              { label: 'Potential Matches', value: data?.summary.potentialMatchesCount ?? 0, accent: true },
              { label: 'Items Recovered', value: data?.summary.recoveredCount ?? 0, accent: true },
              { label: 'Pending Verification', value: data?.summary.pendingVerifications ?? 0, accent: false },
            ].map((w) => (
              <div
                key={w.label}
                className={`rounded-2xl border p-4 shadow-subtle ${
                  w.accent ? 'bg-[#DDF3E8]/55 border-[#176B4D]/20' : 'bg-white border-[#E8EBE7]'
                }`}
              >
                <div className="font-numeric text-2xl font-bold text-[#202522]">{w.value}</div>
                <div className="text-xs font-medium text-[#747B75] mt-1">{w.label}</div>
              </div>
            ))}
          </div>

          {/* Quick Actions */}
          <div className="grid sm:grid-cols-3 gap-4">
            <Link
              to="/report/lost"
              className="bg-white border border-[#E8EBE7] hover:border-[#176B4D]/40 rounded-2xl p-5 flex items-center justify-between transition-all shadow-subtle"
            >
              <div>
                <p className="text-sm font-bold text-[#202522]">Report Lost Item</p>
                <p className="text-xs text-[#747B75] mt-0.5">Pin last location &amp; trigger AI matching</p>
              </div>
              <PlusCircle className="w-5 h-5 text-[#176B4D]" />
            </Link>
            <Link
              to="/report/found"
              className="bg-white border border-[#E8EBE7] hover:border-[#176B4D]/40 rounded-2xl p-5 flex items-center justify-between transition-all shadow-subtle"
            >
              <div>
                <p className="text-sm font-bold text-[#202522]">Report Found Item</p>
                <p className="text-xs text-[#747B75] mt-0.5">Help return a found belonging safely</p>
              </div>
              <PackageCheck className="w-5 h-5 text-[#176B4D]" />
            </Link>
            <Link
              to="/matches"
              className="bg-[#176B4D] text-white rounded-2xl p-5 flex items-center justify-between hover:bg-[#11513A] transition-all shadow-subtle"
            >
              <div>
                <p className="text-sm font-bold">View AI Matches</p>
                <p className="text-xs text-[#DDF3E8] mt-0.5">Inspect scores &amp; start verification</p>
              </div>
              <GitCompareArrows className="w-5 h-5 text-[#C6F36B]" />
            </Link>
          </div>

          <div className="grid lg:grid-cols-12 gap-6">
            {/* B. My Reports */}
            <div className="lg:col-span-8 bg-white border border-[#E8EBE7] rounded-2xl p-5 sm:p-6 shadow-subtle">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-display text-lg font-bold text-[#202522]">My Reports</h2>
                <span className="text-xs font-numeric text-[#747B75]">
                  {data?.reports.length ?? 0} total
                </span>
              </div>

              {!data?.reports.length ? (
                <div className="py-10 text-center space-y-2 border border-dashed border-[#E8EBE7] rounded-2xl">
                  <p className="text-sm font-semibold text-[#202522]">No reports submitted yet</p>
                  <p className="text-xs text-[#747B75]">
                    Report a lost or found belonging to activate the RE:FOUND multi-agent pipeline.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#E8EBE7]">
                  {data.reports.map((report) => (
                    <div key={report.id} className="py-3.5 flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3.5 min-w-0">
                        {report.images && report.images.length > 0 ? (
                          <img
                            src={report.images[0].image_url}
                            alt={report.item_name}
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                            }}
                            className="w-12 h-12 rounded-xl object-cover border border-[#E8EBE7] shrink-0"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-xl bg-[#F8F8F4] border border-[#E8EBE7] flex items-center justify-center text-[10px] font-bold text-[#747B75] shrink-0 uppercase">
                            {report.report_type}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-bold text-[#202522] truncate">{report.item_name}</p>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                report.report_type === 'lost'
                                  ? 'bg-amber-50 text-amber-800'
                                  : 'bg-[#DDF3E8] text-[#176B4D]'
                              }`}
                            >
                              {report.report_type}
                            </span>
                          </div>
                          <p className="text-xs text-[#747B75] truncate mt-0.5 flex items-center gap-1.5">
                            <MapPin className="w-3 h-3 text-[#176B4D] shrink-0" />
                            <span className="truncate">{report.location_description}</span>
                            <span>·</span>
                            <span>{report.event_date}</span>
                          </p>
                        </div>
                      </div>
                      <StatusBadge status={report.status} className="shrink-0" />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* A & D. Recent Matches + AI Activity */}
            <div className="lg:col-span-4 space-y-6">
              <div className="bg-white border border-[#E8EBE7] rounded-2xl p-5 shadow-subtle">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="font-display text-base font-bold text-[#202522] flex items-center gap-2">
                    <Activity className="w-4 h-4 text-[#176B4D]" />
                    Recent Match Updates
                  </h2>
                  <Link to="/matches" className="text-xs font-semibold text-[#176B4D] hover:underline">
                    View all
                  </Link>
                </div>
                {!data?.recentMatches.length ? (
                  <p className="text-xs text-[#747B75] py-4">
                    No match candidates identified yet. Matches appear here automatically once scored.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {data.recentMatches.map((m) => (
                      <Link
                        key={m.id}
                        to={`/matches/${m.id}`}
                        className="block p-3 rounded-xl bg-[#F8F8F4] border border-[#E8EBE7] hover:border-[#176B4D]/40 transition-colors"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-numeric text-sm font-bold text-[#176B4D]">
                            {Math.round(m.overall_score)}% Match
                          </span>
                          <StatusBadge status={m.status} />
                        </div>
                        <div className="flex items-center justify-between mt-1.5 text-[11px] text-[#747B75]">
                          <span>{m.confidence_level}</span>
                          <span className="inline-flex items-center gap-1 text-[#176B4D] font-semibold">
                            Inspect <ArrowRight className="w-3 h-3" />
                          </span>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white border border-[#E8EBE7] rounded-2xl p-5 shadow-subtle">
                <h2 className="font-display text-base font-bold text-[#202522] flex items-center gap-2 mb-3">
                  <Cpu className="w-4 h-4 text-[#176B4D]" />
                  AI Agent Activity
                </h2>
                {!data?.aiActivity.length ? (
                  <p className="text-xs text-[#747B75] py-3">
                    Agent execution logs for your reports will appear here after submission.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {data.aiActivity.map((log) => (
                      <div
                        key={log.id}
                        className="flex items-center justify-between gap-2 py-2 border-b border-[#E8EBE7] last:border-none text-xs"
                      >
                        <div>
                          <p className="font-semibold text-[#202522]">{log.agent_name}</p>
                          <p className="text-[11px] text-[#747B75]">
                            {new Date(log.started_at).toLocaleTimeString()}
                            {log.duration_ms ? ` · ${log.duration_ms}ms` : ''}
                          </p>
                        </div>
                        <StatusBadge status={log.execution_status} />
                      </div>
                    ))}
                  </div>
                )}
                <div className="mt-3 pt-3 border-t border-[#E8EBE7] flex items-center gap-1.5 text-[11px] text-[#747B75]">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#176B4D]" />
                  <span>All agent runs are logged with status &amp; fallback visibility.</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
};
