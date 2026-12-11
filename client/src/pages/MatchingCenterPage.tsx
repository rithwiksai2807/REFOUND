import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  GitCompareArrows,
  MapPin,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { SkeletonCard, StatusBadge } from '../components/StatusBadge';
import { useToast } from '../components/ToastProvider';
import { apiRequest } from '../lib/api';
import { MatchRecord } from '../types';

export const MatchingCenterPage: React.FC = () => {
  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'active' | 'verified'>('all');
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const loadMatches = () => {
    setLoading(true);
    apiRequest<{ matches: MatchRecord[] }>('/matches/my')
      .then((res) => setMatches(res.matches))
      .catch((err) =>
        pushToast({
          title: 'Could not load matches',
          description: err instanceof Error ? err.message : 'Try again shortly',
          variant: 'error',
        })
      )
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadMatches();
  }, []);

  const handleReject = async (id: string) => {
    try {
      await apiRequest(`/matches/${id}/reject`, { method: 'POST' });
      pushToast({ title: 'Match rejected', variant: 'info' });
      loadMatches();
    } catch (err) {
      pushToast({ title: 'Action failed', description: String(err), variant: 'error' });
    }
  };

  const handleReportIncorrect = async (id: string) => {
    const reason = window.prompt('Briefly explain why this AI match is incorrect:');
    if (!reason || reason.trim().length < 5) return;
    try {
      await apiRequest(`/matches/${id}/report-incorrect`, {
        method: 'POST',
        body: JSON.stringify({ reason: reason.trim() }),
      });
      pushToast({ title: 'Reported incorrect match for review', variant: 'info' });
      loadMatches();
    } catch (err) {
      pushToast({ title: 'Failed to submit report', description: String(err), variant: 'error' });
    }
  };

  const filtered = matches.filter((m) => {
    if (filter === 'active') return m.status !== 'rejected' && m.status !== 'incorrect_reported';
    if (filter === 'verified') return m.status === 'verified' || m.status === 'recovered';
    return true;
  });

  return (
    <AppShell
      title="AI Matching Center"
      subtitle="Review multi-agent compatibility scores, visual comparisons, and initiate ownership verification."
      actions={
        <div className="flex gap-1.5 bg-white border border-[#E8EBE7] rounded-xl p-1">
          {(['all', 'active', 'verified'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${
                filter === tab ? 'bg-[#176B4D] text-white' : 'text-[#747B75] hover:text-[#202522]'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      }
    >
      {loading ? (
        <div className="space-y-4">
          <SkeletonCard lines={4} />
          <SkeletonCard lines={4} />
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-[#E8EBE7] rounded-3xl p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#DDF3E8] text-[#176B4D] flex items-center justify-center mx-auto">
            <GitCompareArrows className="w-6 h-6" />
          </div>
          <h2 className="font-display text-lg font-bold text-[#202522]">No candidate matches yet</h2>
          <p className="text-sm text-[#747B75] max-w-md mx-auto">
            When our 8-Agent engine identifies a compatible opposite report, it will appear here with a full evidence breakdown.
          </p>
          <div className="pt-2 flex justify-center gap-3">
            <Link
              to="/report/lost"
              className="px-4 py-2.5 rounded-xl bg-[#176B4D] text-white text-sm font-semibold"
            >
              Report an Item
            </Link>
            <Link
              to="/demo"
              className="px-4 py-2.5 rounded-xl bg-[#F8F8F4] border border-[#E8EBE7] text-sm font-semibold text-[#202522]"
            >
              Try Demo Matching
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {filtered.map((m, idx) => (
            <motion.div
              key={m.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.04 }}
              className="bg-white border border-[#E8EBE7] rounded-3xl p-5 sm:p-6 shadow-subtle space-y-5"
            >
              {/* Top Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E8EBE7]">
                <div className="flex items-center gap-3">
                  <div className="px-3.5 py-1.5 rounded-xl bg-[#DDF3E8] text-[#176B4D] font-numeric font-bold text-base">
                    {Math.round(m.overall_score)}% Compatibility
                  </div>
                  <StatusBadge status={m.confidence_level} />
                  <StatusBadge status={m.status} />
                  {m.is_fallback && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">
                      Deterministic Fallback
                    </span>
                  )}
                </div>
                <span className="text-xs font-numeric text-[#747B75]">
                  Evidence coverage: {Math.round(m.evidence_coverage)}%
                </span>
              </div>

              {/* Animated Side-by-Side Comparison */}
              <div className="grid md:grid-cols-11 gap-4 items-center">
                {/* Lost Item */}
                <div className="md:col-span-5 rounded-2xl border border-[#E8EBE7] bg-[#F8F8F4]/70 p-4 flex gap-3.5 items-center">
                  {m.lost_report?.images?.[0] ? (
                    <img
                      src={m.lost_report.images[0].image_url}
                      alt={m.lost_report.item_name}
                      className="w-20 h-20 rounded-xl object-cover border border-[#E8EBE7] shrink-0"
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-xl bg-white border border-[#E8EBE7] flex items-center justify-center text-[11px] text-[#747B75] shrink-0">
                      No Photo
                    </div>
                  )}
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
                      Lost Item
                    </span>
                    <h3 className="font-display font-bold text-sm text-[#202522] truncate">
                      {m.lost_report?.item_name || 'Lost Report'}
                    </h3>
                    <p className="text-xs text-[#747B75] mt-1 flex items-center gap-1 truncate">
                      <MapPin className="w-3.5 h-3.5 text-[#176B4D] shrink-0" />
                      {m.lost_report?.location_description}
                    </p>
                  </div>
                </div>

                {/* Animated Connector */}
                <div className="md:col-span-1 flex items-center justify-center">
                  <div className="w-9 h-9 rounded-full bg-[#DDF3E8] text-[#176B4D] flex items-center justify-center">
                    <Sparkles className="w-4 h-4" />
                  </div>
                </div>

                {/* Found Item */}
                <div className="md:col-span-5 rounded-2xl border border-[#E8EBE7] bg-[#F8F8F4]/70 p-4 flex gap-3.5 items-center">
                  {m.found_report?.images?.[0] ? (
                    <img
                      src={m.found_report.images[0].image_url}
                      alt={m.found_report.item_name}
                      className="w-20 h-20 rounded-xl object-cover border border-[#E8EBE7] shrink-0"
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-xl bg-white border border-[#E8EBE7] flex items-center justify-center text-[11px] text-[#747B75] shrink-0">
                      No Photo
                    </div>
                  )}
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#176B4D]">
                      Found Item
                    </span>
                    <h3 className="font-display font-bold text-sm text-[#202522] truncate">
                      {m.found_report?.item_name || 'Found Report'}
                    </h3>
                    <p className="text-xs text-[#747B75] mt-1 flex items-center gap-1 truncate">
                      <MapPin className="w-3.5 h-3.5 text-[#176B4D] shrink-0" />
                      {m.found_report?.location_description}
                    </p>
                  </div>
                </div>
              </div>

              {/* Dimension Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: 'Visual Similarity', val: m.visual_score !== null ? `${Math.round(m.visual_score)}%` : 'N/A' },
                  { label: 'Description Match', val: `${Math.round(m.description_score)}%` },
                  { label: 'Location Proximity', val: m.location_score !== null ? `${Math.round(m.location_score)}%` : 'N/A' },
                  { label: 'Temporal Fit', val: m.temporal_score !== null ? `${Math.round(m.temporal_score)}%` : 'N/A' },
                ].map((metric) => (
                  <div key={metric.label} className="rounded-xl bg-[#F8F8F4] border border-[#E8EBE7] px-3.5 py-2.5">
                    <div className="text-[11px] text-[#747B75]">{metric.label}</div>
                    <div className="font-numeric text-sm font-bold text-[#202522] mt-0.5">{metric.val}</div>
                  </div>
                ))}
              </div>

              <p className="text-xs sm:text-sm text-[#202522] bg-[#F8F8F4]/60 border border-[#E8EBE7] rounded-xl p-3.5 leading-relaxed">
                {m.explanation}
              </p>

              {/* Actions */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap gap-2">
                  <Link
                    to={`/matches/${m.id}`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-[#E8EBE7] text-xs font-semibold text-[#202522] hover:border-[#176B4D]/40"
                  >
                    View Match Details
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                  {m.status !== 'rejected' &&
                    m.status !== 'incorrect_reported' &&
                    m.status !== 'verified' &&
                    m.status !== 'recovered' &&
                    m.userRoleInMatch === 'owner' && (
                      <button
                        type="button"
                        onClick={() => navigate(`/verify/${m.id}`)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#176B4D] text-white text-xs font-semibold hover:bg-[#11513A]"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Start Verification
                      </button>
                    )}
                  {m.status !== 'rejected' &&
                    m.status !== 'incorrect_reported' &&
                    m.status !== 'verified' &&
                    m.status !== 'recovered' &&
                    m.userRoleInMatch === 'finder' && (
                      (m.owner_question_prompts?.length ?? 0) > 0 ? (
                        <Link
                          to={`/matches/${m.id}`}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#176B4D] text-white text-xs font-semibold hover:bg-[#11513A]"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          {m.finder_verification?.evaluation?.decision === 'Needs Clarification'
                            ? 'Add Clarification'
                            : 'Answer Owner Questions'}
                        </Link>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F8F8F4] border border-[#E8EBE7] text-xs font-semibold text-[#59605A]">
                          Awaiting Owner Verification
                        </span>
                      )
                    )}
                  {(m.status === 'verified' || m.status === 'recovered') && (
                    <Link
                      to="/recovery"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#176B4D] text-white text-xs font-semibold"
                    >
                      Open Recovery Center
                    </Link>
                  )}
                </div>

                {m.status !== 'rejected' && m.status !== 'recovered' && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleReject(m.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium text-[#747B75] hover:text-rose-700 hover:bg-rose-50"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Reject Match
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReportIncorrect(m.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium text-[#747B75] hover:text-amber-800 hover:bg-amber-50"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Report Incorrect
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </AppShell>
  );
};
