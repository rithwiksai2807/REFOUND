import { ItemReportRecord, TemporalAgentOutput } from '../types/domain.js';

export function runTemporalAgent(
  lostReport: Pick<ItemReportRecord, 'event_date' | 'event_time'>,
  foundReport: Pick<ItemReportRecord, 'event_date' | 'event_time'>
): TemporalAgentOutput {
  if (!lostReport.event_date || !foundReport.event_date) {
    return {
      days_apart: null,
      temporal_score: null,
      plausible_sequence: true,
      notes: 'Missing event date on one or both reports; temporal dimension treated as unknown.',
    };
  }

  const lostTime = new Date(`${lostReport.event_date}T${normalizeTime(lostReport.event_time)}`).getTime();
  const foundTime = new Date(`${foundReport.event_date}T${normalizeTime(foundReport.event_time)}`).getTime();

  if (Number.isNaN(lostTime) || Number.isNaN(foundTime)) {
    return {
      days_apart: null,
      temporal_score: null,
      plausible_sequence: true,
      notes: 'Unparseable date format; temporal score omitted.',
    };
  }

  const diffHours = (foundTime - lostTime) / (1000 * 60 * 60);
  const daysApart = Math.round((Math.abs(diffHours) / 24) * 10) / 10;

  // Usually an item is found AFTER or on the same day it was lost.
  // Allow slight reporting inaccuracy of up to 24 hours before lost timestamp.
  if (diffHours < -48) {
    return {
      days_apart: daysApart,
      temporal_score: 12,
      plausible_sequence: false,
      notes: `Found date precedes lost date by ~${daysApart} days, which is unusual unless the owner misremembered the date lost.`,
    };
  }

  let score: number;
  if (daysApart <= 0.5) {
    score = 96;
  } else if (daysApart <= 2) {
    score = 88;
  } else if (daysApart <= 7) {
    score = 75;
  } else if (daysApart <= 21) {
    score = 58;
  } else if (daysApart <= 60) {
    score = 38;
  } else {
    score = 18;
  }

  return {
    days_apart: daysApart,
    temporal_score: score,
    plausible_sequence: true,
    notes:
      diffHours >= 0
        ? `Found ~${daysApart} day(s) after reported loss — plausible recovery timeline.`
        : `Reported within ~${daysApart} day(s) of each other (minor timestamp variance).`,
  };
}

function normalizeTime(time: string | null): string {
  if (!time) return '12:00:00';
  const match = time.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return '12:00:00';
  const hh = match[1].padStart(2, '0');
  const mm = match[2];
  return `${hh}:${mm}:00`;
}
