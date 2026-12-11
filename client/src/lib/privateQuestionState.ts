export interface EditablePrivateQuestion {
  id: string;
  prompt: string;
  answer: string;
}

export type QuestionGenerationSource = 'initial' | 'item_details' | 'image_vision';

export function getImagesSignature(
  files: ReadonlyArray<{ name: string; size: number; lastModified: number }>
): string {
  if (!files || files.length === 0) return 'none';
  return files.map((f) => `${f.name}:${f.size}:${f.lastModified}`).join('|');
}

export function shouldAutoTailorOnStep4(params: {
  isLost: boolean;
  hasGeneratedQuestions: boolean;
  currentImageSignature: string;
  analyzedImageSignature: string | null;
  userEditedPrompts: boolean;
}): boolean {
  if (!params.isLost) return false;
  if (!params.hasGeneratedQuestions) return true;

  // When a photo is added or replaced, analyze the new image unless the user manually locked custom prompts
  if (
    params.currentImageSignature !== 'none' &&
    params.currentImageSignature !== params.analyzedImageSignature &&
    !params.userEditedPrompts
  ) {
    return true;
  }

  return false;
}

export function applySuggestedQuestionsSafely(params: {
  currentQuestions: EditablePrivateQuestion[];
  currentSource: QuestionGenerationSource;
  nextPrompts: Array<{ id: string; prompt: string }>;
  nextSource: 'image_vision' | 'item_details';
  explicitRefresh: boolean;
  requestSeq: number;
  latestSeq: number;
}): {
  updated: boolean;
  questions: EditablePrivateQuestion[];
  source: QuestionGenerationSource;
} {
  if (params.requestSeq !== params.latestSeq) {
    return {
      updated: false,
      questions: params.currentQuestions,
      source: params.currentSource,
    };
  }

  if (!Array.isArray(params.nextPrompts) || params.nextPrompts.length === 0) {
    return {
      updated: false,
      questions: params.currentQuestions,
      source: params.currentSource,
    };
  }

  // Never allow lower-confidence generic/item-detail prompts to overwrite valid AI image-generated questions automatically
  if (
    !params.explicitRefresh &&
    params.currentSource === 'image_vision' &&
    params.nextSource !== 'image_vision'
  ) {
    return {
      updated: false,
      questions: params.currentQuestions,
      source: params.currentSource,
    };
  }

  const answerById = new Map(
    params.currentQuestions.map((q) => [q.id, q.answer])
  );

  const merged: EditablePrivateQuestion[] = params.nextPrompts.map((nextQ, idx) => {
    const id = nextQ.id || `pq${idx + 1}`;
    const preservedAnswer =
      answerById.get(id) ??
      params.currentQuestions[idx]?.answer ??
      '';
    return {
      id,
      prompt: nextQ.prompt,
      answer: preservedAnswer,
    };
  });

  // Preserve any extra user-added questions beyond the generated set that still hold custom text/answers
  const extraRows = params.currentQuestions
    .slice(params.nextPrompts.length)
    .filter((q) => q.prompt.trim().length > 0 || q.answer.trim().length > 0);

  return {
    updated: true,
    questions: [...merged, ...extraRows],
    source: params.nextSource,
  };
}
