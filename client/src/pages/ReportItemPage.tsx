import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Cpu,
  ImagePlus,
  Lock,
  MapPin,
  Plus,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { LocationPickerMap } from '../components/LocationPickerMap';
import { useToast } from '../components/ToastProvider';
import { apiRequest } from '../lib/api';
import { uploadImagesToCloudinary, validateImageFile } from '../lib/cloudinary';
import {
  applySuggestedQuestionsSafely,
  EditablePrivateQuestion,
  getImagesSignature,
  QuestionGenerationSource,
  shouldAutoTailorOnStep4,
} from '../lib/privateQuestionState';
import { ITEM_CATEGORIES, ItemCategory, MatchRecord, PrivateAnswerEvaluation, ReportType, StorageStatus } from '../types';

interface ReportItemPageProps {
  reportType: ReportType;
}

function buildItemSpecificStarterQuestions(
  itemName: string,
  category: ItemCategory,
  description: string,
  distinctiveFeatures: string
): Array<{ id: string; prompt: string; answer: string }> {
  const combined = `${itemName} ${distinctiveFeatures} ${description}`.toLowerCase();
  const label = itemName.trim() || category.toLowerCase();

  if (/\b(dog|puppy|canine|retriever|labrador|poodle|beagle|husky|bulldog|terrier|shepherd|pug|corgi|hound)\b/i.test(combined)) {
    return [
      {
        id: 'pq1',
        prompt: "What colour or style is the dog's collar, harness, or ID tag?",
        answer: '',
      },
      {
        id: 'pq2',
        prompt: 'Does the dog have distinctive coat markings around its face, chest, or paws?',
        answer: '',
      },
      {
        id: 'pq3',
        prompt: 'Are there any visible identifying features on its ears, tail, or fur?',
        answer: '',
      },
    ];
  }

  if (/\b(cat|kitten|feline|pet|bird|parrot|rabbit)\b/i.test(combined)) {
    return [
      {
        id: 'pq1',
        prompt: 'What collar, tag, or harness details is your pet wearing?',
        answer: '',
      },
      {
        id: 'pq2',
        prompt: 'What distinctive coat markings, eye colour, or physical traits identify your pet?',
        answer: '',
      },
    ];
  }

  if (category === 'Keys' || /\b(key|keys|keychain|keyring|keyfob)\b/i.test(combined)) {
    return [
      {
        id: 'pq1',
        prompt: 'How many keys are visible on the ring, and what colours or sizes are they?',
        answer: '',
      },
      {
        id: 'pq2',
        prompt: 'What type of keychain, fob, or tag is attached to the keys?',
        answer: '',
      },
      {
        id: 'pq3',
        prompt: 'Are there distinctive key shapes, brand stamps, or markings?',
        answer: '',
      },
    ];
  }

  if (category === 'Bags' || /\b(backpack|rucksack|bag|tote|satchel|duffel|luggage|suitcase|handbag)\b/i.test(combined)) {
    return [
      {
        id: 'pq1',
        prompt: 'What colour and style are the straps, buckles, or zipper hardware?',
        answer: '',
      },
      {
        id: 'pq2',
        prompt: 'How many visible compartments does the bag have, and what is inside?',
        answer: '',
      },
      {
        id: 'pq3',
        prompt: 'Is there a visible logo, patch, label, or distinctive mark on the bag?',
        answer: '',
      },
    ];
  }

  if (category === 'Wallets' || /\b(wallet|cardholder|billfold)\b/i.test(combined)) {
    return [
      {
        id: 'pq1',
        prompt: 'What cards, photos, receipts, or non-public items are kept inside this wallet?',
        answer: '',
      },
      {
        id: 'pq2',
        prompt: 'Describe the interior pocket lining, stitching detail, or personal mark inside.',
        answer: '',
      },
    ];
  }

  if (category === 'Electronics' || /\b(phone|iphone|android|laptop|macbook|tablet|ipad|airpods|earbuds|headphones|camera)\b/i.test(combined)) {
    return [
      {
        id: 'pq1',
        prompt: 'What lockscreen wallpaper, engraved initials, serial suffix, or sticker identifies this device?',
        answer: '',
      },
      {
        id: 'pq2',
        prompt: 'Describe any protective case, accessories, or non-public physical condition details.',
        answer: '',
      },
    ];
  }

  if (category === 'Identification Cards' || /\b(passport|id\s?card|license|badge)\b/i.test(combined)) {
    return [
      {
        id: 'pq1',
        prompt: 'What issuing organization, protective sleeve, or partial name/date confirms this card?',
        answer: '',
      },
      {
        id: 'pq2',
        prompt: 'Describe any lanyard, sticker, or backing marks kept with the card.',
        answer: '',
      },
    ];
  }

  if (/\b(shoe|shoes|sneaker|sneakers|boot|boots|sandal|sandals|footwear)\b/i.test(combined)) {
    return [
      {
        id: 'pq1',
        prompt: 'What size label, insole detail, lace style, or sole wear identifies this footwear?',
        answer: '',
      },
      {
        id: 'pq2',
        prompt: 'Describe any distinctive scuff, tag, or personal marking inside the shoes.',
        answer: '',
      },
    ];
  }

  if (category === 'Clothing' || /\b(pant|pants|trousers|jeans|shirt|jacket|coat|hoodie|sweater|dress|hat|cap)\b/i.test(combined)) {
    return [
      {
        id: 'pq1',
        prompt: 'What brand label, size tag, or care-tag detail appears inside this garment?',
        answer: '',
      },
      {
        id: 'pq2',
        prompt: 'Describe any pocket contents, stitching, buttons, or personal alterations.',
        answer: '',
      },
    ];
  }

  if (category === 'Books' || /\b(book|textbook|notebook|journal|diary|binder)\b/i.test(combined)) {
    return [
      {
        id: 'pq1',
        prompt: 'What handwritten name, notes, sticky tabs, or annotations appear inside the book?',
        answer: '',
      },
      {
        id: 'pq2',
        prompt: 'Which pages, bookmarks, or inside-cover marks uniquely identify this copy?',
        answer: '',
      },
    ];
  }

  if (category === 'Jewellery' || /\b(ring|necklace|bracelet|earring|pendant|watch)\b/i.test(combined)) {
    return [
      {
        id: 'pq1',
        prompt: 'Describe the clasp type, hallmark stamp, engraving, or setting details on this piece.',
        answer: '',
      },
      {
        id: 'pq2',
        prompt: 'What stone detail, sizing, or pouch/box is associated with this item?',
        answer: '',
      },
    ];
  }

  return [
    {
      id: 'pq1',
      prompt: `What distinctive physical features, labels, or markings help identify this ${label}?`,
      answer: '',
    },
    {
      id: 'pq2',
      prompt: `What personal accessories, contents, or non-public details are associated with this ${label}?`,
      answer: '',
    },
  ];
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
      suggestAbortRef.current?.abort();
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
  const [privateQuestions, setPrivateQuestions] = useState<EditablePrivateQuestion[]>([
    {
      id: 'pq1',
      prompt: 'What distinctive physical features, labels, or markings help identify this item?',
      answer: '',
    },
    {
      id: 'pq2',
      prompt: 'What personal accessories, contents, or non-public details are associated with it?',
      answer: '',
    },
  ]);
  const privateQuestionsRef = useRef<EditablePrivateQuestion[]>(privateQuestions);
  useEffect(() => {
    privateQuestionsRef.current = privateQuestions;
  }, [privateQuestions]);
  const [questionsSource, setQuestionsSource] = useState<QuestionGenerationSource>('initial');
  const questionsSourceRef = useRef<QuestionGenerationSource>('initial');
  const hasGeneratedQuestionsRef = useRef(false);
  const userEditedPromptsRef = useRef(false);
  const analyzedImageSigRef = useRef<string | null>(null);
  const suggestSeqRef = useRef(0);
  const suggestAbortRef = useRef<AbortController | null>(null);
  const [tailoringQuestions, setTailoringQuestions] = useState(false);
  const [visualWarning, setVisualWarning] = useState<string | null>(null);
  const [questionStatusNote, setQuestionStatusNote] = useState<{
    tone: 'vision' | 'warning' | 'details';
    text: string;
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [processingStage, setProcessingStage] = useState('');
  const [result, setResult] = useState<{ reportId: string } | null>(null);

  const [matchingStatus, setMatchingStatus] = useState<'idle' | 'running' | 'completed' | 'error'>('idle');
  const [matchingError, setMatchingError] = useState<string | null>(null);
  const [matchingResult, setMatchingResult] = useState<{
    matchesCreated: number;
    usedFallback: boolean;
    matches: MatchRecord[];
  } | null>(null);
  const [finderAnswers, setFinderAnswers] = useState<Record<string, Record<string, string>>>({});
  const [finderEval, setFinderEval] = useState<Record<string, PrivateAnswerEvaluation>>({});
  const [submittingFinderMatchId, setSubmittingFinderMatchId] = useState<string | null>(null);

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
    if (getImagesSignature(combined) !== analyzedImageSigRef.current) {
      setVisualWarning(null);
    }
    e.target.value = '';
  };

  const removeImage = (idx: number) => {
    const nextFiles = files.filter((_, i) => i !== idx);
    previews.forEach((url) => URL.revokeObjectURL(url));
    setFiles(nextFiles);
    setPreviews(nextFiles.map((f) => URL.createObjectURL(f)));
    if (getImagesSignature(nextFiles) !== analyzedImageSigRef.current) {
      setVisualWarning(null);
    }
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

  const refreshSuggestedQuestions = async (explicitRefresh = false) => {
    if (!isLost) return;

    suggestAbortRef.current?.abort();
    const controller = new AbortController();
    suggestAbortRef.current = controller;
    const requestSeq = ++suggestSeqRef.current;
    const imageSig = getImagesSignature(files);
    const hasUploadedImage = Boolean(files[0]);

    // When no image is attached and questions were never generated yet, show item-specific prompts immediately
    // without overwriting existing AI-generated questions or user answers.
    if (!hasUploadedImage && !hasGeneratedQuestionsRef.current && !userEditedPromptsRef.current) {
      const starter = buildItemSpecificStarterQuestions(
        itemName,
        category,
        description,
        distinctiveFeatures
      );
      setPrivateQuestions((prev) =>
        starter.map((s, idx) => ({
          ...s,
          answer: prev[idx]?.answer || '',
        }))
      );
      questionsSourceRef.current = 'item_details';
      setQuestionsSource('item_details');
    }

    setTailoringQuestions(true);
    try {
      const formData = new FormData();
      formData.append('item_name', itemName.trim());
      formData.append('category', category);
      formData.append('description', description.trim());
      formData.append('distinctive_features', distinctiveFeatures.trim());
      if (colour.trim()) formData.append('colour', colour.trim());
      if (brand.trim()) formData.append('brand', brand.trim());
      if (files[0]) {
        formData.append('image', files[0]);
      }

      const res = await apiRequest<{
        questions: Array<{ id: string; prompt: string }>;
        source: 'image_vision' | 'item_details';
        image_provided: boolean;
        image_analyzed: boolean;
        image_analysis_error: string | null;
        detected_object: string | null;
        visual_warning: string | null;
      }>('/reports/suggest-questions', {
        method: 'POST',
        body: formData,
        signal: controller.signal,
      });

      if (requestSeq !== suggestSeqRef.current) return;

      setVisualWarning(res.visual_warning || null);

      const nextSource: 'image_vision' | 'item_details' = res.image_analyzed ? 'image_vision' : 'item_details';
      const applied = applySuggestedQuestionsSafely({
        currentQuestions: privateQuestionsRef.current,
        currentSource: questionsSourceRef.current,
        nextPrompts: res.questions || [],
        nextSource,
        explicitRefresh,
        requestSeq,
        latestSeq: suggestSeqRef.current,
      });

      if (applied.updated) {
        privateQuestionsRef.current = applied.questions;
        setPrivateQuestions(applied.questions);
        questionsSourceRef.current = applied.source;
        setQuestionsSource(applied.source);
        hasGeneratedQuestionsRef.current = true;
        if (res.image_analyzed) {
          analyzedImageSigRef.current = imageSig;
        }
        if (explicitRefresh) {
          userEditedPromptsRef.current = false;
        }
      }

      if (res.image_analyzed) {
        setQuestionStatusNote({
          tone: 'vision',
          text: `Generated from uploaded photo analysis${res.detected_object ? ` (Detected: ${res.detected_object})` : ''}.`,
        });
      } else if (res.image_provided) {
        setQuestionStatusNote({
          tone: 'warning',
          text: `Image analysis unavailable (${res.image_analysis_error || 'fallback active'}) — generated from item details instead.`,
        });
      } else {
        setQuestionStatusNote({
          tone: 'details',
          text: 'No photograph uploaded — generated from item details (attach a photo in Step 2 for image-based questions).',
        });
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (requestSeq !== suggestSeqRef.current) return;

      // Never overwrite valid AI-generated questions or user answers if a refresh/suggestion request fails
      if (!hasGeneratedQuestionsRef.current && questionsSourceRef.current === 'initial') {
        const fallback = buildItemSpecificStarterQuestions(
          itemName,
          category,
          description,
          distinctiveFeatures
        );
        setPrivateQuestions((prev) =>
          fallback.map((s, idx) => ({
            ...s,
            answer: prev[idx]?.answer || '',
          }))
        );
        questionsSourceRef.current = 'item_details';
        setQuestionsSource('item_details');
      }

      setQuestionStatusNote({
        tone: 'warning',
        text: hasUploadedImage
          ? 'AI image analysis could not be completed — existing questions preserved without simulating image analysis.'
          : 'Question assistant unavailable — using item-detail questions while preserving your answers.',
      });
    } finally {
      if (requestSeq === suggestSeqRef.current) {
        setTailoringQuestions(false);
      }
    }
  };

  const handleStepAdvance = () => {
    if (submitting || step >= 4) return;
    if (validateStep(step)) {
      const nextStep = Math.min(4, step + 1);
      setStep(nextStep);
      if (
        shouldAutoTailorOnStep4({
          isLost: nextStep === 4 && isLost,
          hasGeneratedQuestions: hasGeneratedQuestionsRef.current,
          currentImageSignature: getImagesSignature(files),
          analyzedImageSignature: analyzedImageSigRef.current,
          userEditedPrompts: userEditedPromptsRef.current,
        })
      ) {
        void refreshSuggestedQuestions(false);
      }
    }
  };

  const handleSaveReport = async () => {
    if (submitting || step !== 4) return;
    if (!validateStep(1) || !validateStep(2) || !validateStep(3)) return;

    setSubmitting(true);
    try {
      const preparedQuestions = isLost
        ? privateQuestions
            .map((q) => ({ id: q.id, prompt: q.prompt.trim(), answer: q.answer.trim() }))
            .filter((q) => q.prompt.length > 0 && q.answer.length > 0)
        : [];

      let uploadedUrls: string[] = [];
      if (files.length > 0) {
        setProcessingStage('Uploading validated images to Cloudinary...');
        uploadedUrls = await uploadImagesToCloudinary(files);
      }

      setProcessingStage('Saving report and private verification details securely...');

      const res = await apiRequest<{
        report: { id: string };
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
          private_questions: preparedQuestions,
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

      setResult({ reportId: res.report.id });
      setMatchingStatus('idle');
      setMatchingError(null);
      setMatchingResult(null);

      pushToast({
        title: `${isLost ? 'Lost' : 'Found'} report saved`,
        description: 'Click "Start AI Matching" below whenever you are ready to search for matches.',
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

  const handleStartMatching = async () => {
    if (!result || matchingStatus === 'running' || matchingStatus === 'completed') return;
    setMatchingStatus('running');
    setMatchingError(null);
    try {
      const res = await apiRequest<{
        orchestration: { matchesCreated: number; usedFallback: boolean };
        matches: MatchRecord[];
      }>(`/reports/${result.reportId}/reprocess`, {
        method: 'POST',
      });

      setMatchingResult({
        matchesCreated: res.orchestration?.matchesCreated ?? res.matches.length,
        usedFallback: Boolean(res.orchestration?.usedFallback),
        matches: res.matches || [],
      });
      setMatchingStatus('completed');
      pushToast({
        title: 'AI Matching complete',
        description:
          (res.orchestration?.matchesCreated ?? res.matches.length) > 0
            ? `Identified ${res.orchestration?.matchesCreated ?? res.matches.length} potential match(es).`
            : 'No candidate matches crossed the threshold yet.',
        variant: 'success',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to run AI matching.';
      setMatchingError(msg);
      setMatchingStatus('error');
      pushToast({ title: 'AI Matching failed', description: msg, variant: 'error' });
    }
  };

  const handleFinderAnswerSubmit = async (matchId: string, prompts: Array<{ id: string }>) => {
    const current = finderAnswers[matchId] || {};
    const responses = prompts
      .map((q) => ({ question_id: q.id, answer: (current[q.id] || '').trim() }))
      .filter((r) => r.answer.length > 0);

    if (responses.length === 0 || responses.some((r) => r.answer.length < 2)) {
      pushToast({
        title: 'Please answer the owner verification questions based on the physical item',
        variant: 'error',
      });
      return;
    }

    setSubmittingFinderMatchId(matchId);
    try {
      const res = await apiRequest<{ evaluation: PrivateAnswerEvaluation }>(
        `/matches/${matchId}/finder-answers`,
        {
          method: 'POST',
          body: JSON.stringify({ responses }),
        }
      );
      setFinderEval((prev) => ({ ...prev, [matchId]: res.evaluation }));
      pushToast({
        title:
          res.evaluation.decision === 'Verified'
            ? 'Ownership Verified!'
            : 'Clarification Requested',
        description: res.evaluation.reasoning,
        variant: res.evaluation.decision === 'Verified' ? 'success' : 'info',
      });
    } catch (err) {
      pushToast({
        title: 'Could not evaluate answers',
        description: err instanceof Error ? err.message : 'Try again shortly.',
        variant: 'error',
      });
    } finally {
      setSubmittingFinderMatchId(null);
    }
  };

  if (result) {
    return (
      <AppShell title={isLost ? 'Lost Report Submitted' : 'Found Report Submitted'}>
        <div className="max-w-2xl mx-auto space-y-6">
          <div className="bg-white border border-[#E8EBE7] rounded-3xl p-8 text-center space-y-5 shadow-card">
            <div className="w-14 h-14 rounded-2xl bg-[#DDF3E8] text-[#176B4D] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <h2 className="font-display text-2xl font-bold text-[#202522]">
              {isLost ? 'Lost' : 'Found'} Report &amp; Private Proof Saved
            </h2>
            <p className="text-sm text-[#747B75] leading-relaxed">
              Your report and confidential details have been stored securely. AI matching does not run automatically—click{' '}
              <strong className="text-[#202522]">Start AI Matching</strong> below when you are ready to scan for matches.
            </p>

            {matchingStatus === 'idle' || matchingStatus === 'error' ? (
              <div className="space-y-3 pt-1">
                {matchingError && (
                  <div
                    role="alert"
                    className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-800 flex items-center justify-center gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{matchingError}</span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleStartMatching}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#176B4D] text-white text-sm font-semibold hover:bg-[#11513A] shadow-subtle"
                >
                  <Sparkles className="w-4 h-4 text-[#C6F36B]" />
                  Start AI Matching
                </button>
              </div>
            ) : matchingStatus === 'running' ? (
              <div className="rounded-2xl border border-[#176B4D]/25 bg-[#DDF3E8]/50 p-4 flex items-center justify-center gap-3">
                <Cpu className="w-5 h-5 text-[#176B4D] animate-spin shrink-0" />
                <span className="text-xs font-semibold text-[#176B4D]">
                  Running 8-Agent AI Matching Pipeline (Vision → Description → Location + Temporal → Matching)...
                </span>
              </div>
            ) : matchingResult ? (
              <div className="space-y-4 text-left bg-[#F8F8F4] border border-[#E8EBE7] rounded-2xl p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[#202522]">AI Matching Complete</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#DDF3E8] text-[#176B4D] text-xs font-bold">
                    {matchingResult.matchesCreated} Match(es)
                  </span>
                </div>
                <p className="text-xs text-[#747B75]">
                  {matchingResult.matchesCreated > 0
                    ? `Our Multi-Agent Matching Engine identified ${matchingResult.matchesCreated} candidate match(es).`
                    : 'No candidate matches crossed the threshold yet. Check back in the AI Matching Center as new reports arrive.'}
                </p>
                {matchingResult.usedFallback && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900">
                    Notice: Deterministic fallback scoring was used for part of this run because Gemini AI was not configured or temporarily unavailable.
                  </div>
                )}

                {/* For Found Items: show owner's private verification questions (never owner answers!) */}
                {!isLost &&
                  matchingResult.matches
                    .filter((m) => (m.owner_question_prompts || []).length > 0)
                    .map((m) => {
                      const prompts = m.owner_question_prompts || [];
                      const ev = finderEval[m.id];
                      return (
                        <div
                          key={m.id}
                          className="bg-white border border-[#176B4D]/25 rounded-2xl p-4 space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <span className="text-[11px] font-bold uppercase tracking-wider text-[#176B4D]">
                                Potential Matching Lost Report
                              </span>
                              <p className="text-sm font-bold text-[#202522]">
                                {m.lost_report?.item_name || 'Matched Lost Item'} ({Math.round(m.overall_score)}% match)
                              </p>
                            </div>
                            <Lock className="w-4 h-4 text-[#176B4D] shrink-0" />
                          </div>
                          <p className="text-xs text-[#59605A]">
                            Answer the owner&apos;s private questions based on the physical item you found. The owner&apos;s answers are never shown.
                          </p>

                          {ev && (
                            <div
                              className={`rounded-xl p-3 text-xs border ${
                                ev.decision === 'Verified'
                                  ? 'bg-[#DDF3E8]/60 border-[#176B4D]/25 text-[#176B4D]'
                                  : 'bg-amber-50 border-amber-200 text-amber-900'
                              }`}
                            >
                              <p className="font-bold">
                                {ev.decision === 'Verified'
                                  ? `Verified (${ev.similarity_score}% semantic similarity)`
                                  : 'Clarification Requested'}
                              </p>
                              <p className="mt-1 text-[#202522]">{ev.reasoning}</p>
                              {ev.clarification_prompt && (
                                <p className="mt-1 font-medium">{ev.clarification_prompt}</p>
                              )}
                            </div>
                          )}

                          {ev?.decision !== 'Verified' && (
                            <div className="space-y-3">
                              {prompts.map((q) => (
                                <div key={q.id} className="space-y-1">
                                  <label
                                    htmlFor={`finder-q-${m.id}-${q.id}`}
                                    className="block text-xs font-semibold text-[#202522]"
                                  >
                                    {q.prompt}
                                  </label>
                                  <input
                                    id={`finder-q-${m.id}-${q.id}`}
                                    type="text"
                                    value={finderAnswers[m.id]?.[q.id] || ''}
                                    onChange={(e) =>
                                      setFinderAnswers((prev) => ({
                                        ...prev,
                                        [m.id]: { ...(prev[m.id] || {}), [q.id]: e.target.value },
                                      }))
                                    }
                                    placeholder="Describe what you see on the physical item..."
                                    className="w-full px-3 py-2 rounded-xl border border-[#E8EBE7] bg-[#F8F8F4] text-xs focus:outline-none focus:border-[#176B4D]"
                                  />
                                </div>
                              ))}
                              <button
                                type="button"
                                disabled={submittingFinderMatchId === m.id}
                                onClick={() => handleFinderAnswerSubmit(m.id, prompts)}
                                className="px-4 py-2 rounded-xl bg-[#176B4D] text-white text-xs font-semibold hover:bg-[#11513A] disabled:opacity-60"
                              >
                                {submittingFinderMatchId === m.id
                                  ? 'Comparing Answers...'
                                  : 'Submit Physical Answers'}
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
              </div>
            ) : null}

            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => navigate('/matches')}
                className="px-5 py-2.5 rounded-xl bg-white border border-[#E8EBE7] text-[#202522] text-sm font-semibold hover:border-[#176B4D]/40"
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

        <form
          onSubmit={(e) => e.preventDefault()}
          className="bg-white border border-[#E8EBE7] rounded-3xl p-6 sm:p-8 shadow-subtle space-y-6"
        >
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

              {/* Private Ownership-Verification Questions */}
              {isLost ? (
                <div className="pt-3 border-t border-[#E8EBE7] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#176B4D]">
                        Private Ownership Questions
                      </h3>
                      <p className="text-[11px] text-[#747B75] mt-0.5">
                        Add questions &amp; your confidential answers. If a match is found, the finder answers the same questions—your answers are never exposed.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={tailoringQuestions}
                        onClick={() => void refreshSuggestedQuestions(true)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#F8F8F4] border border-[#E8EBE7] text-[#202522] text-xs font-semibold hover:border-[#176B4D]/40 disabled:opacity-50"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[#176B4D]" />
                        {tailoringQuestions ? 'Tailoring...' : 'Refresh Item Questions'}
                      </button>
                      {privateQuestions.length < 5 && (
                        <button
                          type="button"
                          onClick={() => {
                            userEditedPromptsRef.current = true;
                            hasGeneratedQuestionsRef.current = true;
                            setPrivateQuestions((prev) => [
                              ...prev,
                              {
                                id: `pq${prev.length + 1}_${Date.now().toString().slice(-4)}`,
                                prompt: '',
                                answer: '',
                              },
                            ]);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#DDF3E8] text-[#176B4D] text-xs font-semibold hover:bg-[#cbead9]"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add Question
                        </button>
                      )}
                    </div>
                  </div>

                  {tailoringQuestions && (
                    <div className="rounded-xl bg-[#DDF3E8]/50 border border-[#176B4D]/20 px-3 py-2 text-xs text-[#176B4D] flex items-center gap-2">
                      <Cpu className="w-4 h-4 animate-spin shrink-0" />
                      <span>
                        {files[0]
                          ? 'Analyzing your uploaded photograph to generate image-specific ownership questions...'
                          : 'Tailoring item-specific ownership questions from your report details...'}
                      </span>
                    </div>
                  )}

                  {!tailoringQuestions && questionStatusNote && (
                    <div
                      className={`rounded-xl px-3 py-2 text-xs border flex items-center gap-2 ${
                        questionStatusNote.tone === 'vision' || questionsSource === 'image_vision'
                          ? 'bg-[#DDF3E8]/50 border-[#176B4D]/25 text-[#176B4D]'
                          : questionStatusNote.tone === 'warning'
                          ? 'bg-amber-50 border-amber-200 text-amber-900'
                          : 'bg-[#F8F8F4] border-[#E8EBE7] text-[#59605A]'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span>{questionStatusNote.text}</span>
                    </div>
                  )}

                  {visualWarning && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{visualWarning}</span>
                    </div>
                  )}

                  <div className="space-y-3">
                    {privateQuestions.map((q, idx) => (
                      <div
                        key={q.id}
                        className="rounded-2xl border border-[#E8EBE7] bg-[#F8F8F4]/50 p-3.5 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-[#202522]">
                            Private Question {idx + 1}
                          </span>
                          {privateQuestions.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                userEditedPromptsRef.current = true;
                                hasGeneratedQuestionsRef.current = true;
                                setPrivateQuestions((prev) => prev.filter((item) => item.id !== q.id));
                              }}
                              className="text-[11px] text-[#747B75] hover:text-rose-700"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                        <input
                          type="text"
                          value={q.prompt}
                          onChange={(e) => {
                            userEditedPromptsRef.current = true;
                            hasGeneratedQuestionsRef.current = true;
                            setPrivateQuestions((prev) =>
                              prev.map((item) => (item.id === q.id ? { ...item, prompt: e.target.value } : item))
                            );
                          }}
                          placeholder="Question shown to a matched finder based on this item..."
                          className="w-full px-3 py-2 rounded-xl border border-[#E8EBE7] bg-white text-xs focus:outline-none focus:border-[#176B4D]"
                        />
                        <input
                          type="text"
                          value={q.answer}
                          onChange={(e) => {
                            hasGeneratedQuestionsRef.current = true;
                            setPrivateQuestions((prev) =>
                              prev.map((item) => (item.id === q.id ? { ...item, answer: e.target.value } : item))
                            );
                          }}
                          placeholder="Enter your confidential answer (never shown publicly or to the finder)..."
                          className="w-full px-3 py-2 rounded-xl border border-[#E8EBE7] bg-white text-xs focus:outline-none focus:border-[#176B4D]"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-[#E8EBE7] bg-[#F8F8F4]/60 p-4 text-xs text-[#59605A] leading-relaxed">
                  <strong className="text-[#202522]">Private Ownership Questions:</strong> After you save this
                  report and run AI Matching, if a matching lost report includes private verification questions,
                  you will be shown those questions so you can answer based on the physical item (without seeing
                  the owner&apos;s answers).
                </div>
              )}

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
                key="continue-step-btn"
                type="button"
                onClick={handleStepAdvance}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#176B4D] text-white text-sm font-semibold hover:bg-[#11513A]"
              >
                Continue
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                key="save-report-btn"
                type="button"
                disabled={submitting}
                onClick={handleSaveReport}
                aria-label={`Save ${isLost ? 'Lost' : 'Found'} Report`}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#176B4D] text-white text-sm font-semibold hover:bg-[#11513A] disabled:opacity-60 shadow-subtle"
              >
                {submitting ? 'Saving Report...' : 'Save Report'}
                <CheckCircle2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </form>
      </div>
    </AppShell>
  );
};
