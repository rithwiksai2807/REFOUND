import React, { useEffect, useState } from 'react';
import { Save, ShieldCheck, UserCircle } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { useToast } from '../components/ToastProvider';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';

export const ProfilePage: React.FC = () => {
  const { profile, refreshProfile } = useAuth();
  const { pushToast } = useToast();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name || '');
      setPhone(profile.phone || '');
    }
  }, [profile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/profile/me', {
        method: 'PATCH',
        body: JSON.stringify({
          full_name: fullName.trim(),
          phone: phone.trim() || null,
        }),
      });
      await refreshProfile();
      pushToast({ title: 'Profile settings saved', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Update failed', description: String(err), variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      title="User Profile & Preferences"
      subtitle="Manage your contact details and account security."
    >
      <div className="max-w-xl bg-white border border-[#E8EBE7] rounded-3xl p-6 sm:p-8 shadow-subtle space-y-6">
        <div className="flex items-center gap-3.5 pb-4 border-b border-[#E8EBE7]">
          <div className="w-12 h-12 rounded-2xl bg-[#DDF3E8] text-[#176B4D] flex items-center justify-center">
            <UserCircle className="w-6 h-6" aria-hidden="true" />
          </div>
          <div>
            <p className="font-display font-bold text-base text-[#202522]">
              {profile?.full_name || 'RE:FOUND Member'}
            </p>
            <p className="text-xs text-[#59605A]">{profile?.email}</p>
          </div>
          <span className="ml-auto px-3 py-1 rounded-full bg-[#F8F8F4] border border-[#E8EBE7] text-xs font-semibold capitalize text-[#202522]">
            {profile?.role || 'user'}
          </span>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="profile-fullname" className="block text-xs font-semibold text-[#202522] mb-1.5">
              Full Name
            </label>
            <input
              id="profile-fullname"
              type="text"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8EBE7] bg-[#F8F8F4]/60 text-sm focus:outline-none focus:border-[#176B4D]"
            />
          </div>

          <div>
            <label htmlFor="profile-phone" className="block text-xs font-semibold text-[#202522] mb-1.5">
              Phone Number (kept private)
            </label>
            <input
              id="profile-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8EBE7] bg-[#F8F8F4]/60 text-sm focus:outline-none focus:border-[#176B4D]"
            />
          </div>

          <div className="pt-2 flex items-center justify-between">
            <span className="text-[11px] text-[#59605A] flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-[#176B4D]" aria-hidden="true" />
              Role permissions are server-enforced in Firestore.
            </span>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#176B4D] text-white text-sm font-semibold hover:bg-[#11513A]"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </AppShell>
  );
};
