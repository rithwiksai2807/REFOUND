import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Info,
  Lock,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { SkeletonCard, StatusBadge } from '../components/StatusBadge';
import { useToast } from '../components/ToastProvider';
import { apiRequest } from '../lib/api';
import { MatchRecord, VerificationSession } from '../types';

export const VerificationPage: React.FC = () => {
  const { matchId } = useParams<{ matchId: string }>();
  const [session, setSession] = useState<VerificationSession | null>(null);
  const [match, setMatch] = useState<MatchRecord | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { pushToast } = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    if (!matchId) return;
    let active = true;

    Promise.all([
      apiRequest<{ session: VerificationSession }>('/verifications/start', {
        method: 'POST',
        body: JSON.stringify({ match_id: matchId }),
      }),
      apiRequest<{ match: MatchRecord }>(`/matches/${matchId}`).catch(() => null),
    ])
      .then(([verifRes, matchRes]) => {
        if (!active) return;
        setSession(verifRes.session);
        if (matchRes?.match) {
          setMatch(matchRes.match);
        }
        const initial: Record<string, string> = {};
        verifRes.session.questions.forEach((q) => {
          const prev = verifRes.session.responses?.find((r) => r.question_id === q.id);
          initial[q.id] = prev?.answer || '';
        });
        setAnswers(initial);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not start verification');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [matchId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;

    const responses = session.questions.map((q) => ({
      question_id: q.id,
      answer: (answers[q.id] || '').trim(),
    }));

    if (responses.some((r) => r.answer.length < 2)) {
      pushToast({ title: 'Please answer every security question', variant: 'error' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ session: VerificationSession }>(
        `/verifications/${session.id}/submit`,
        {
          method: 'POST',
          body: JSON.stringify({ responses }),
        }
      );
      setSession(res.session);

      if (res.session.verification_status === 'Verified') {
        pushToast({
          title: 'Verified — Ownership Details Match',
          description: 'You can now arrange a safe handover in the Recovery Center.',
          variant: 'success',
        });
      } else if (res.session.verification_status === 'Needs Manual Review') {
        pushToast({
          title: 'Needs Manual Review',
          description: 'An administrator must check your claim before handover.',
          variant: 'info',
        });
      } else {
        pushToast({
          title: 'Not Verified',
          description: 'The answers did not sufficiently match the private item record.',
          variant: 'error',
        });
      }
    } catch (err) {
      pushToast({
        title: 'Verification error',
        description: err instanceof Error ? err.message : 'Unable to evaluate answers',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const itemReport = match?.lost_report || match?.found_report || null;
  const itemImage =
    match?.lost_report?.images?.[0]?.image_url ||
    match?.found_report?.images?.[0]?.image_url ||
    null;
  const attemptsExhausted = session ? session.attempt_count >= session.max_attempts : false;
  const attemptsRemaining = session ? Math.max(0, session.max_attempts - session.attempt_count) : 0;

  return (
    <AppShell
      title="Secure Ownership Verification"
      subtitle="Verify that this matched belonging is yours before arranging a handover."
      actions={
        matchId ? (
          <Link
            to={`/matches/${matchId}`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#E8EBE7] text-xs font-semibold text-[#202522] hover:border-[#176B4D]/40"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Back to Match
          </Link>
        ) : undefined
      }
    >
      {loading ? (
        <SkeletonCard lines={5} />
      ) : error ? (
        <div role="alert" className="bg-white border border-rose-200 rounded-2xl p-6 space-y-3">
          <p className="text-sm font-semibold text-rose-700">{error}</p>
          <Link to="/matches" className="text-xs font-semibold text-[#176B4D] hover:underline">
            Return to AI Matching Center
          </Link>
        </div>
      ) : session ? (
        <div className="max-w-2xl mx-auto space-y-5">
          {/* Item Being Verified Context Card */}
          <div className="bg-white border border-[#E8EBE7] rounded-3xl p-5 shadow-subtle flex flex-wrap sm:flex-nowrap items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              {itemImage ? (
                <img
                  src={itemImage}
                  alt={itemReport?.item_name || 'Matched item'}
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                  className="w-14 h-14 rounded-2xl object-cover border border-[#E8EBE7] shrink-0"
                />
              ) : (
                <div className="w-14 h-14 rounded-2xl bg-[#DDF3E8] text-[#176B4D] flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5" aria-hidden="true" />
                </div>
              )}
              <div className="min-w-0 space-y-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#176B4D]">
                  Item Being Verified
                </span>
                <h2 className="font-display text-base sm:text-lg font-bold text-[#202522] truncate">
                  {itemReport?.item_name || `Matched Item (${session.match_id.slice(0, 8)})`}
                </h2>
                {itemReport && (
                  <p className="text-xs text-[#747B75] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span>{itemReport.category}</span>
                    {itemReport.colour && <span>· {itemReport.colour}</span>}
                    <span className="inline-flex items-center gap-1">
                      · <MapPin className="w-3 h-3 text-[#176B4D]" aria-hidden="true" />
                      {itemReport.location_description}
                    </span>
                  </p>
                )}
              </div>
            </div>

            {match && (
              <div className="shrink-0 flex sm:flex-col items-end gap-1.5">
                <span className="px-3 py-1 rounded-xl bg-[#DDF3E8] text-[#176B4D] font-numeric font-bold text-xs">
                  {Math.round(match.overall_score)}% Match
                </span>
                <StatusBadge status={match.confidence_level} />
              </div>
            )}
          </div>

          <div className="bg-white border border-[#E8EBE7] rounded-3xl p-6 sm:p-8 shadow-subtle space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E8EBE7]">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#DDF3E8] text-[#176B4D] flex items-center justify-center">
                  <Lock className="w-4 h-4" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-sm font-bold text-[#202522]">Ownership Verification Check</p>
                  <p className="text-xs text-[#747B75] font-numeric">
                    Attempt {session.attempt_count} of {session.max_attempts}
                  </p>
                </div>
              </div>
              <StatusBadge
                status={session.verification_status === 'Rejected' ? 'Not Verified' : session.verification_status}
                className={
                  session.verification_status === 'Rejected'
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : undefined
                }
              />
            </div>

            {session.verification_status === 'Verified' ? (
              <div className="bg-[#DDF3E8]/60 border border-[#176B4D]/25 rounded-2xl p-5 space-y-3">
                <div className="flex items-center gap-2 text-[#176B4D] font-bold text-sm">
                  <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                  Verified: Ownership Details Match
                </div>
                <p className="text-xs text-[#202522] leading-relaxed">
                  {session.ai_evaluation?.reasoning ||
                    'Your private identifying answers matched the confidential item record.'}
                </p>
                <p className="text-xs text-[#176B4D] font-medium">
                  Next step: Open the Recovery Center to select a safe handover point and schedule pickup with the finder.
                </p>
                <div className="flex flex-wrap gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => navigate('/recovery')}
                    className="px-5 py-2.5 rounded-xl bg-[#176B4D] text-white text-xs font-semibold hover:bg-[#11513A]"
                  >
                    Proceed to Recovery Center
                  </button>
                  <Link
                    to="/matches"
                    className="px-4 py-2.5 rounded-xl bg-white border border-[#E8EBE7] text-xs font-semibold text-[#202522]"
                  >
                    Back to AI Matching Center
                  </Link>
                </div>
              </div>
            ) : (
              <>
                {/* Beginner-Friendly Explanation Before Questions */}
                <div className="bg-[#DDF3E8]/55 border border-[#176B4D]/20 rounded-2xl p-4 sm:p-5 space-y-2.5 text-xs text-[#202522] leading-relaxed">
                  <div className="flex items-start gap-2.5">
                    <Info className="w-4 h-4 text-[#176B4D] shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="space-y-1.5">
                      <p className="font-semibold text-[#202522]">
                        A possible match was found! To protect the real owner, please answer these private
                        questions about your item. These details are not shown in the public report.
                      </p>
                      <p className="text-[#59605A]">
                        These questions are based on the private item details entered during the lost-item
                        report (and confidential recovery notes). Answer only what you genuinely know about the
                        item—avoid guessing.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Submission Result Card (Needs Manual Review or Not Verified) */}
                {(session.verification_status === 'Needs Manual Review' ||
                  session.verification_status === 'Rejected' ||
                  session.ai_evaluation) && (
                  <div
                    role="status"
                    className={`rounded-2xl p-4 text-xs space-y-2 border ${
                      session.verification_status === 'Rejected'
                        ? 'bg-rose-50 border-rose-200 text-rose-900'
                        : 'bg-amber-50 border-amber-200 text-amber-950'
                    }`}
                  >
                    <div className="font-bold flex items-center gap-1.5">
                      {session.verification_status === 'Rejected' ? (
                        <>
                          <XCircle className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
                          <span>Not Verified: The answers did not sufficiently match</span>
                        </>
                      ) : (
                        <>
                          <Clock className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
                          <span>Needs Manual Review: An admin must check the claim</span>
                        </>
                      )}
                    </div>
                    {session.ai_evaluation?.reasoning && <p>{session.ai_evaluation.reasoning}</p>}
                    <p className="font-medium">
                      {session.verification_status === 'Rejected'
                        ? attemptsExhausted
                          ? 'Next step: No automated attempts remain. Return to the AI Matching Center if this is not your item, or contact an administrator for assistance.'
                          : `Next step: Review your answers carefully and try again (${attemptsRemaining} attempt${
                              attemptsRemaining === 1 ? '' : 's'
                            } remaining), or reject the match in the AI Matching Center if it is not your item.`
                        : attemptsExhausted
                        ? 'Next step: All automated attempts have been used. Your claim is queued for an administrator to review—check Notifications for updates.'
                        : `Next step: An administrator can review this claim, or you can clarify details below using a remaining attempt (${attemptsRemaining} remaining).`}
                    </p>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-5">
                  {session.questions.map((q, idx) => (
                    <div key={q.id} className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#176B4D]">
                          Question {idx + 1} · {q.topic}
                        </span>
                      </div>
                      <label htmlFor={`verif-${q.id}`} className="block text-sm font-semibold text-[#202522]">
                        {q.prompt}
                      </label>
                      <textarea
                        id={`verif-${q.id}`}
                        rows={3}
                        required
                        disabled={attemptsExhausted}
                        value={answers[q.id] || ''}
                        onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                        placeholder="Answer only what you genuinely know from owning the item..."
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8EBE7] bg-[#F8F8F4]/60 text-sm focus:outline-none focus:border-[#176B4D] disabled:opacity-60"
                      />
                    </div>
                  ))}

                  {/* Outcome Legend */}
                  <div className="rounded-2xl bg-[#F8F8F4] border border-[#E8EBE7] p-3.5 text-[11px] text-[#59605A] space-y-1">
                    <p className="font-semibold text-[#202522]">What happens after you submit:</p>
                    <p>
                      <strong className="text-[#176B4D]">Verified:</strong> ownership details match—unlocks
                      Recovery Center handover.
                    </p>
                    <p>
                      <strong className="text-amber-800">Needs Manual Review:</strong> an admin must check the
                      claim before handover.
                    </p>
                    <p>
                      <strong className="text-rose-700">Not Verified:</strong> the answers did not sufficiently
                      match.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <span className="text-[11px] text-[#747B75] flex items-center gap-1.5">
                      <ShieldAlert className="w-3.5 h-3.5 text-[#176B4D] shrink-0" aria-hidden="true" />
                      Expected answers are never shown to protect ownership security.
                    </span>
                    <button
                      type="submit"
                      disabled={submitting || attemptsExhausted}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#176B4D] text-white text-sm font-semibold hover:bg-[#11513A] disabled:opacity-50"
                    >
                      <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                      {submitting ? 'Evaluating...' : 'Submit Answers'}
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      ) : null}
    </AppShell>
  );
};
