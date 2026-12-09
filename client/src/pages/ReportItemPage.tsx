import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Cpu,
  ImagePlus,
  Lock,
  MapPin,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { LocationPickerMap } from '../components/LocationPickerMap';
import { useToast } from '../components/ToastProvider';
import { apiRequest } from '../lib/api';
import { uploadImagesToCloudinary, validateImageFile } from '../lib/cloudinary';
import { ITEM_CATEGORIES, ItemCategory, ReportType, StorageStatus } from '../types';

interface ReportItemPageProps {
  reportType: ReportType;
}

export const ReportItemPage: React.FC<ReportItemPageProps> = ({ reportType }) => {
  const isLost = reportType === 'lost';
  const navigate = useNavigate();
  const { pushToast } = useToast();

  const [step, setStep] = useState(1);
  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState<ItemCategory>('Bags');
  const [brand, setBrand] = useState('');
  const [colour, setColour] = useState('');
  const [distinctiveFeatures, setDistinctiveFeatures] = useState('');
  const [description, setDescription] = useState('');

  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const previewsRef = useRef<string[]>([]);

  useEffect(() => {
    previewsRef.current = previews;
  }, [previews]);

  useEffect(() => {
    return () => {
      previewsRef.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const [locationDescription, setLocationDescription] = useState('');
  const [latitude, setLatitude] = useState<number | null>(37.4275);
  const [longitude, setLongitude] = useState<number | null>(-122.1701);
  const [eventDate, setEventDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [eventTime, setEventTime] = useState('14:00');

  const [storageStatus, setStorageStatus] = useState<StorageStatus>('with_finder');
  const [storageNotes, setStorageNotes] = useState('');
  const [privateDetails, setPrivateDetails] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [processingStage, setProcessingStage] = useState('');
  const [result, setResult] = useState<{
    reportId: string;
    matchesCreated: number;
    usedFallback: boolean;
  } | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    const valid = selected.filter((f) => {
      const errMsg = validateImageFile(f);
      if (errMsg) {
        pushToast({ title: errMsg, variant: 'error' });
        return false;
      }
      return true;
    });

    const combined = [...files, ...valid].slice(0, 5);
    previews.forEach((url) => URL.revokeObjectURL(url));
    setFiles(combined);
    setPreviews(combined.map((f) => URL.createObjectURL(f)));
    e.target.value = '';
  };

  const removeImage = (idx: number) => {
    const nextFiles = files.filter((_, i) => i !== idx);
    previews.forEach((url) => URL.revokeObjectURL(url));
    setFiles(nextFiles);
    setPreviews(nextFiles.map((f) => URL.createObjectURL(f)));
  };

  const validateStep = (s: number): boolean => {
    if (s === 1) {
      if (itemName.trim().length < 2) {
        pushToast({ title: 'Enter an item name (at least 2 characters)', variant: 'error' });
        return false;
      }
      return true;
    }
    if (s === 2) {
      if (description.trim().length < 10) {
        pushToast({ title: 'Provide a detailed description (at least 10 characters)', variant: 'error' });
        return false;
      }
      return true;
    }
    if (s === 3) {
      if (locationDescription.trim().length < 2) {
        pushToast({ title: 'Enter a location description', variant: 'error' });
        return false;
      }
      if (!eventDate) {
        pushToast({ title: 'Select the date', variant: 'error' });
        return false;
      }
      return true;
    }
    return true;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (step < 4) {
      if (validateStep(step)) setStep((s) => s + 1);
      return;
    }
    if (!validateStep(1) || !validateStep(2) || !validateStep(3)) return;

    setSubmitting(true);
    try {
      let uploadedUrls: string[] = [];
      if (files.length > 0) {
        setProcessingStage('Uploading validated images to Cloudinary...');
        uploadedUrls = await uploadImagesToCloudinary(files);
      }

      setProcessingStage(
        'Saving report and running 8-Agent AI Pipeline (Vision → Description → Location + Temporal → Matching)...'
      );

      const res = await apiRequest<{
        report: { id: string };
        orchestration: { matchesCreated: number; usedFallback: boolean } | null;
      }>('/reports', {
        method: 'POST',
        body: JSON.stringify({
          report_type: reportType,
          item_name: itemName.trim(),
          category,
          description: description.trim(),
          brand: brand.trim() || null,
          colour: colour.trim() || null,
          distinctive_features: distinctiveFeatures.trim() || null,
          private_details: privateDetails.trim() || null,
          latitude,
          longitude,
          location_description: locationDescription.trim(),
          event_date: eventDate,
          event_time: eventTime || null,
          storage_status: isLost ? null : storageStatus,
          storage_notes: isLost ? null : storageNotes.trim() || null,
          image_urls: uploadedUrls,
        }),
      });

      setResult({
        reportId: res.report.id,
        matchesCreated: res.orchestration?.matchesCreated ?? 0,
        usedFallback: Boolean(res.orchestration?.usedFallback),
      });

      pushToast({
        title: `${isLost ? 'Lost' : 'Found'} report saved`,
        description:
          (res.orchestration?.matchesCreated ?? 0) > 0
            ? `AI identified ${res.orchestration?.matchesCreated} potential match(es)!`
            : 'Your report is active and will automatically match against incoming reports.',
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Submission failed',
        description: err instanceof Error ? err.message : 'Unable to submit report.',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
      setProcessingStage('');
    }
  };

  if (result) {
    return (
      <AppShell title={isLost ? 'Lost Report Submitted' : 'Found Report Submitted'}>
        <div className="max-w-2xl mx-auto bg-white border border-[#E8EBE7] rounded-3xl p-8 text-center space-y-5 shadow-card">
          <div className="w-14 h-14 rounded-2xl bg-[#DDF3E8] text-[#176B4D] flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <h2 className="font-display text-2xl font-bold text-[#202522]">
            Report Indexed &amp; Analyzed by RE:FOUND Agents
          </h2>
          <p className="text-sm text-[#747B75] leading-relaxed">
            {result.matchesCreated > 0
              ? `Our Multi-Agent Matching Engine identified ${result.matchesCreated} candidate match(es) across opposite reports.`
              : 'No candidate matches crossed the threshold yet. We will notify you in real time as soon as a matching report arrives.'}
          </p>
          {result.usedFallback && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900">
              Notice: Deterministic fallback scoring was used for part of this run because Gemini AI was not configured or temporarily unavailable.
            </div>
          )}
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate('/matches')}
              className="px-5 py-2.5 rounded-xl bg-[#176B4D] text-white text-sm font-semibold hover:bg-[#11513A]"
            >
              Open AI Matching Center
            </button>
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="px-5 py-2.5 rounded-xl bg-[#F8F8F4] border border-[#E8EBE7] text-[#202522] text-sm font-semibold"
            >
              Return to Dashboard
            </button>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      title={isLost ? 'Report a Lost Item' : 'Report a Found Item'}
      subtitle={
        isLost
          ? 'Provide physical details, pin the last known location, and add private proof markers.'
          : 'Help reunite a found belonging with its owner while keeping sensitive details protected.'
      }
    >
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Stepper */}
        <div className="bg-white border border-[#E8EBE7] rounded-2xl p-4 grid grid-cols-4 gap-2">
          {[
            { num: 1, label: 'Item Details' },
            { num: 2, label: 'Photos & Notes' },
            { num: 3, label: 'Location & Time' },
            { num: 4, label: 'Private Proof' },
          ].map((item) => (
            <button
              key={item.num}
              type="button"
              onClick={() => item.num < step && setStep(item.num)}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${
                step === item.num
                  ? 'bg-[#176B4D] text-white'
                  : step > item.num
                  ? 'bg-[#DDF3E8] text-[#176B4D]'
                  : 'bg-[#F8F8F4] text-[#747B75]'
              }`}
            >
              <span className="font-numeric font-bold">0{item.num}</span>
              <span className="hidden sm:inline truncate">{item.label}</span>
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="bg-white border border-[#E8EBE7] rounded-3xl p-6 sm:p-8 shadow-subtle space-y-6">
          {step === 1 && (
            <div className="space-y-4">
              <h2 className="font-display text-lg font-bold text-[#202522]">1. Item Identification</h2>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#202522] mb-1.5">
                    Item Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={itemName}
                    onChange={(e) => setItemName(e.target.value)}
                    placeholder={isLost ? 'e.g. Matte Black Laptop Backpack' : 'e.g. Gray Insulated Water Bottle'}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8EBE7] bg-[#F8F8F4]/60 text-sm focus:outline-none focus:border-[#176B4D]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#202522] mb-1.5">
                    Category *
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ItemCategory)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8EBE7] bg-[#F8F8F4]/60 text-sm focus:outline-none focus:border-[#176B4D]"
                  >
                    {ITEM_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#202522] mb-1.5">Brand</label>
                  <input
                    type="text"
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    placeholder="e.g. Apple, Bellroy, Hydro Flask"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8EBE7] bg-[#F8F8F4]/60 text-sm focus:outline-none focus:border-[#176B4D]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#202522] mb-1.5">Colour</label>
                  <input
                    type="text"
                    value={colour}
                    onChange={(e) => setColour(e.target.value)}
                    placeholder="e.g. Matte Black, Navy Blue"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8EBE7] bg-[#F8F8F4]/60 text-sm focus:outline-none focus:border-[#176B4D]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#202522] mb-1.5">
                  Distinctive Physical Features (Publicly Visible)
                </label>
                <input
                  type="text"
                  value={distinctiveFeatures}
                  onChange={(e) => setDistinctiveFeatures(e.target.value)}
                  placeholder="e.g. Embroidered mountain patch, brass zipper pulls, small corner scuff"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8EBE7] bg-[#F8F8F4]/60 text-sm focus:outline-none focus:border-[#176B4D]"
                />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <h2 className="font-display text-lg font-bold text-[#202522]">
                2. Description &amp; Photographs
              </h2>
              <div>
                <label className="block text-xs font-semibold text-[#202522] mb-1.5">
                  Detailed Description *
                </label>
                <textarea
                  rows={4}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe size, material, condition, visible markings, and how the item looks..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8EBE7] bg-[#F8F8F4]/60 text-sm focus:outline-none focus:border-[#176B4D]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#202522] mb-1.5">
                  Upload Photographs (up to 5 images, max 5MB each)
                </label>
                <label className="flex flex-col items-center justify-center border-2 border-dashed border-[#E8EBE7] hover:border-[#176B4D] rounded-2xl p-6 cursor-pointer bg-[#F8F8F4]/50 transition-colors">
                  <ImagePlus className="w-7 h-7 text-[#176B4D] mb-2" />
                  <span className="text-xs font-semibold text-[#202522]">
                    Click to select JPEG, PNG, or WebP photos
                  </span>
                  <span className="text-[11px] text-[#747B75] mt-0.5">
                    Analyzed by the RE:FOUND Vision Agent
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    multiple
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>

                {previews.length > 0 && (
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-3 mt-4">
                    {previews.map((src, i) => (
                      <div key={src} className="relative group rounded-xl overflow-hidden border border-[#E8EBE7]">
                        <img src={src} alt={`Upload ${i + 1}`} className="w-full h-24 object-cover" />
                        <button
                          type="button"
                          onClick={() => removeImage(i)}
                          className="absolute top-1.5 right-1.5 p-1 rounded-lg bg-[#202522]/80 text-white opacity-90 hover:bg-rose-600"
                          aria-label="Remove image"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <h2 className="font-display text-lg font-bold text-[#202522]">
                3. {isLost ? 'Last Known Location & Time' : 'Found Location & Custody'}
              </h2>
              <div className="grid sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#202522] mb-1.5">
                    Location Name / Area *
                  </label>
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-[#176B4D] absolute left-3.5 top-3" />
                    <input
                      type="text"
                      required
                      value={locationDescription}
                      onChange={(e) => setLocationDescription(e.target.value)}
                      placeholder="e.g. Green University Library West Entrance"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#E8EBE7] bg-[#F8F8F4]/60 text-sm focus:outline-none focus:border-[#176B4D]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#202522] mb-1.5">
                    {isLost ? 'Date Lost *' : 'Date Found *'}
                  </label>
                  <input
                    type="date"
                    required
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8EBE7] bg-[#F8F8F4]/60 text-sm focus:outline-none focus:border-[#176B4D]"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#202522] mb-1.5">
                    Approximate Time
                  </label>
                  <input
                    type="time"
                    value={eventTime}
                    onChange={(e) => setEventTime(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8EBE7] bg-[#F8F8F4]/60 text-sm focus:outline-none focus:border-[#176B4D]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#202522] mb-1.5">Latitude</label>
                  <input
                    type="number"
                    step="0.000001"
                    value={latitude ?? ''}
                    onChange={(e) => setLatitude(e.target.value ? Number(e.target.value) : null)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8EBE7] bg-[#F8F8F4]/60 text-sm font-numeric"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#202522] mb-1.5">Longitude</label>
                  <input
                    type="number"
                    step="0.000001"
                    value={longitude ?? ''}
                    onChange={(e) => setLongitude(e.target.value ? Number(e.target.value) : null)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8EBE7] bg-[#F8F8F4]/60 text-sm font-numeric"
                  />
                </div>
              </div>

              <LocationPickerMap
                latitude={latitude}
                longitude={longitude}
                onChange={(lat, lng) => {
                  setLatitude(lat);
                  setLongitude(lng);
                }}
              />

              {!isLost && (
                <div className="pt-3 border-t border-[#E8EBE7] space-y-3">
                  <label className="block text-xs font-semibold text-[#202522]">
                    Current Storage / Handover Availability
                  </label>
                  <div className="grid sm:grid-cols-3 gap-2.5">
                    {[
                      { id: 'with_finder', label: 'Currently with me (Finder)' },
                      { id: 'institutional_office', label: 'Submitted to Lost & Found Office' },
                      { id: 'handed_to_admin', label: 'Handed over to Administrator' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setStorageStatus(opt.id as StorageStatus)}
                        className={`p-3 rounded-xl border text-left text-xs font-semibold transition-all ${
                          storageStatus === opt.id
                            ? 'bg-[#DDF3E8] border-[#176B4D] text-[#176B4D]'
                            : 'bg-[#F8F8F4] border-[#E8EBE7] text-[#747B75]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={storageNotes}
                    onChange={(e) => setStorageNotes(e.target.value)}
                    placeholder="Private storage note (e.g., Locker #12 at Main Security — never shown publicly)"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8EBE7] bg-[#F8F8F4]/60 text-sm"
                  />
                </div>
              )}
            </div>
          )}

          {step === 4 && (
            <div className="space-y-5">
              <div className="flex items-start gap-3 p-4 rounded-2xl bg-[#DDF3E8]/60 border border-[#176B4D]/20">
                <Lock className="w-5 h-5 text-[#176B4D] shrink-0 mt-0.5" />
                <div className="text-xs text-[#202522] leading-relaxed">
                  <strong className="font-bold text-[#176B4D]">Confidential Ownership Proof:</strong>{' '}
                  Details entered below are strictly isolated from public listings and match notifications.
                  Only the Verification Agent uses them to challenge claimants.
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#202522] mb-1.5">
                  Private Identifying Information (Recommended)
                </label>
                <textarea
                  rows={4}
                  value={privateDetails}
                  onChange={(e) => setPrivateDetails(e.target.value)}
                  placeholder={
                    isLost
                      ? 'e.g. Lockscreen wallpaper is a golden retriever, serial ends in 8K92, or blue carabiner inside front zip pocket'
                      : 'e.g. Contents observed inside front zipper, engraved initials on underside, or lockscreen photo (hidden from claimants)'
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8EBE7] bg-[#F8F8F4]/60 text-sm focus:outline-none focus:border-[#176B4D]"
                />
              </div>

              {/* Summary Preview */}
              <div className="rounded-2xl border border-[#E8EBE7] bg-[#F8F8F4]/70 p-4 text-xs space-y-1.5">
                <div className="font-bold text-[#202522] text-sm mb-2">Submission Summary</div>
                <p>
                  <span className="text-[#747B75]">Item:</span> <strong>{itemName}</strong> ({category})
                </p>
                <p>
                  <span className="text-[#747B75]">Location:</span> {locationDescription} ({eventDate} {eventTime})
                </p>
                <p>
                  <span className="text-[#747B75]">Images attached:</span> {files.length}
                </p>
              </div>

              {submitting && (
                <div className="rounded-2xl border border-[#176B4D]/25 bg-[#DDF3E8]/50 p-4 flex items-center gap-3">
                  <Cpu className="w-5 h-5 text-[#176B4D] animate-spin shrink-0" />
                  <span className="text-xs font-semibold text-[#176B4D]">{processingStage}</span>
                </div>
              )}

              {!privateDetails.trim() && (
                <div className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>
                    Adding private identifying details strengthens ownership verification security.
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Navigation Controls */}
          <div className="pt-4 border-t border-[#E8EBE7] flex items-center justify-between">
            {step > 1 ? (
              <button
                type="button"
                disabled={submitting}
                onClick={() => setStep((s) => s - 1)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#E8EBE7] text-sm font-semibold text-[#202522] hover:bg-[#F8F8F4]"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>
            ) : (
              <div />
            )}

            {step < 4 ? (
              <button
                type="button"
                onClick={() => validateStep(step) && setStep((s) => s + 1)}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#176B4D] text-white text-sm font-semibold hover:bg-[#11513A]"
              >
                Continue
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#176B4D] text-white text-sm font-semibold hover:bg-[#11513A] disabled:opacity-60 shadow-subtle"
              >
                {submitting ? 'Running AI Matching Pipeline...' : `Submit ${isLost ? 'Lost' : 'Found'} Report`}
                <CheckCircle2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </form>
      </div>
    </AppShell>
  );
};
