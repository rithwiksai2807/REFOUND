import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  HelpCircle,
  KeyRound,
  Loader2,
  Send,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { LocationPickerMap } from '../components/LocationPickerMap';
import { SkeletonCard, StatusBadge } from '../components/StatusBadge';
import { useToast } from '../components/ToastProvider';
import { apiRequest } from '../lib/api';
import { MatchRecord } from '../types';

export const MatchDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [match, setMatch] = useState<MatchRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [finderAnswers, setFinderAnswers] = useState<Record<string, string>>({});
  const [submittingFinder, setSubmittingFinder] = useState(false);
  const { pushToast } = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    if (!id) return;
    apiRequest<{ match: MatchRecord }>(`/matches/${id}`)
      .then((res) => {
        setMatch(res.match);
        const existingMap: Record<string, string> = {};
        for (const r of res.match.finder_verification?.responses || []) {
          existingMap[r.question_id] = r.answer;
        }
        setFinderAnswers(existingMap);
      })
      .catch((err) =>
        pushToast({ title: 'Unable to load match', description: String(err), variant: 'error' })
      )
      .finally(() => setLoading(false));
  }, [id]);

  const handleFinderAnswersSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!match || !match.owner_question_prompts?.length) return;
    const responses = match.owner_question_prompts.map((q) => ({
      question_id: q.id,
      answer: (finderAnswers[q.id] || '').trim(),
    }));
    if (responses.some((r) => !r.answer)) {
      pushToast({
        title: 'Answer all prompts',
        description: 'Please describe what you observe on the physical item for each question.',
        variant: 'error',
      });
      return;
    }
    setSubmittingFinder(true);
    try {
      const res = await apiRequest<{
        evaluation: {
          decision: 'Verified' | 'Needs Clarification';
          similarity_score: number;
          reasoning: string;
          clarification_prompt: string | null;
          used_fallback: boolean;
        };
        finder_verification: NonNullable<MatchRecord['finder_verification']>;
      }>(`/matches/${match.id}/finder-answers`, {
        method: 'POST',
        body: JSON.stringify({ responses }),
      });
      setMatch((prev) =>
        prev
          ? {
              ...prev,
              status: res.evaluation.decision === 'Verified' ? 'verified' : prev.status,
              finder_verification: res.finder_verification,
            }
          : prev
      );
      pushToast({
        title:
          res.evaluation.decision === 'Verified'
            ? 'Answers matched owner proof'
            : 'Clarification requested',
        description:
          res.evaluation.decision === 'Verified'
            ? 'Ownership verified semantically. You can coordinate handover in the Recovery Center.'
            : res.evaluation.clarification_prompt || 'Please provide additional physical detail.',
        variant: res.evaluation.decision === 'Verified' ? 'success' : 'info',
      });
    } catch (err) {
      pushToast({
        title: 'Verification check failed',
        description: String(err),
        variant: 'error',
      });
    } finally {
      setSubmittingFinder(false);
    }
  };

  if (loading) {
    return (
      <AppShell title="Match Evidence Comparison">
        <SkeletonCard lines={6} />
      </AppShell>
    );
  }

  if (!match) {
    return (
      <AppShell title="Match Not Found">
        <div className="bg-white border border-[#E8EBE7] rounded-2xl p-8 text-center">
          <Link to="/matches" className="text-sm font-semibold text-[#176B4D] hover:underline">
            Back to AI Matching Center
          </Link>
        </div>
      </AppShell>
    );
  }

  const lost = match.lost_report;
  const found = match.found_report;

  return (
    <AppShell
      title="Detailed Evidence Comparison"
      subtitle={`Match ID ${match.id.slice(0, 8)} · ${match.confidence_level}`}
      actions={
        <Link
          to="/matches"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#E8EBE7] text-xs font-semibold text-[#202522]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          All Matches
        </Link>
      }
    >
      <div className="space-y-6">
        {/* Overall Score Banner */}
        <div className="bg-white border border-[#E8EBE7] rounded-3xl p-6 shadow-subtle flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="px-3.5 py-1 rounded-xl bg-[#176B4D] text-[#C6F36B] font-numeric font-bold text-lg">
                {Math.round(match.overall_score)}% Overall Score
              </span>
              <StatusBadge status={match.confidence_level} />
              <StatusBadge status={match.status} />
              <span className="text-xs font-numeric text-[#747B75]">
                Evidence coverage: {Math.round(match.evidence_coverage)}%
              </span>
            </div>
            <p className="text-sm text-[#202522] leading-relaxed">{match.explanation}</p>
            <p className="text-xs font-semibold text-[#176B4D]">
              Recommended next step: {match.recommended_action}
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5 shrink-0">
            {match.userRoleInMatch === 'owner' &&
              match.status !== 'verified' &&
              match.status !== 'recovered' &&
              match.status !== 'rejected' && (
                <button
                  type="button"
                  onClick={() => navigate(`/verify/${match.id}`)}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#176B4D] text-white text-sm font-semibold hover:bg-[#11513A]"
                >
                  <ShieldCheck className="w-4 h-4" />
                  Start Ownership Verification
                </button>
              )}
            {(match.status === 'verified' || match.status === 'recovered') && (
              <Link
                to="/recovery"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#DDF3E8] text-[#176B4D] text-sm font-semibold hover:bg-[#C6F36B]/50"
              >
                <CheckCircle2 className="w-4 h-4" />
                Go to Recovery Center
              </Link>
            )}
            {(match.status === 'verified' || match.status === 'recovered') && (
              <Link
                to="/recovery"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#176B4D] text-white text-sm font-semibold"
              >
                Coordinate Recovery
              </Link>
            )}
          </div>
        </div>

        {/* Dimension Breakdown */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: 'Visual (30%)', score: match.visual_score },
            { label: 'Description (25%)', score: match.description_score },
            { label: 'Attributes (15%)', score: match.category_score },
            { label: 'Location (20%)', score: match.location_score },
            { label: 'Temporal (10%)', score: match.temporal_score },
          ].map((dim) => (
            <div key={dim.label} className="bg-white border border-[#E8EBE7] rounded-2xl p-4">
              <div className="text-xs text-[#747B75]">{dim.label}</div>
              <div className="font-numeric text-xl font-bold text-[#202522] mt-1">
                {dim.score !== null ? `${Math.round(dim.score)}%` : 'Missing'}
              </div>
              <div className="h-1.5 bg-[#F0F2EF] rounded-full mt-2 overflow-hidden">
                <div
                  className="h-full bg-[#176B4D] rounded-full"
                  style={{ width: `${dim.score !== null ? Math.min(100, Math.max(0, dim.score)) : 0}%` }}
                />
              </div>
            </div>
          ))}
        </div>

        {/* Side-by-Side Item Details */}
        <div className="grid md:grid-cols-2 gap-6">
          {[
            { title: 'Lost Item Report', report: lost, badge: 'Lost' },
            { title: 'Found Item Report', report: found, badge: 'Found' },
          ].map(({ title, report, badge }) => (
            <div key={title} className="bg-white border border-[#E8EBE7] rounded-2xl p-5 space-y-4 shadow-subtle">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-[#202522]">{title}</h2>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                    badge === 'Lost' ? 'bg-amber-50 text-amber-800' : 'bg-[#DDF3E8] text-[#176B4D]'
                  }`}
                >
                  {badge}
                </span>
              </div>

              {report?.images && report.images.length > 0 ? (
                <div className="grid grid-cols-2 gap-2">
                  {report.images.map((img) => (
                    <img
                      key={img.id}
                      src={img.image_url}
                      alt={report.item_name}
                      className="w-full h-40 object-cover rounded-xl border border-[#E8EBE7]"
                    />
                  ))}
                </div>
              ) : (
                <div className="h-32 rounded-xl bg-[#F8F8F4] border border-[#E8EBE7] flex items-center justify-center text-xs text-[#747B75]">
                  No photographs attached
                </div>
              )}

              <div className="space-y-2 text-xs">
                <p className="text-base font-bold text-[#202522]">{report?.item_name}</p>
                <p className="text-[#747B75] leading-relaxed">{report?.description}</p>
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#E8EBE7]">
                  <div>
                    <span className="text-[#747B75]">Category:</span>{' '}
                    <strong className="text-[#202522]">{report?.category}</strong>
                  </div>
                  <div>
                    <span className="text-[#747B75]">Brand:</span>{' '}
                    <strong className="text-[#202522]">{report?.brand || 'Not specified'}</strong>
                  </div>
                  <div>
                    <span className="text-[#747B75]">Colour:</span>{' '}
                    <strong className="text-[#202522]">{report?.colour || 'Not specified'}</strong>
                  </div>
                  <div>
                    <span className="text-[#747B75]">Date:</span>{' '}
                    <strong className="text-[#202522]">{report?.event_date}</strong>
                  </div>
                </div>
                {report?.distinctive_features && (
                  <p className="pt-1">
                    <span className="text-[#747B75]">Features:</span> {report.distinctive_features}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Evidence Lists: Matching vs Conflicting vs Missing */}
        <div className="grid md:grid-cols-3 gap-5">
          <div className="bg-white border border-[#E8EBE7] rounded-2xl p-5 space-y-3">
            <h3 className="font-display font-bold text-sm text-[#176B4D] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              Matching Characteristics
            </h3>
            <ul className="space-y-1.5 text-xs text-[#202522]">
              {match.matching_characteristics.length ? (
                match.matching_characteristics.map((item, i) => <li key={i}>• {item}</li>)
              ) : (
                <li className="text-[#747B75]">None recorded</li>
              )}
            </ul>
          </div>

          <div className="bg-white border border-[#E8EBE7] rounded-2xl p-5 space-y-3">
            <h3 className="font-display font-bold text-sm text-rose-700 flex items-center gap-2">
              <XCircle className="w-4 h-4" />
              Conflicting Characteristics
            </h3>
            <ul className="space-y-1.5 text-xs text-[#202522]">
              {match.conflicting_characteristics.length ? (
                match.conflicting_characteristics.map((item, i) => <li key={i}>• {item}</li>)
              ) : (
                <li className="text-[#747B75]">No direct conflicts detected</li>
              )}
            </ul>
          </div>

          <div className="bg-white border border-[#E8EBE7] rounded-2xl p-5 space-y-3">
            <h3 className="font-display font-bold text-sm text-amber-800 flex items-center gap-2">
              <HelpCircle className="w-4 h-4" />
              Missing Information (Neutral)
            </h3>
            <ul className="space-y-1.5 text-xs text-[#747B75]">
              {match.missing_information.length ? (
                match.missing_information.map((item, i) => <li key={i}>• {item}</li>)
              ) : (
                <li>All evidence dimensions present</li>
              )}
            </ul>
          </div>
        </div>

        {/* Map Comparison */}
        {(lost?.latitude || found?.latitude) && (
          <div className="bg-white border border-[#E8EBE7] rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-sm text-[#202522]">
                Spatial Proximity Map
              </h3>
              <span className="text-xs text-[#747B75]">
                Green pin: Lost location · Mint pin: Found location
              </span>
            </div>
            <LocationPickerMap
              readonly
              latitude={lost?.latitude ?? found?.latitude ?? null}
              longitude={lost?.longitude ?? found?.longitude ?? null}
              primaryLabel={`Lost: ${lost?.location_description}`}
              secondaryMarker={
                found?.latitude && found?.longitude && lost?.latitude
                  ? { lat: found.latitude, lng: found.longitude, label: `Found: ${found.location_description}` }
                  : null
              }
            />
          </div>
        )}

        {/* Finder Private Ownership Questions */}
        {match.userRoleInMatch === 'finder' && (match.owner_question_prompts?.length ?? 0) > 0 && (
          <div className="bg-white border border-[#E8EBE7] rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#176B4D]" />
                <h3 className="font-display font-bold text-base text-[#202522]">
                  Private Ownership Questions (Physical Verification)
                </h3>
              </div>
              {match.finder_verification?.evaluation?.decision && (
                <StatusBadge status={match.finder_verification.evaluation.decision} />
              )}
            </div>

            <p className="text-xs text-[#747B75] leading-relaxed">
              The lost-item owner set these private questions to help confirm a match. Their expected answers remain strictly hidden. Describe what you observe on the physical item in your own words — different phrasing with the same meaning is accepted.
            </p>

            {match.finder_verification?.evaluation && (
              <div
                className={`rounded-xl border p-4 text-xs space-y-1.5 ${
                  match.finder_verification.evaluation.decision === 'Verified'
                    ? 'bg-[#DDF3E8] border-[#176B4D]/25 text-[#176B4D]'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-semibold">
                  <span>
                    {match.finder_verification.evaluation.decision === 'Verified'
                      ? 'Verified — Descriptions align semantically'
                      : 'Needs Clarification — Please add a little more detail'}
                  </span>
                  <span className="font-numeric">
                    {match.finder_verification.evaluation.similarity_score}% semantic alignment
                  </span>
                </div>
                <p>{match.finder_verification.evaluation.reasoning}</p>
                {match.finder_verification.evaluation.clarification_prompt && (
                  <p className="font-medium">
                    Clarification needed: {match.finder_verification.evaluation.clarification_prompt}
                  </p>
                )}
              </div>
            )}

            {match.finder_verification?.evaluation?.decision !== 'Verified' && (
              <form onSubmit={handleFinderAnswersSubmit} className="space-y-3">
                {match.owner_question_prompts?.map((q, idx) => (
                  <div key={q.id} className="space-y-1.5">
                    <label
                      htmlFor={`finder-q-${q.id}`}
                      className="block text-xs font-semibold text-[#202522]"
                    >
                      Question {idx + 1}: {q.prompt}
                    </label>
                    <input
                      id={`finder-q-${q.id}`}
                      type="text"
                      value={finderAnswers[q.id] || ''}
                      onChange={(e) =>
                        setFinderAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                      }
                      placeholder="Describe what you observe on the found item..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8F8F4] border border-[#E8EBE7] text-sm focus:outline-none focus:border-[#176B4D]"
                    />
                  </div>
                ))}
                <button
                  type="submit"
                  disabled={submittingFinder}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#176B4D] text-white text-xs font-semibold hover:bg-[#11513A] disabled:opacity-60"
                >
                  {submittingFinder ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Comparing answers...
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      {match.finder_verification?.evaluation?.decision === 'Needs Clarification'
                        ? 'Submit Clarified Answers'
                        : 'Submit Physical Answers'}
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        )}

        <div className="flex items-center gap-2 text-xs text-[#747B75] bg-white border border-[#E8EBE7] rounded-xl p-3.5">
          <AlertCircle className="w-4 h-4 text-[#176B4D] shrink-0" />
          <span>
            AI matching scores are assistive only and never serve as standalone proof of ownership. Complete verification before arranging any handover.
          </span>
        </div>
      </div>
    </AppShell>
  );
};
