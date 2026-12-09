import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, ExternalLink } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { SkeletonCard } from '../components/StatusBadge';
import { useToast } from '../components/ToastProvider';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { NotificationItem } from '../types';

export const NotificationsPage: React.FC = () => {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const { refreshUnreadCount } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const load = () => {
    setLoading(true);
    apiRequest<{ notifications: NotificationItem[] }>('/notifications')
      .then((res) => setItems(res.notifications))
      .catch((err) =>
        pushToast({ title: 'Could not load notifications', description: String(err), variant: 'error' })
      )
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const markRead = async (item: NotificationItem) => {
    if (!item.is_read) {
      try {
        await apiRequest(`/notifications/${item.id}/read`, { method: 'PATCH' });
        void refreshUnreadCount();
        setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n)));
      } catch (err) {
        pushToast({ title: 'Could not update notification', description: String(err), variant: 'error' });
      }
    }
    if (item.related_entity_type === 'match' && item.related_entity_id) {
      navigate(`/matches/${item.related_entity_id}`);
    } else if (item.related_entity_type === 'recovery') {
      navigate('/recovery');
    } else if (item.related_entity_type === 'verification') {
      navigate('/matches');
    }
  };

  const markAllRead = async () => {
    try {
      await apiRequest('/notifications/read-all', { method: 'POST' });
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
      void refreshUnreadCount();
      pushToast({ title: 'All notifications marked as read', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Failed to mark notifications read', description: String(err), variant: 'error' });
    }
  };

  return (
    <AppShell
      title="Notification Center"
      subtitle="Realtime match alerts, verification prompts, and recovery updates."
      actions={
        items.some((i) => !i.is_read) ? (
          <button
            type="button"
            onClick={markAllRead}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#E8EBE7] text-xs font-semibold text-[#202522] hover:border-[#176B4D]/40"
          >
            <CheckCheck className="w-4 h-4 text-[#176B4D]" />
            Mark All Read
          </button>
        ) : null
      }
    >
      {loading ? (
        <SkeletonCard lines={4} />
      ) : items.length === 0 ? (
        <div className="bg-white border border-[#E8EBE7] rounded-3xl p-12 text-center space-y-2">
          <Bell className="w-8 h-8 text-[#176B4D] mx-auto mb-2" />
          <p className="font-display font-bold text-base text-[#202522]">You&apos;re all caught up</p>
          <p className="text-xs text-[#59605A]">
            Match discoveries, verification results, and handover updates will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-3 max-w-3xl">
          {items.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => markRead(n)}
              className={`w-full text-left p-4 sm:p-5 rounded-2xl border transition-all flex items-start justify-between gap-4 ${
                n.is_read
                  ? 'bg-white border-[#E8EBE7]'
                  : 'bg-[#DDF3E8]/45 border-[#176B4D]/30 shadow-subtle'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  {!n.is_read && <span className="w-2 h-2 rounded-full bg-[#176B4D]" />}
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#176B4D]">
                    {n.notification_type}
                  </span>
                </div>
                <p className="text-sm font-bold text-[#202522]">{n.title}</p>
                <p className="text-xs text-[#747B75] leading-relaxed">{n.message}</p>
                <p className="text-[11px] font-numeric text-[#747B75] pt-1">
                  {new Date(n.created_at).toLocaleString()}
                </p>
              </div>
              <ExternalLink className="w-4 h-4 text-[#747B75] shrink-0 mt-1" />
            </button>
          ))}
        </div>
      )}
    </AppShell>
  );
};
