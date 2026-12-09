import React, { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Clock, Handshake, MapPin, ShieldCheck } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { SkeletonCard, StatusBadge } from '../components/StatusBadge';
import { useToast } from '../components/ToastProvider';
import { apiRequest } from '../lib/api';
import { RecoveryRequest } from '../types';

interface RecoveryCase {
  match_id: string;
  overall_score: number;
  confidence_level: string;
  match_status: string;
  userRole: 'owner' | 'finder';
  lost_report: { item_name: string; location_description: string } | null;
  found_report: { item_name: string; location_description: string; storage_status?: string | null } | null;
  recovery: RecoveryRequest | null;
}

interface SafeHub {
  name: string;
  description: string;
  latitude: number;
  longitude: number;
}

const RECOVERY_STEPS = [
  'Match Identified',
  'Verification Pending',
  'Ownership Verified',
  'Handover Requested',
  'Handover Scheduled',
  'Successfully Recovered',
] as const;

export const RecoveryCenterPage: React.FC = () => {
  const [cases, setCases] = useState<RecoveryCase[]>([]);
  const [hubs, setHubs] = useState<SafeHub[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedHub, setSelectedHub] = useState<Record<string, string>>({});
  const [scheduledTime, setScheduledTime] = useState<Record<string, string>>({});
  const { pushToast } = useToast();

  const loadData = async () => {
    setLoading(true);
    try {
      const [casesRes, hubsRes] = await Promise.all([
        apiRequest<{ cases: RecoveryCase[] }>('/recovery/my'),
        apiRequest<{ hubs: SafeHub[] }>('/recovery/hubs'),
      ]);
      setCases(casesRes.cases);
      setHubs(hubsRes.hubs);
    } catch (err) {
      pushToast({ title: 'Failed to load recovery cases', description: String(err), variant: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleRequestHandover = async (matchId: string) => {
    const location = selectedHub[matchId] || hubs[0]?.name || 'Central Library Security Desk';
    const hub = hubs.find((h) => h.name === location);
    try {
      await apiRequest('/recovery', {
        method: 'POST',
        body: JSON.stringify({
          match_id: matchId,
          handover_location: location,
          handover_latitude: hub?.latitude ?? null,
          handover_longitude: hub?.longitude ?? null,
          is_safe_hub: Boolean(hub),
          scheduled_at: scheduledTime[matchId] ? new Date(scheduledTime[matchId]).toISOString() : null,
        }),
      });
      pushToast({ title: 'Handover request created', variant: 'success' });
      loadData();
    } catch (err) {
      pushToast({ title: 'Request failed', description: String(err), variant: 'error' });
    }
  };

  const handleAdvance = async (
    recoveryId: string,
    action: 'schedule' | 'confirm_handover' | 'complete' | 'reject_request'
  ) => {
    try {
      await apiRequest(`/recovery/${recoveryId}/advance`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      pushToast({ title: 'Recovery timeline updated', variant: 'success' });
      loadData();
    } catch (err) {
      pushToast({ title: 'Action failed', description: String(err), variant: 'error' });
    }
  };

  return (
    <AppShell
      title="Recovery Center"
      subtitle="Coordinate safe institutional handovers and confirm successful returns."
    >
      {loading ? (
        <SkeletonCard lines={5} />
      ) : cases.length === 0 ? (
        <div className="bg-white border border-[#E8EBE7] rounded-3xl p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#DDF3E8] text-[#176B4D] flex items-center justify-center mx-auto">
            <Handshake className="w-6 h-6" />
          </div>
          <h2 className="font-display text-lg font-bold text-[#202522]">No verified recovery cases yet</h2>
          <p className="text-sm text-[#747B75] max-w-md mx-auto">
            Verified matches appear here so both the owner and finder can schedule a safe handover at a staffed hub.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {cases.map((c) => {
            const currentStatus = c.recovery?.recovery_status || 'Ownership Verified';
            const stepIdx = RECOVERY_STEPS.indexOf(currentStatus as (typeof RECOVERY_STEPS)[number]);

            return (
              <div
                key={c.match_id}
                className="bg-white border border-[#E8EBE7] rounded-3xl p-6 shadow-subtle space-y-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E8EBE7]">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-lg font-bold text-[#202522]">
                        {c.lost_report?.item_name || c.found_report?.item_name}
                      </h2>
                      <span className="px-2 py-0.5 rounded-full bg-[#F8F8F4] border border-[#E8EBE7] text-[11px] font-semibold uppercase text-[#747B75]">
                        Your role: {c.userRole}
                      </span>
                    </div>
                    <p className="text-xs text-[#747B75] mt-1">
                      Custody: {c.found_report?.storage_status?.replace(/_/g, ' ') || 'With finder'}
                    </p>
                  </div>
                  <StatusBadge status={currentStatus} />
                </div>

                {/* Progress Stepper */}
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                  {RECOVERY_STEPS.map((st, idx) => {
                    const done = idx <= stepIdx;
                    return (
                      <div
                        key={st}
                        className={`p-2.5 rounded-xl border text-[11px] font-semibold ${
                          done
                            ? 'bg-[#DDF3E8] border-[#176B4D]/25 text-[#176B4D]'
                            : 'bg-[#F8F8F4] border-[#E8EBE7] text-[#747B75]'
                        }`}
                      >
                        {st}
                      </div>
                    );
                  })}
                </div>

                {!c.recovery ? (
                  <div className="bg-[#F8F8F4] border border-[#E8EBE7] rounded-2xl p-5 space-y-4">
                    <h3 className="font-display font-bold text-sm text-[#202522] flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-[#176B4D]" />
                      Propose Safe Handover Point
                    </h3>
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#202522] mb-1">
                          Recommended Institutional Hub
                        </label>
                        <select
                          value={selectedHub[c.match_id] || hubs[0]?.name || ''}
                          onChange={(e) =>
                            setSelectedHub((prev) => ({ ...prev, [c.match_id]: e.target.value }))
                          }
                          className="w-full px-3 py-2.5 rounded-xl border border-[#E8EBE7] bg-white text-sm"
                        >
                          {hubs.map((h) => (
                            <option key={h.name} value={h.name}>
                              {h.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#202522] mb-1">
                          Preferred Date &amp; Time
                        </label>
                        <input
                          type="datetime-local"
                          value={scheduledTime[c.match_id] || ''}
                          onChange={(e) =>
                            setScheduledTime((prev) => ({ ...prev, [c.match_id]: e.target.value }))
                          }
                          className="w-full px-3 py-2.5 rounded-xl border border-[#E8EBE7] bg-white text-sm"
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRequestHandover(c.match_id)}
                      className="px-5 py-2.5 rounded-xl bg-[#176B4D] text-white text-xs font-semibold hover:bg-[#11513A]"
                    >
                      Request Safe Handover
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="grid sm:grid-cols-3 gap-3 text-xs">
                      <div className="p-3.5 rounded-xl bg-[#F8F8F4] border border-[#E8EBE7]">
                        <div className="text-[#747B75] flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-[#176B4D]" /> Handover Point
                        </div>
                        <div className="font-bold text-[#202522] mt-1">{c.recovery.handover_location}</div>
                      </div>
                      <div className="p-3.5 rounded-xl bg-[#F8F8F4] border border-[#E8EBE7]">
                        <div className="text-[#747B75] flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-[#176B4D]" /> Scheduled For
                        </div>
                        <div className="font-bold text-[#202522] mt-1">
                          {c.recovery.scheduled_at
                            ? new Date(c.recovery.scheduled_at).toLocaleString()
                            : 'Flexible / Pending'}
                        </div>
                      </div>
                      <div className="p-3.5 rounded-xl bg-[#F8F8F4] border border-[#E8EBE7]">
                        <div className="text-[#747B75]">Confirmations</div>
                        <div className="font-bold text-[#202522] mt-1">
                          Owner: {c.recovery.owner_confirmed ? 'Confirmed' : 'Pending'} · Finder:{' '}
                          {c.recovery.finder_confirmed ? 'Confirmed' : 'Pending'}
                        </div>
                      </div>
                    </div>

                    {c.recovery.recovery_status !== 'Successfully Recovered' && (
                      <div className="flex flex-wrap gap-2.5">
                        {c.recovery.recovery_status === 'Handover Requested' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleAdvance(c.recovery!.id, 'schedule')}
                              className="px-4 py-2 rounded-xl bg-[#176B4D] text-white text-xs font-semibold hover:bg-[#11513A]"
                            >
                              Accept &amp; Schedule Handover
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAdvance(c.recovery!.id, 'reject_request')}
                              className="px-4 py-2 rounded-xl bg-white border border-[#E8EBE7] text-xs font-semibold text-[#747B75] hover:text-rose-700"
                            >
                              Propose Different Time/Place
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => handleAdvance(c.recovery!.id, 'confirm_handover')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#DDF3E8] text-[#176B4D] text-xs font-bold hover:bg-[#cdebd9]"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Confirm Item Handover
                        </button>
                      </div>
                    )}

                    {/* Timestamped Activity History */}
                    {c.recovery.activity_history?.length > 0 && (
                      <div className="pt-3 border-t border-[#E8EBE7]">
                        <p className="text-xs font-bold text-[#747B75] mb-2 flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5" /> Activity Timeline
                        </p>
                        <div className="space-y-2">
                          {c.recovery.activity_history.map((ev, i) => (
                            <div key={i} className="flex items-start justify-between gap-4 text-xs">
                              <div>
                                <span className="font-semibold text-[#202522]">{ev.status}:</span>{' '}
                                <span className="text-[#747B75]">{ev.note}</span>
                              </div>
                              <span className="text-[11px] font-numeric text-[#747B75] shrink-0">
                                {new Date(ev.timestamp).toLocaleString()}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </AppShell>
  );
};
