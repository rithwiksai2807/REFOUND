import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BellRing,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  GitCompareArrows,
  Handshake,
  Lock,
  MapPin,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { Navbar } from '../components/Navbar';
import { StatusBadge } from '../components/StatusBadge';
import { apiRequest } from '../lib/api';

interface PublicStatsResponse {
  configured: boolean;
  stats: {
    itemsReported: number;
    potentialMatches: number;
    itemsRecovered: number;
    activeUsers: number;
  };
  recentActivity: Array<{
    id: string;
    report_type: 'lost' | 'found';
    item_name: string;
    category: string;
    location_description: string;
    status: string;
    created_at: string;
  }>;
}

const AGENTS_DETAIL = [
  {
    name: 'Vision Agent',
    role: 'Multimodal Image Inspection',
    icon: Eye,
    inputs: 'Uploaded photographs + category hint',
    outputs: 'Object type, dominant colors, finish, visible marks & tags',
    description:
      'Uses Google Gemini vision capabilities to extract objective physical attributes from user photographs without fabricating hidden details.',
  },
  {
    name: 'Description Agent',
    role: 'Semantic Attribute Extraction',
    icon: FileText,
    inputs: 'Natural-language description, brand, colour & features',
    outputs: 'Canonical summary, normalized keywords, contradiction alerts',
    description:
      'Parses free-form text into structured attributes and flags internal inconsistencies such as conflicting colors or item types.',
  },
  {
    name: 'Location Agent',
    role: 'Geospatial Proximity Scoring',
    icon: MapPin,
    inputs: 'Latitude/longitude pairs & location labels',
    outputs: 'Geodesic distance (km) & proximity compatibility score',
    description:
      'Evaluates Haversine distance across campuses and transit zones while treating missing coordinates neutrally.',
  },
  {
    name: 'Temporal Agent',
    role: 'Timeline Plausibility Analysis',
    icon: Clock,
    inputs: 'Event dates & approximate times',
    outputs: 'Elapsed window & sequence plausibility score',
    description:
      'Verifies whether a found report occurs within a realistic recovery window relative to the reported time of loss.',
  },
  {
    name: 'Matching Agent',
    role: 'Weighted Evidence Fusion',
    icon: GitCompareArrows,
    inputs: 'Outputs from Vision, Description, Location & Temporal agents',
    outputs: 'Weighted compatibility score, conflicts & transparent explanation',
    description:
      'Combines configurable dimension weights across available evidence and assigns High, Medium, or Low confidence.',
  },
  {
    name: 'Verification Agent',
    role: 'Confidential Ownership Challenge',
    icon: Lock,
    inputs: 'Private identifying details (never exposed publicly)',
    outputs: 'Non-leaking security questions & claimant evaluation',
    description:
      'Generates tailored questions from confidential notes, evaluates responses, and escalates ambiguous claims for admin review.',
  },
  {
    name: 'Notification Agent',
    role: 'Deduplicated Realtime Alerts',
    icon: BellRing,
    inputs: 'Match, verification, and recovery state transitions',
    outputs: 'Deduplicated Firestore in-app notifications & badge alerts',
    description:
      'Notifies relevant owners and finders immediately while preventing duplicate alert fatigue.',
  },
  {
    name: 'Recovery Agent',
    role: 'Safe Handover Coordination',
    icon: Handshake,
    inputs: 'Verified match & mutually chosen institutional hub',
    outputs: 'Timestamped recovery timeline & dual-party confirmation',
    description:
      'Coordinates safe campus or institutional desk handovers and tracks every milestone through confirmed return.',
  },
];

export const LandingPage: React.FC = () => {
  const [statsData, setStatsData] = useState<PublicStatsResponse | null>(null);
  const [selectedAgentIdx, setSelectedAgentIdx] = useState(0);
  const [heroStage, setHeroStage] = useState<'analyzing' | 'matched' | 'notified'>('matched');
  const location = useLocation();

  useEffect(() => {
    if (!location.hash) return;
    const el = document.querySelector(location.hash);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  }, [location.hash]);

  useEffect(() => {
    apiRequest<PublicStatsResponse>('/public/stats')
      .then(setStatsData)
      .catch(() =>
        setStatsData({
          configured: false,
          stats: { itemsReported: 0, potentialMatches: 0, itemsRecovered: 0, activeUsers: 0 },
          recentActivity: [],
        })
      );
  }, []);

  useEffect(() => {
    const stages: Array<'analyzing' | 'matched' | 'notified'> = ['analyzing', 'matched', 'notified'];
    let idx = 1;
    const timer = setInterval(() => {
      idx = (idx + 1) % stages.length;
      setHeroStage(stages[idx]);
    }, 3600);
    return () => clearInterval(timer);
  }, []);

  const activeAgent = AGENTS_DETAIL[selectedAgentIdx];
  const ActiveAgentIcon = activeAgent.icon;

  return (
    <div className="min-h-screen bg-[#F8F8F4] text-[#202522]">
      <Navbar />

      <main id="main-content">
      {/* HERO SECTION */}
      <section className="relative overflow-hidden pt-12 pb-20 sm:pt-16 sm:pb-28">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-12 gap-12 lg:gap-10 items-center">
            {/* Left Copy */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45 }}
              className="lg:col-span-6 space-y-6"
            >
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#DDF3E8] border border-[#176B4D]/15 text-[#176B4D] text-xs font-semibold">
                <Sparkles className="w-3.5 h-3.5" />
                8-Agent Multimodal Belongings Recovery Network
              </div>

              <h1 className="font-display text-4xl sm:text-5xl lg:text-[54px] font-extrabold tracking-tight text-[#202522] leading-[1.08]">
                Lost Something?
                <br />
                <span className="text-[#176B4D]">Let&apos;s Bring It Back.</span>
              </h1>

              <p className="text-base sm:text-lg text-[#747B75] leading-relaxed max-w-xl">
                An intelligent recovery network that connects lost belongings with their rightful owners
                using AI-powered image recognition, smart matching and secure verification.
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-2">
                <Link
                  to="/report/lost"
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-[#176B4D] text-white font-semibold text-sm hover:bg-[#11513A] transition-all shadow-elevated"
                >
                  Report a Lost Item
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/report/found"
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-white border border-[#E8EBE7] text-[#202522] font-semibold text-sm hover:border-[#176B4D]/40 hover:bg-[#DDF3E8]/30 transition-all shadow-subtle"
                >
                  I Found Something
                </Link>
                <Link
                  to="/demo"
                  className="inline-flex items-center gap-1.5 px-4 py-3.5 text-sm font-semibold text-[#176B4D] hover:underline"
                >
                  Try Live AI Demo
                </Link>
              </div>

              <div className="pt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-[#747B75]">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#176B4D]" />
                  Private details never exposed publicly
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-[#176B4D]" />
                  Campus & transit safe handover hubs
                </span>
              </div>
            </motion.div>

            {/* Right Interactive Product Demonstration */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.1 }}
              className="lg:col-span-6"
            >
              <div className="bg-white border border-[#E8EBE7] rounded-3xl p-5 sm:p-7 shadow-card relative">
                {/* Header strip */}
                <div className="flex items-center justify-between gap-2 pb-4 mb-5 border-b border-[#E8EBE7]">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#C6F36B] ring-4 ring-[#DDF3E8]" />
                    <span className="text-xs font-semibold text-[#202522]">
                      RE:FOUND Matching Engine Preview
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {(['analyzing', 'matched', 'notified'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setHeroStage(st)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize transition-colors ${
                          heroStage === st
                            ? 'bg-[#176B4D] text-white'
                            : 'bg-[#F8F8F4] text-[#747B75] hover:text-[#202522]'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Lost & Found Report Cards + Animated Connection */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 relative">
                  {/* Lost Card */}
                  <div className="rounded-2xl border border-[#E8EBE7] bg-[#F8F8F4]/70 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-bold uppercase tracking-wide">
                        Lost Report
                      </span>
                      <span className="text-[11px] font-numeric text-[#747B75]">16:30</span>
                    </div>
                    <div className="h-24 rounded-xl bg-white border border-[#E8EBE7] flex items-center justify-center">
                      {/* Clean Backpack Illustration */}
                      <svg viewBox="0 0 80 64" className="w-16 h-14" fill="none">
                        <rect x="22" y="14" width="36" height="40" rx="10" fill="#202522" />
                        <path d="M32 14V10C32 7.8 33.8 6 36 6H44C46.2 6 48 7.8 48 10V14" stroke="#176B4D" strokeWidth="2.5" />
                        <rect x="27" y="29" width="26" height="17" rx="5" fill="#2F3632" stroke="#747B75" strokeWidth="1.2" />
                        <rect x="36" y="19" width="8" height="5" rx="1.5" fill="#C6F36B" />
                      </svg>
                    </div>
                    <div>
                      <p className="text-sm font-bold text-[#202522]">Matte Black Laptop Backpack</p>
                      <p className="text-xs text-[#747B75] mt-1 flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-[#176B4D]" />
                        Green Library West Alcove
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <span className="px-2 py-0.5 rounded-md bg-white border border-[#E8EBE7] text-[10px] font-medium text-[#747B75]">
                        Bellroy Nylon
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-white border border-[#E8EBE7] text-[10px] font-medium text-[#747B75]">
                        Mountain Patch
                      </span>
                    </div>
                  </div>

                  {/* Found Card */}
                  <div className="rounded-2xl border border-[#E8EBE7] bg-[#F8F8F4]/70 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#DDF3E8] text-[#176B4D] text-[11px] font-bold uppercase tracking-wide">
                        Found Report
                      </span>
                      <span className="text-[11px] font-numeric text-[#747B75]">18:15</span>
                    </div>
                    <div className="h-24 rounded-xl bg-white border border-[#E8EBE7] flex items-center justify-center">
                      {/* Found Backpack Angle Variant */}
                      <svg viewBox="0 0 80 64" className="w-16 h-14" fill="none">
                        <rect x="24" y="15" width="32" height="39" rx="9" fill="#29302C" />
                        <path d="M33 15V11C33 8.8 34.8 7 37 7H43C45.2 7 47 8.8 47 11V15" stroke="#176B4D" strokeWidth="2.5" />
                        <circle cx="40" cy="23" r="3" fill="#C6F36B" />
                        <path d="M28 36H52" stroke="#176B4D" strokeWidth="2" strokeLinecap="round" />
                      </svg>
                    </div>
                    <div>
                      <p className="text-sm font-bold text-[#202522]">Dark Nylon Commuter Bag</p>
                      <p className="text-xs text-[#747B75] mt-1 flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-[#176B4D]" />
                        Library East Bike Racks (50m)
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <span className="px-2 py-0.5 rounded-md bg-white border border-[#E8EBE7] text-[10px] font-medium text-[#747B75]">
                        Brass Zippers
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-white border border-[#E8EBE7] text-[10px] font-medium text-[#747B75]">
                        At Security Desk
                      </span>
                    </div>
                  </div>
                </div>

                {/* Animated SVG Connection Bridge */}
                <div className="my-4 px-2">
                  <svg viewBox="0 0 400 28" className="w-full h-7 overflow-visible" aria-hidden="true">
                    <line
                      x1="60"
                      y1="14"
                      x2="340"
                      y2="14"
                      stroke="#E8EBE7"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />
                    <motion.line
                      x1="60"
                      y1="14"
                      x2="340"
                      y2="14"
                      stroke="#176B4D"
                      strokeWidth="2.5"
                      strokeDasharray="8 6"
                      animate={{ strokeDashoffset: [28, 0] }}
                      transition={{ repeat: Infinity, duration: 1.4, ease: 'linear' }}
                    />
                    <circle cx="60" cy="14" r="5" fill="#176B4D" />
                    <circle cx="340" cy="14" r="5" fill="#176B4D" />
                    <rect x="148" y="2" width="104" height="24" rx="12" fill="#DDF3E8" stroke="#176B4D" strokeOpacity="0.25" />
                    <text
                      x="200"
                      y="17.5"
                      textAnchor="middle"
                      fill="#176B4D"
                      fontSize="10.5"
                      fontWeight="700"
                      fontFamily="Space Grotesk, sans-serif"
                    >
                      {heroStage === 'analyzing' ? 'AGENTS SCORING...' : 'MATCH CONFIDENCE 91%'}
                    </text>
                  </svg>
                </div>

                {/* Bottom Dynamic Match / Notification Bar */}
                <div className="rounded-2xl border border-[#176B4D]/20 bg-[#DDF3E8]/55 p-4 flex items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-[#176B4D] text-[#C6F36B] flex items-center justify-center shrink-0">
                      {heroStage === 'notified' ? (
                        <BellRing className="w-4 h-4" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4" />
                      )}
                    </div>
                    <div>
                      <p className="text-xs font-bold text-[#176B4D] uppercase tracking-wider">
                        {heroStage === 'analyzing'
                          ? 'Vision + Location + Temporal Pipeline'
                          : heroStage === 'matched'
                          ? 'High Confidence Candidate Identified'
                          : 'Owner Notified — Verification Ready'}
                      </p>
                      <p className="text-xs text-[#202522] mt-0.5 leading-relaxed">
                        {heroStage === 'analyzing'
                          ? 'Comparing nylon texture, embroidered patch, 50m geodesic proximity, and 105-min window.'
                          : heroStage === 'matched'
                          ? 'Visual 89% · Description 92% · Location 98% · Temporal 94% — Confidential pocket check ready.'
                          : 'Private verification prompt sent: confirm the item inside the front mesh pocket before handover.'}
                      </p>
                    </div>
                  </div>
                  <Link
                    to="/demo"
                    className="shrink-0 px-3 py-2 rounded-xl bg-white border border-[#E8EBE7] text-xs font-semibold text-[#176B4D] hover:bg-[#176B4D] hover:text-white transition-colors"
                  >
                    Run Live
                  </Link>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* D. IMPACT STATISTICS (Real Database-Derived Only) */}
      <section className="py-10 border-y border-[#E8EBE7] bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#747B75]">
              Live Network Telemetry
            </span>
            <span className="text-xs text-[#59605A]">
              {statsData?.configured
                ? 'Derived directly from live Cloud Firestore records (demo items excluded)'
                : 'Connect Firebase in .env to stream live deployment statistics'}
            </span>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
            {[
              { label: 'Items Reported', value: statsData?.stats.itemsReported ?? 0 },
              { label: 'Potential Matches Identified', value: statsData?.stats.potentialMatches ?? 0 },
              { label: 'Items Successfully Recovered', value: statsData?.stats.itemsRecovered ?? 0 },
              { label: 'Active Users', value: statsData?.stats.activeUsers ?? 0 },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-2xl border border-[#E8EBE7] bg-[#F8F8F4]/60 px-5 py-4"
              >
                <div className="font-numeric text-2xl sm:text-3xl font-bold text-[#202522]">
                  {stat.value.toLocaleString()}
                </div>
                <div className="text-xs sm:text-sm text-[#747B75] mt-1 font-medium">{stat.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* A. HOW IT WORKS */}
      <section id="how-it-works" className="py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-12">
            <span className="text-xs font-bold uppercase tracking-wider text-[#176B4D]">
              How It Works
            </span>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#202522] mt-2">
              Four structured stages from loss to verified return.
            </h2>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                step: '01',
                title: 'Report',
                desc: 'Upload photographs, pin coordinates on the map, and record private identifying details.',
                icon: Upload,
              },
              {
                step: '02',
                title: 'Discover',
                desc: 'Eight specialized AI agents analyze vision, semantics, proximity, and time windows to surface matches.',
                icon: Sparkles,
              },
              {
                step: '03',
                title: 'Verify',
                desc: 'The Verification Agent generates non-leaking challenge questions from confidential details.',
                icon: ShieldCheck,
              },
              {
                step: '04',
                title: 'Recover',
                desc: 'Coordinate a safe handover at an institutional desk with dual-party confirmation.',
                icon: Handshake,
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="bg-white border border-[#E8EBE7] rounded-2xl p-6 shadow-subtle hover:shadow-card transition-shadow"
                >
                  <div className="flex items-center justify-between mb-5">
                    <div className="w-10 h-10 rounded-xl bg-[#DDF3E8] text-[#176B4D] flex items-center justify-center">
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="font-numeric text-sm font-bold text-[#747B75]">{item.step}</span>
                  </div>
                  <h3 className="font-display text-lg font-bold text-[#202522]">{item.title}</h3>
                  <p className="text-sm text-[#747B75] mt-2 leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* B. RE:FOUND INTELLIGENCE (Interactive Multi-Agent Visual) */}
      <section id="intelligence" className="py-20 bg-white border-y border-[#E8EBE7]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
            <div className="max-w-2xl">
              <span className="text-xs font-bold uppercase tracking-wider text-[#176B4D]">
                RE:FOUND Intelligence
              </span>
              <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#202522] mt-2">
                Eight coordinated AI agents. Zero guesswork.
              </h2>
              <p className="text-[#747B75] mt-3 text-base">
                Every submission executes a transparent, auditable agent pipeline with explicit evidence
                coverage and deterministic fallback protection.
              </p>
            </div>
            <Link
              to="/demo"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#DDF3E8] text-[#176B4D] text-sm font-semibold hover:bg-[#cdebd9] transition-colors self-start"
            >
              Inspect Pipeline Live
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid lg:grid-cols-12 gap-6 items-start">
            {/* Agent Selector Grid */}
            <div className="lg:col-span-7 grid sm:grid-cols-2 gap-3">
              {AGENTS_DETAIL.map((agent, idx) => {
                const Icon = agent.icon;
                const active = idx === selectedAgentIdx;
                return (
                  <button
                    key={agent.name}
                    type="button"
                    onClick={() => setSelectedAgentIdx(idx)}
                    className={`text-left p-4 rounded-2xl border transition-all flex items-start gap-3.5 ${
                      active
                        ? 'bg-[#176B4D] text-white border-[#176B4D] shadow-elevated'
                        : 'bg-[#F8F8F4]/70 text-[#202522] border-[#E8EBE7] hover:bg-white'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        active ? 'bg-[#C6F36B] text-[#202522]' : 'bg-white border border-[#E8EBE7] text-[#176B4D]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-display font-bold text-sm">{agent.name}</div>
                      <div className={`text-xs mt-0.5 ${active ? 'text-[#DDF3E8]' : 'text-[#747B75]'}`}>
                        {agent.role}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Selected Agent Inspector */}
            <div className="lg:col-span-5 bg-[#F8F8F4] border border-[#E8EBE7] rounded-3xl p-6 sm:p-7 space-y-5">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[#176B4D] text-[#C6F36B] flex items-center justify-center">
                  <ActiveAgentIcon className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[11px] font-numeric font-bold uppercase tracking-wider text-[#176B4D]">
                    Agent 0{selectedAgentIdx + 1} / 08
                  </span>
                  <h3 className="font-display text-xl font-bold text-[#202522]">{activeAgent.name}</h3>
                </div>
              </div>

              <p className="text-sm text-[#202522] leading-relaxed">{activeAgent.description}</p>

              <div className="space-y-3 pt-2 border-t border-[#E8EBE7]">
                <div className="bg-white border border-[#E8EBE7] rounded-xl p-3.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#747B75]">Inputs</div>
                  <div className="text-xs font-medium text-[#202522] mt-1">{activeAgent.inputs}</div>
                </div>
                <div className="bg-white border border-[#E8EBE7] rounded-xl p-3.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#747B75]">
                    Structured Outputs
                  </div>
                  <div className="text-xs font-medium text-[#202522] mt-1">{activeAgent.outputs}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* C. LIVE RECOVERY ACTIVITY (Real DB Activity Only) */}
      <section className="py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-[#176B4D]">
                Live Activity Feed
              </span>
              <h2 className="font-display text-3xl font-bold text-[#202522] mt-1.5">
                Recent Network Reports
              </h2>
            </div>
            <Link
              to="/explore"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#176B4D] hover:underline"
            >
              Browse all public reports
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          {statsData && statsData.recentActivity.length > 0 ? (
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {statsData.recentActivity.map((item) => (
                <div
                  key={item.id}
                  className="bg-white border border-[#E8EBE7] rounded-2xl p-4 shadow-subtle space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                        item.report_type === 'lost'
                          ? 'bg-amber-50 text-amber-800'
                          : 'bg-[#DDF3E8] text-[#176B4D]'
                      }`}
                    >
                      {item.report_type}
                    </span>
                    <StatusBadge status={item.status} />
                  </div>
                  <h3 className="font-display font-bold text-sm text-[#202522] truncate">
                    {item.item_name}
                  </h3>
                  <p className="text-xs text-[#747B75] truncate flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-[#176B4D] shrink-0" />
                    {item.location_description}
                  </p>
                  <div className="text-[11px] text-[#747B75] pt-1 border-t border-[#E8EBE7] flex justify-between">
                    <span>{item.category}</span>
                    <span>{new Date(item.created_at).toLocaleDateString()}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="bg-white border border-[#E8EBE7] rounded-3xl p-8 sm:p-10 text-center max-w-3xl mx-auto">
              <div className="w-12 h-12 rounded-2xl bg-[#DDF3E8] text-[#176B4D] flex items-center justify-center mx-auto mb-4">
                <Sparkles className="w-6 h-6" />
              </div>
              <h3 className="font-display text-lg font-bold text-[#202522]">
                No live production reports yet
              </h3>
              <p className="text-sm text-[#747B75] mt-2 max-w-lg mx-auto leading-relaxed">
                RE:FOUND never displays synthetic or fabricated activity in its live feed. Submit a real
                lost or found item report, or explore the isolated Demonstration Mode to watch all 8 AI
                agents run on sample scenarios.
              </p>
              <div className="flex flex-wrap justify-center gap-3 mt-6">
                <Link
                  to="/report/lost"
                  className="px-4 py-2.5 rounded-xl bg-[#176B4D] text-white text-sm font-semibold hover:bg-[#11513A] transition-colors"
                >
                  Submit First Report
                </Link>
                <Link
                  to="/demo"
                  className="px-4 py-2.5 rounded-xl bg-[#F8F8F4] border border-[#E8EBE7] text-[#202522] text-sm font-semibold hover:border-[#176B4D]/40 transition-colors"
                >
                  Open AI Demo Sandbox
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* E. TRUST AND SAFETY */}
      <section className="py-20 bg-white border-t border-[#E8EBE7]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-12">
            <span className="text-xs font-bold uppercase tracking-wider text-[#176B4D]">
              Trust & Privacy Architecture
            </span>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#202522] mt-2">
              Designed so strangers never guess their way into someone else&apos;s belongings.
            </h2>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {[
              {
                title: 'Confidential Detail Isolation',
                desc: 'Private identifiers and exact storage locations are isolated via server-side sanitization and PostgreSQL Row Level Security — never shown on public feeds.',
                icon: Lock,
              },
              {
                title: 'Non-Leaking Verification',
                desc: 'Claimants answer targeted questions generated from private evidence, with attempt rate limits and mandatory human review for ambiguous claims.',
                icon: ShieldCheck,
              },
              {
                title: 'Safe Institutional Handovers',
                desc: 'Both parties coordinate handovers at staffed campus or transit hubs with timestamped logs and dual confirmation before closing a case.',
                icon: Handshake,
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.title}
                  className="rounded-2xl border border-[#E8EBE7] bg-[#F8F8F4]/60 p-6 space-y-3"
                >
                  <div className="w-10 h-10 rounded-xl bg-white border border-[#E8EBE7] text-[#176B4D] flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-lg font-bold text-[#202522]">{card.title}</h3>
                  <p className="text-sm text-[#747B75] leading-relaxed">{card.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* F. FINAL CTA */}
      <section className="py-20 px-4 sm:px-6 lg:px-8">
        <div className="max-w-5xl mx-auto rounded-3xl bg-[#176B4D] text-white p-8 sm:p-14 text-center relative overflow-hidden shadow-elevated">
          <div className="relative z-10 max-w-2xl mx-auto space-y-5">
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight">
              Your belongings are closer than you think.
            </h2>
            <p className="text-[#DDF3E8] text-base leading-relaxed">
              Join an intelligent recovery network built for universities, transit hubs, workplaces, and
              large public events.
            </p>
            <div className="flex flex-wrap justify-center gap-3.5 pt-2">
              <Link
                to="/report/lost"
                className="px-6 py-3.5 rounded-xl bg-[#C6F36B] text-[#202522] font-bold text-sm hover:brightness-95 transition-all"
              >
                Report a Lost Item
              </Link>
              <Link
                to="/report/found"
                className="px-6 py-3.5 rounded-xl bg-white/10 border border-white/20 text-white font-semibold text-sm hover:bg-white/20 transition-all"
              >
                Report a Found Item
              </Link>
            </div>
          </div>
        </div>
      </section>

      </main>

      {/* FOOTER */}
      <footer className="border-t border-[#E8EBE7] bg-white py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
          <BrandLogo size="md" showTagline />
          <div className="flex flex-wrap gap-6 text-sm text-[#747B75]">
            <Link to="/explore" className="hover:text-[#202522]">
              Explore Reports
            </Link>
            <Link to="/demo" className="hover:text-[#202522]">
              AI Matching Demo
            </Link>
            <Link to="/auth" className="hover:text-[#202522]">
              Sign In
            </Link>
            <a href="mailto:trust@refound.network" className="hover:text-[#202522]">
              trust@refound.network
            </a>
          </div>
          <div className="text-xs text-[#747B75]">
            &copy; {new Date().getFullYear()} RE:FOUND Recovery Systems. Built for trustworthy item recovery.
          </div>
        </div>
      </footer>
    </div>
  );
};
