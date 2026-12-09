import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { SkeletonCard, StatusBadge } from '../components/StatusBadge';
import { useToast } from '../components/ToastProvider';
import { apiRequest } from '../lib/api';
import { VerificationSession } from '../types';

export const VerificationPage: React.FC = () => {
  const { matchId } = useParams<{ matchId: string }>();
  const [session, setSession] = useState<VerificationSession | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { pushToast } = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    if (!matchId) return;
    apiRequest<{ session: VerificationSession }>('/verifications/start', {
      method: 'POST',
      body: JSON.stringify({ match_id: matchId }),
    })
      .then((res) => {
        setSession(res.session);
        const initial: Record<string, string> = {};
        res.session.questions.forEach((q) => {
          const prev = res.session.responses?.find((r) => r.question_id === q.id);
          initial[q.id] = prev?.answer || '';
        });
        setAnswers(initial);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not start verification'))
      .finally(() => setLoading(false));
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
          title: 'Ownership Verified!',
          description: 'You can now arrange a safe handover in the Recovery Center.',
          variant: 'success',
        });
      } else {
        pushToast({
          title: `Status: ${res.session.verification_status}`,
          description: res.session.ai_evaluation?.reasoning || 'Response recorded.',
          variant: 'info',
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

  return (
    <AppShell
      title="Secure Ownership Verification"
      subtitle="Answer private challenge questions generated from confidential item records."
    >
      {loading ? (
        <SkeletonCard lines={5} />
      ) : error ? (
        <div className="bg-white border border-rose-200 rounded-2xl p-6 space-y-3">
          <p className="text-sm font-semibold text-rose-700">{error}</p>
          <Link to="/matches" className="text-xs font-semibold text-[#176B4D] hover:underline">
            Return to AI Matching Center
          </Link>
        </div>
      ) : session ? (
        <div className="max-w-2xl mx-auto space-y-6">
          <div className="bg-white border border-[#E8EBE7] rounded-3xl p-6 sm:p-8 shadow-subtle space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E8EBE7]">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#DDF3E8] text-[#176B4D] flex items-center justify-center">
                  <Lock className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-sm font-bold text-[#202522]">Verification Challenge</p>
                  <p className="text-xs text-[#747B75] font-numeric">
                    Attempt {session.attempt_count} of {session.max_attempts}
                  </p>
                </div>
              </div>
              <StatusBadge status={session.verification_status} />
            </div>

            {session.verification_status === 'Verified' ? (
              <div className="bg-[#DDF3E8]/60 border border-[#176B4D]/20 rounded-2xl p-5 space-y-3">
                <div className="flex items-center gap-2 text-[#176B4D] font-bold text-sm">
                  <CheckCircle2 className="w-5 h-5" />
                  Ownership Confirmed
                </div>
                <p className="text-xs text-[#202522] leading-relaxed">
                  {session.ai_evaluation?.reasoning || 'Your identifying responses matched the confidential item record.'}
                </p>
                <button
                  type="button"
                  onClick={() => navigate('/recovery')}
                  className="px-5 py-2.5 rounded-xl bg-[#176B4D] text-white text-xs font-semibold hover:bg-[#11513A]"
                >
                  Proceed to Recovery Center
                </button>
              </div>
            ) : (
              <>
                {session.ai_evaluation && (
                  <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs text-amber-900 space-y-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4" />
                      Last Evaluation ({session.verification_status})
                    </div>
                    <p>{session.ai_evaluation.reasoning}</p>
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
                      <label className="block text-sm font-semibold text-[#202522]">{q.prompt}</label>
                      <textarea
                        rows={3}
                        required
                        disabled={session.attempt_count >= session.max_attempts}
                        value={answers[q.id] || ''}
                        onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                        placeholder="Provide specific details only the owner would know..."
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8EBE7] bg-[#F8F8F4]/60 text-sm focus:outline-none focus:border-[#176B4D]"
                      />
                    </div>
                  ))}

                  <div className="flex items-center justify-between pt-2">
                    <span className="text-[11px] text-[#747B75]">
                      Expected answers are never exposed. Uncertain claims route to admin review.
                    </span>
                    <button
                      type="submit"
                      disabled={submitting || session.attempt_count >= session.max_attempts}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#176B4D] text-white text-sm font-semibold hover:bg-[#11513A] disabled:opacity-50"
                    >
                      <ShieldCheck className="w-4 h-4" />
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
