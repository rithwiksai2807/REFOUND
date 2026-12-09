import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Handshake,
  ImagePlus,
  Lock,
  MapPin,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { StatusBadge } from '../components/StatusBadge';
import { useToast } from '../components/ToastProvider';
import { apiRequest } from '../lib/api';

interface DemoScenarioReport {
  id: string;
  report_type: 'lost' | 'found';
  item_name: string;
  category: string;
  description: string;
  brand?: string;
  colour?: string;
  location_description: string;
  event_date: string;
  event_time?: string;
  sample_label: string;
  images?: { id: string; image_url: string }[];
}

interface AgentLogItem {
  agent_name: string;
  execution_status: string;
  engine: 'gemini_ai' | 'deterministic_algorithm' | 'deterministic_fallback';
  model_used: string;
  duration_ms: number;
  summary: string;
  error_message: string | null;
}

interface DemoRunResult {
  pairId: string;
  label: string;
  is_demo: boolean;
  lost_report: DemoScenarioReport;
  found_report: DemoScenarioReport;
  vision_outputs?: {
    lost: Record<string, unknown>;
    found: Record<string, unknown>;
  };
  location: { distance_km: number | null; location_score: number | null; proximity_label: string };
  temporal: { days_apart: number | null; temporal_score: number | null; notes: string };
  match: {
    overall_score: number;
    visual_score: number | null;
    description_score: number;
    category_score: number;
    location_score: number | null;
    temporal_score: number | null;
    evidence_coverage: number;
    confidence_level: string;
    matching_characteristics: string[];
    conflicting_characteristics: string[];
    missing_information: string[];
    explanation: string;
    recommended_action: string;
    used_fallback: boolean;
    error?: string;
  };
  verification_session: {
    id: string;
    questions: Array<{ id: string; prompt: string; topic: string }>;
  };
  agent_logs: AgentLogItem[];
  live_gemini_agents: number;
  fallback_agents: number;
}

interface GeminiStatusResponse {
  gemini_configured: boolean;
  gemini_reachable: boolean;
  model: string;
  error: string | null;
}

export const DemoModePage: React.FC = () => {
  const [scenarios, setScenarios] = useState<DemoScenarioReport[]>([]);
  const [safeHubs, setSafeHubs] = useState<Array<{ name: string; description: string }>>([]);
  const [geminiStatus, setGeminiStatus] = useState<GeminiStatusResponse | null>(null);
  const [checkingGemini, setCheckingGemini] = useState(false);

  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<DemoRunResult[] | null>(null);
  const [runMeta, setRunMeta] = useState<{
    gemini_live: boolean;
    api_errors: string[];
    model: string;
  } | null>(null);

  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoItemName, setPhotoItemName] = useState('');
  const [photoDesc, setPhotoDesc] = useState('');
  const [analyzingPhoto, setAnalyzingPhoto] = useState(false);
  const [photoAnalysis, setPhotoAnalysis] = useState<{
    vision: { engine: string; model_used: string; error: string | null; output: Record<string, unknown> };
    description: { engine: string; model_used: string; error: string | null; output: Record<string, unknown> };
  } | null>(null);

  const [answers, setAnswers] = useState<Record<string, Record<string, string>>>({});
  const [evalResult, setEvalResult] = useState<
    Record<string, { engine?: string; decision: string; confidence_score: number; reasoning: string }>
  >({});
  const [recoveryResult, setRecoveryResult] = useState<
    Record<string, { recovery_status: string; handover_location: string; timeline: Array<{ status: string; note: string }> }>
  >({});

  const { pushToast } = useToast();

  const checkGeminiStatus = async () => {
    setCheckingGemini(true);
    try {
      const status = await apiRequest<GeminiStatusResponse>('/demo/status');
      setGeminiStatus(status);
    } catch {
      setGeminiStatus(null);
    } finally {
      setCheckingGemini(false);
    }
  };

  useEffect(() => {
    apiRequest<{
      gemini_configured: boolean;
      gemini_model: string;
      scenarios: DemoScenarioReport[];
      safe_hubs: Array<{ name: string; description: string }>;
    }>('/demo/scenarios')
      .then((res) => {
        setScenarios(res.scenarios);
        setSafeHubs(res.safe_hubs);
      })
      .catch(() => {});

    void checkGeminiStatus();
  }, []);

  const runDemo = async () => {
    setRunning(true);
    setEvalResult({});
    setRecoveryResult({});
    try {
      const res = await apiRequest<{
        gemini_configured: boolean;
        gemini_live: boolean;
        model: string;
        api_errors: string[];
        results: DemoRunResult[];
      }>('/demo/run', { method: 'POST' });

      setResults(res.results);
      setRunMeta({
        gemini_live: res.gemini_live,
        api_errors: res.api_errors || [],
        model: res.model,
      });

      if (res.gemini_live && (!res.api_errors || res.api_errors.length === 0)) {
        pushToast({
          title: 'Live Gemini AI Matching Completed',
          description: `Vision, Description, Matching & Verification agents executed live via ${res.model}.`,
          variant: 'success',
        });
      } else if (res.gemini_live) {
        pushToast({
          title: 'Partial Gemini AI Execution',
          description: 'Some agents ran via Gemini and others fell back due to API errors.',
          variant: 'info',
        });
      } else {
        pushToast({
          title: 'Executed Deterministic Fallback Mode',
          description:
            res.api_errors?.[0] ||
            'Add GEMINI_API_KEY=your_actual_api_key to .env and restart backend to activate live Gemini AI.',
          variant: 'info',
        });
      }
    } catch (err) {
      pushToast({ title: 'Demo run failed', description: String(err), variant: 'error' });
    } finally {
      setRunning(false);
    }
  };

  const handleAnalyzePhoto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!photoFile) {
      pushToast({ title: 'Select an item photograph first', variant: 'error' });
      return;
    }

    setAnalyzingPhoto(true);
    try {
      const fd = new FormData();
      fd.append('image', photoFile);
      if (photoItemName.trim()) fd.append('item_name', photoItemName.trim());
      if (photoDesc.trim()) fd.append('description', photoDesc.trim());

      const res = await apiRequest<{
        vision: { engine: string; model_used: string; error: string | null; output: Record<string, unknown> };
        description: { engine: string; model_used: string; error: string | null; output: Record<string, unknown> };
      }>('/demo/analyze-image', {
        method: 'POST',
        body: fd,
      });
      setPhotoAnalysis(res);
      pushToast({
        title:
          res.vision.engine === 'gemini_ai'
            ? 'Live Gemini Vision Analysis Complete'
            : 'Fallback Visual Profile Generated',
        variant: res.vision.engine === 'gemini_ai' ? 'success' : 'info',
      });
    } catch (err) {
      pushToast({ title: 'Image analysis failed', description: String(err), variant: 'error' });
    } finally {
      setAnalyzingPhoto(false);
    }
  };

  const handleDemoVerify = async (pairId: string, sessionId: string, questions: Array<{ id: string }>) => {
    const pairAnswers = answers[pairId] || {};
    const responses = questions.map((q) => ({
      question_id: q.id,
      answer: pairAnswers[q.id] || '',
    }));
    if (responses.some((r) => r.answer.trim().length < 2)) {
      pushToast({ title: 'Please answer all demo verification questions', variant: 'error' });
      return;
    }

    try {
      const res = await apiRequest<{
        engine: string;
        evaluation: { decision: string; confidence_score: number; reasoning: string };
      }>('/demo/verify', {
        method: 'POST',
        body: JSON.stringify({ session_id: sessionId, responses }),
      });
      setEvalResult((prev) => ({ ...prev, [pairId]: { ...res.evaluation, engine: res.engine } }));
    } catch (err) {
      pushToast({ title: 'Demo verification failed', description: String(err), variant: 'error' });
    }
  };

  const handleDemoRecover = async (pairId: string) => {
    const hub = safeHubs[0]?.name || 'Central Library Security Desk';
    try {
      const res = await apiRequest<{
        recovery_status: string;
        handover_location: string;
        timeline: Array<{ status: string; note: string }>;
      }>('/demo/recover', {
        method: 'POST',
        body: JSON.stringify({ pair_id: pairId, handover_location: hub }),
      });
      setRecoveryResult((prev) => ({ ...prev, [pairId]: res }));
      pushToast({ title: 'Demo handover scheduled & recovered!', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Recovery demo failed', description: String(err), variant: 'error' });
    }
  };

  const renderEngineBadge = (engine: AgentLogItem['engine']) => {
    if (engine === 'gemini_ai') {
      return (
        <span className="px-2 py-0.5 rounded-full bg-[#DDF3E8] text-[#176B4D] text-[10px] font-bold">
          Live Gemini AI
        </span>
      );
    }
    if (engine === 'deterministic_algorithm') {
      return (
        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-[#202522] text-[10px] font-bold">
          Deterministic Spatial/Time
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[10px] font-bold">
        Deterministic Fallback
      </span>
    );
  };

  return (
    <div className="min-h-screen bg-[#F8F8F4]">
      <Navbar />
      <main id="main-content" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        {/* Clearly Labelled Demo & Gemini Connectivity Banner */}
        <div className="bg-white border border-[#176B4D]/25 rounded-3xl p-6 sm:p-8 shadow-card space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold">
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  DEMONSTRATION MODE · ISOLATED SAMPLE DATA
                </span>
                {geminiStatus && (
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
                      geminiStatus.gemini_reachable
                        ? 'bg-[#DDF3E8] text-[#176B4D]'
                        : 'bg-rose-50 text-rose-800 border border-rose-200'
                    }`}
                  >
                    {geminiStatus.gemini_reachable
                      ? `Live Gemini Connected (${geminiStatus.model})`
                      : geminiStatus.gemini_configured
                      ? 'Gemini Key Configured (API Error)'
                      : 'Gemini Key Missing — Fallback Active'}
                  </span>
                )}
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#202522]">
                End-to-End Multi-Agent AI Matching Walkthrough
              </h1>
              <p className="text-sm text-[#59605A] leading-relaxed">
                Runs Vision, Description, Location, Temporal, Matching, Verification, and Recovery agents on four campus scenarios with real PNG item images.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                disabled={checkingGemini}
                onClick={checkGeminiStatus}
                className="inline-flex items-center gap-2 px-4 py-3.5 rounded-2xl bg-[#F8F8F4] border border-[#E8EBE7] text-xs font-semibold text-[#202522] hover:border-[#176B4D]/40"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingGemini ? 'animate-spin' : ''}`} aria-hidden="true" />
                Probe Gemini
              </button>
              <button
                type="button"
                disabled={running}
                onClick={runDemo}
                className="inline-flex items-center justify-center gap-2.5 px-6 py-4 rounded-2xl bg-[#176B4D] text-white font-bold text-sm hover:bg-[#11513A] disabled:opacity-60 shadow-elevated"
              >
                <Play className="w-4 h-4 fill-[#C6F36B] text-[#C6F36B]" aria-hidden="true" />
                {running ? 'Running 8-Agent Pipeline...' : 'Run AI Matching Demo'}
              </button>
            </div>
          </div>

          {geminiStatus && !geminiStatus.gemini_reachable && (
            <div
              role="alert"
              className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-950 flex items-start gap-3"
            >
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-bold">Live Gemini AI is currently inactive — deterministic fallback will execute.</p>
                <p>{geminiStatus.error}</p>
              </div>
            </div>
          )}
        </div>

        {/* Live Photo Upload Test for Vision & Description Agents */}
        <section className="bg-white border border-[#E8EBE7] rounded-3xl p-6 shadow-subtle space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-[#202522]">
                Test Vision &amp; Description Agents with Your Own Photograph
              </h2>
              <p className="text-xs text-[#59605A]">
                Upload any item photo (JPEG, PNG, WebP) to verify live multimodal Gemini image analysis and structured JSON output.
              </p>
            </div>
          </div>

          <form onSubmit={handleAnalyzePhoto} className="grid md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-4">
              <label htmlFor="demo-photo-input" className="block text-xs font-semibold text-[#202522] mb-1">
                Item Photograph *
              </label>
              <label
                htmlFor="demo-photo-input"
                className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-dashed border-[#E8EBE7] bg-[#F8F8F4] text-xs font-medium text-[#202522] cursor-pointer hover:border-[#176B4D]"
              >
                <ImagePlus className="w-4 h-4 text-[#176B4D] shrink-0" aria-hidden="true" />
                <span className="truncate">{photoFile ? photoFile.name : 'Choose JPEG, PNG, or WebP'}</span>
              </label>
              <input
                id="demo-photo-input"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  setPhotoFile(f);
                  setPhotoPreview(f ? URL.createObjectURL(f) : null);
                }}
              />
            </div>

            <div className="md:col-span-3">
              <label htmlFor="demo-photo-name" className="block text-xs font-semibold text-[#202522] mb-1">
                Item Label (optional)
              </label>
              <input
                id="demo-photo-name"
                type="text"
                value={photoItemName}
                onChange={(e) => setPhotoItemName(e.target.value)}
                placeholder="e.g. Black Wireless Headphones"
                className="w-full px-3 py-2.5 rounded-xl border border-[#E8EBE7] bg-[#F8F8F4]/60 text-xs"
              />
            </div>

            <div className="md:col-span-3">
              <label htmlFor="demo-photo-desc" className="block text-xs font-semibold text-[#202522] mb-1">
                Description (optional)
              </label>
              <input
                id="demo-photo-desc"
                type="text"
                value={photoDesc}
                onChange={(e) => setPhotoDesc(e.target.value)}
                placeholder="e.g. Left near main cafe counter"
                className="w-full px-3 py-2.5 rounded-xl border border-[#E8EBE7] bg-[#F8F8F4]/60 text-xs"
              />
            </div>

            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={analyzingPhoto}
                className="w-full py-2.5 px-4 rounded-xl bg-[#176B4D] text-white text-xs font-semibold hover:bg-[#11513A] disabled:opacity-50"
              >
                {analyzingPhoto ? 'Analyzing...' : 'Analyze Photo'}
              </button>
            </div>
          </form>

          {(photoPreview || photoAnalysis) && (
            <div className="grid md:grid-cols-12 gap-4 pt-3 border-t border-[#E8EBE7]">
              {photoPreview && (
                <div className="md:col-span-3">
                  <img
                    src={photoPreview}
                    alt="Uploaded item preview"
                    className="w-full h-44 object-cover rounded-2xl border border-[#E8EBE7]"
                  />
                </div>
              )}
              {photoAnalysis && (
                <div className={`${photoPreview ? 'md:col-span-9' : 'md:col-span-12'} grid sm:grid-cols-2 gap-4`}>
                  <div className="p-4 rounded-2xl bg-[#F8F8F4] border border-[#E8EBE7] space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#202522]">Vision Agent Output</span>
                      {renderEngineBadge(
                        photoAnalysis.vision.engine === 'gemini_ai' ? 'gemini_ai' : 'deterministic_fallback'
                      )}
                    </div>
                    {photoAnalysis.vision.error && (
                      <p className="text-rose-700 font-medium">API Error: {photoAnalysis.vision.error}</p>
                    )}
                    <pre className="text-[11px] text-[#202522] overflow-x-auto whitespace-pre-wrap">
                      {JSON.stringify(photoAnalysis.vision.output, null, 2)}
                    </pre>
                  </div>
                  <div className="p-4 rounded-2xl bg-[#F8F8F4] border border-[#E8EBE7] space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#202522]">Description Agent Output</span>
                      {renderEngineBadge(
                        photoAnalysis.description.engine === 'gemini_ai' ? 'gemini_ai' : 'deterministic_fallback'
                      )}
                    </div>
                    {photoAnalysis.description.error && (
                      <p className="text-rose-700 font-medium">API Error: {photoAnalysis.description.error}</p>
                    )}
                    <pre className="text-[11px] text-[#202522] overflow-x-auto whitespace-pre-wrap">
                      {JSON.stringify(photoAnalysis.description.output, null, 2)}
                    </pre>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Sample Scenarios Grid */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {scenarios.map((s, idx) => (
            <div key={s.id} className="bg-white border border-[#E8EBE7] rounded-2xl p-4 space-y-2.5 shadow-subtle">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-50 text-amber-900">
                  Scenario {idx + 1} · Sample
                </span>
                <span
                  className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                    s.report_type === 'lost' ? 'bg-rose-50 text-rose-700' : 'bg-[#DDF3E8] text-[#176B4D]'
                  }`}
                >
                  {s.report_type}
                </span>
              </div>
              {s.images?.[0] && (
                <img
                  src={s.images[0].image_url}
                  alt={`Sample ${s.item_name}`}
                  className="w-full h-24 object-contain rounded-xl bg-[#F8F8F4] border border-[#E8EBE7]"
                />
              )}
              <h3 className="font-display font-bold text-sm text-[#202522]">{s.item_name}</h3>
              <p className="text-xs text-[#59605A] line-clamp-3">{s.description}</p>
              <p className="text-[11px] text-[#202522] pt-1 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#176B4D] shrink-0" aria-hidden="true" />
                <span className="truncate">{s.location_description}</span>
              </p>
            </div>
          ))}
        </div>

        {/* Execution Summary Banner */}
        {runMeta && (
          <div
            role="status"
            className={`rounded-2xl p-4 border text-xs flex flex-wrap items-center justify-between gap-3 ${
              runMeta.gemini_live && runMeta.api_errors.length === 0
                ? 'bg-[#DDF3E8] border-[#176B4D]/25 text-[#176B4D]'
                : 'bg-amber-50 border-amber-200 text-amber-950'
            }`}
          >
            <div className="font-semibold">
              {runMeta.gemini_live
                ? `Live Gemini AI (${runMeta.model}) executed in this run.`
                : 'Deterministic Fallback Mode executed (no live Gemini API calls succeeded).'}
            </div>
            {runMeta.api_errors.length > 0 && (
              <div className="text-rose-800 font-medium">
                Errors: {runMeta.api_errors.join(' | ')}
              </div>
            )}
          </div>
        )}

        {/* Live Orchestration Results */}
        {results && (
          <div className="space-y-8">
            {results.map((r) => (
              <motion.div
                key={r.pairId}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-white border border-[#E8EBE7] rounded-3xl p-6 sm:p-8 shadow-card space-y-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E8EBE7]">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                      Sample Match Pair · {r.live_gemini_agents} Live Gemini Agent(s) · {r.fallback_agents} Fallback
                    </span>
                    <h2 className="font-display text-xl font-bold text-[#202522]">{r.label}</h2>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="px-3.5 py-1.5 rounded-xl bg-[#176B4D] text-[#C6F36B] font-numeric font-bold text-base">
                      {Math.round(r.match.overall_score)}% Match
                    </span>
                    <StatusBadge status={r.match.confidence_level} />
                  </div>
                </div>

                {/* Agent Execution Trace */}
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#59605A] mb-3 flex items-center gap-1.5">
                    <Cpu className="w-4 h-4 text-[#176B4D]" aria-hidden="true" />
                    Agent Execution Pipeline
                  </h3>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {r.agent_logs.map((log, i) => (
                      <div key={i} className="p-3 rounded-xl bg-[#F8F8F4] border border-[#E8EBE7] text-xs space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#202522]">{log.agent_name}</span>
                          {renderEngineBadge(log.engine)}
                        </div>
                        <p className="text-[#59605A]">{log.summary}</p>
                        {log.error_message && (
                          <p className="text-rose-700 text-[11px] font-medium">Error: {log.error_message}</p>
                        )}
                        <p className="text-[10px] font-numeric text-[#59605A]">
                          {log.model_used} · {log.duration_ms}ms
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Evidence Comparison */}
                <div className="grid md:grid-cols-2 gap-4 bg-[#F8F8F4]/70 border border-[#E8EBE7] rounded-2xl p-4 text-xs">
                  <div className="space-y-1.5">
                    <p className="font-bold text-[#176B4D]">AI Explanation &amp; Evidence</p>
                    <p className="text-[#202522] leading-relaxed">{r.match.explanation}</p>
                    <p className="text-[#59605A]">
                      Coverage: <strong className="font-numeric">{r.match.evidence_coverage}%</strong> ·
                      Location: <strong className="font-numeric">{r.location.distance_km ?? '?'} km</strong>
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <p className="font-bold text-[#202522]">Matching Characteristics</p>
                    <ul className="space-y-1 text-[#59605A]">
                      {r.match.matching_characteristics.map((c, idx) => (
                        <li key={idx}>• {c}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Interactive Demo Verification */}
                <div className="border-t border-[#E8EBE7] pt-5 grid lg:grid-cols-2 gap-6">
                  <div className="space-y-3">
                    <h3 className="font-display font-bold text-sm text-[#202522] flex items-center gap-2">
                      <Lock className="w-4 h-4 text-[#176B4D]" aria-hidden="true" />
                      Try Ownership Verification (Non-Leaking)
                    </h3>
                    <p className="text-[11px] text-[#59605A]">
                      Hint for testing: For Backpack mention <em>&quot;blue carabiner and silver laptop sleeve&quot;</em>; for Bottle mention <em>&quot;initials R.S. on bottom&quot;</em>.
                    </p>
                    {r.verification_session.questions.map((q) => (
                      <div key={q.id} className="space-y-1">
                        <label htmlFor={`${r.pairId}-${q.id}`} className="block text-xs font-semibold text-[#202522]">
                          {q.prompt}
                        </label>
                        <input
                          id={`${r.pairId}-${q.id}`}
                          type="text"
                          value={answers[r.pairId]?.[q.id] || ''}
                          onChange={(e) =>
                            setAnswers((prev) => ({
                              ...prev,
                              [r.pairId]: { ...(prev[r.pairId] || {}), [q.id]: e.target.value },
                            }))
                          }
                          placeholder="Type owner response..."
                          className="w-full px-3 py-2 rounded-xl border border-[#E8EBE7] bg-[#F8F8F4] text-xs"
                        />
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        handleDemoVerify(r.pairId, r.verification_session.id, r.verification_session.questions)
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#176B4D] text-white text-xs font-semibold hover:bg-[#11513A]"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      Evaluate Demo Claim
                    </button>
                  </div>

                  <div className="space-y-3">
                    <h3 className="font-display font-bold text-sm text-[#202522] flex items-center gap-2">
                      <Handshake className="w-4 h-4 text-[#176B4D]" aria-hidden="true" />
                      Verification &amp; Recovery Outcome
                    </h3>
                    {evalResult[r.pairId] ? (
                      <div className="p-4 rounded-2xl bg-[#DDF3E8]/55 border border-[#176B4D]/20 space-y-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-[#202522]">
                            Evaluation ({evalResult[r.pairId].confidence_score}%)
                          </span>
                          <StatusBadge status={evalResult[r.pairId].decision} />
                        </div>
                        <p className="text-[#202522]">{evalResult[r.pairId].reasoning}</p>
                        {evalResult[r.pairId].decision === 'Verified' && !recoveryResult[r.pairId] && (
                          <button
                            type="button"
                            onClick={() => handleDemoRecover(r.pairId)}
                            className="mt-2 px-4 py-2 rounded-xl bg-[#176B4D] text-white font-semibold"
                          >
                            Coordinate Safe Demo Handover
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="p-4 rounded-2xl bg-[#F8F8F4] border border-[#E8EBE7] text-xs text-[#59605A]">
                        Submit the verification answers on the left to test the Verification Agent and unlock Recovery coordination.
                      </div>
                    )}

                    {recoveryResult[r.pairId] && (
                      <div className="p-4 rounded-2xl bg-[#176B4D] text-white space-y-2 text-xs">
                        <div className="flex items-center gap-2 font-bold">
                          <CheckCircle2 className="w-4 h-4 text-[#C6F36B]" aria-hidden="true" />
                          {recoveryResult[r.pairId].recovery_status} at{' '}
                          {recoveryResult[r.pairId].handover_location}
                        </div>
                        <ul className="space-y-1 text-[#DDF3E8]">
                          {recoveryResult[r.pairId].timeline.map((step, i) => (
                            <li key={i}>
                              • <strong>{step.status}:</strong> {step.note}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
};
