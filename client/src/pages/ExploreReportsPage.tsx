import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, MapPin, Search, Shield } from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { SkeletonCard, StatusBadge } from '../components/StatusBadge';
import { apiRequest } from '../lib/api';
import { ITEM_CATEGORIES, ItemReport } from '../types';

export const ExploreReportsPage: React.FC = () => {
  const [reports, setReports] = useState<ItemReport[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [configured, setConfigured] = useState(true);
  const [typeFilter, setTypeFilter] = useState<'all' | 'lost' | 'found'>('all');
  const [category, setCategory] = useState<string>('All');
  const [query, setQuery] = useState('');

  const fetchReports = async (cursor?: string) => {
    if (cursor) setLoadingMore(true);
    else setLoading(true);

    try {
      const params = new URLSearchParams({ limit: '12' });
      if (typeFilter !== 'all') params.set('type', typeFilter);
      if (category !== 'All') params.set('category', category);
      if (query.trim()) params.set('q', query.trim());
      if (cursor) params.set('cursor', cursor);

      const res = await apiRequest<{
        configured: boolean;
        reports: ItemReport[];
        nextCursor: string | null;
      }>(`/public/reports?${params.toString()}`);

      setConfigured(res.configured);
      setReports((prev) => (cursor ? [...prev, ...res.reports] : res.reports));
      setNextCursor(res.nextCursor);
    } catch {
      if (!cursor) setReports([]);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    void fetchReports();
  }, [typeFilter, category]);

  return (
    <div className="min-h-screen bg-[#F8F8F4]">
      <Navbar />
      <main id="main-content" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-[#176B4D]">
              Public Directory
            </span>
            <h1 className="font-display text-3xl font-bold text-[#202522] mt-1">
              Explore Lost &amp; Found Reports
            </h1>
            <p className="text-sm text-[#59605A] mt-1 flex items-center gap-1.5">
              <Shield className="w-4 h-4 text-[#176B4D]" aria-hidden="true" />
              Confidential identifying details and private storage notes are hidden for owner protection.
            </p>
          </div>
          <div className="flex gap-2.5">
            <Link
              to="/report/lost"
              className="px-4 py-2.5 rounded-xl bg-[#176B4D] text-white text-sm font-semibold hover:bg-[#11513A] transition-colors"
            >
              Report Lost
            </Link>
            <Link
              to="/report/found"
              className="px-4 py-2.5 rounded-xl bg-white border border-[#E8EBE7] text-[#202522] text-sm font-semibold hover:border-[#176B4D]/40 transition-colors"
            >
              Report Found
            </Link>
          </div>
        </div>

        {/* Accessible Filter Bar */}
        <section
          aria-label="Filter public reports"
          className="bg-white border border-[#E8EBE7] rounded-2xl p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void fetchReports();
            }}
            className="flex-1 flex items-center gap-2 bg-[#F8F8F4] border border-[#E8EBE7] rounded-xl px-3 py-2"
          >
            <label htmlFor="explore-search" className="sr-only">
              Search reports
            </label>
            <Search className="w-4 h-4 text-[#59605A]" aria-hidden="true" />
            <input
              id="explore-search"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search item name, description, or location..."
              className="w-full bg-transparent text-sm text-[#202522] focus:outline-none"
            />
            <button
              type="submit"
              className="px-3 py-1 rounded-lg bg-[#176B4D] text-white text-xs font-semibold"
            >
              Search
            </button>
          </form>

          <div className="flex flex-wrap gap-2" role="group" aria-label="Report type filter">
            {(['all', 'lost', 'found'] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={typeFilter === t}
                onClick={() => setTypeFilter(t)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold capitalize border transition-colors ${
                  typeFilter === t
                    ? 'bg-[#176B4D] text-white border-[#176B4D]'
                    : 'bg-[#F8F8F4] text-[#59605A] border-[#E8EBE7] hover:text-[#202522]'
                }`}
              >
                {t === 'all' ? 'All Types' : t}
              </button>
            ))}

            <label htmlFor="explore-category" className="sr-only">
              Filter by category
            </label>
            <select
              id="explore-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="px-3 py-2 rounded-xl text-xs font-semibold bg-[#F8F8F4] border border-[#E8EBE7] text-[#202522]"
            >
              <option value="All">All Categories</option>
              {ITEM_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </section>

        {loading ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5" aria-busy="true">
            <SkeletonCard lines={4} />
            <SkeletonCard lines={4} />
            <SkeletonCard lines={4} />
          </div>
        ) : !configured ? (
          <div className="bg-white border border-[#E8EBE7] rounded-3xl p-10 text-center space-y-3">
            <h2 className="font-display text-lg font-bold text-[#202522]">
              Firestore Connection Pending
            </h2>
            <p className="text-sm text-[#59605A] max-w-md mx-auto">
              Configure your Firebase credentials in <code className="text-xs bg-[#F8F8F4] px-1.5 py-0.5 rounded">.env</code> to publish and search real lost &amp; found reports. You can try the AI matching pipeline right now in Demo Mode.
            </p>
            <Link
              to="/demo"
              className="inline-block mt-2 px-5 py-2.5 rounded-xl bg-[#176B4D] text-white text-sm font-semibold"
            >
              Open AI Demo Sandbox
            </Link>
          </div>
        ) : reports.length === 0 ? (
          <div className="bg-white border border-[#E8EBE7] rounded-3xl p-12 text-center space-y-2">
            <h2 className="font-display text-lg font-bold text-[#202522]">No matching reports found</h2>
            <p className="text-sm text-[#59605A]">
              Try clearing your filters or submit a new lost or found item report.
            </p>
          </div>
        ) : (
          <>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {reports.map((report) => (
                <article
                  key={report.id}
                  className="bg-white border border-[#E8EBE7] rounded-2xl overflow-hidden shadow-subtle hover:shadow-card transition-shadow flex flex-col"
                >
                  {report.images && report.images.length > 0 ? (
                    <img
                      src={report.images[0].image_url}
                      alt={`${report.item_name} photograph`}
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                      className="w-full h-44 object-cover border-b border-[#E8EBE7]"
                    />
                  ) : (
                    <div className="w-full h-36 bg-[#F8F8F4] border-b border-[#E8EBE7] flex items-center justify-center text-xs font-medium text-[#59605A]">
                      {report.category} · No photo uploaded
                    </div>
                  )}
                  <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                            report.report_type === 'lost'
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-[#DDF3E8] text-[#176B4D]'
                          }`}
                        >
                          {report.report_type}
                        </span>
                        <StatusBadge status={report.status} />
                      </div>
                      <h2 className="font-display font-bold text-base text-[#202522]">{report.item_name}</h2>
                      <p className="text-xs text-[#59605A] line-clamp-2 leading-relaxed">
                        {report.description}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-[#E8EBE7] space-y-1.5 text-xs text-[#59605A]">
                      <div className="flex items-center gap-1.5 truncate">
                        <MapPin className="w-3.5 h-3.5 text-[#176B4D] shrink-0" aria-hidden="true" />
                        <span className="truncate">{report.location_description}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-[#59605A]" aria-hidden="true" />
                          {report.event_date}
                        </span>
                        <span className="font-medium text-[#202522]">{report.category}</span>
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>

            {nextCursor && (
              <div className="flex justify-center pt-4">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => void fetchReports(nextCursor)}
                  className="px-6 py-2.5 rounded-xl bg-white border border-[#E8EBE7] text-sm font-semibold text-[#202522] hover:border-[#176B4D]"
                >
                  {loadingMore ? 'Loading...' : 'Load More Reports'}
                </button>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
};
