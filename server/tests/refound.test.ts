import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { runLocationAgent } from '../src/agents/locationAgent.js';
import { runMatchingAgent } from '../src/agents/matchingAgent.js';
import { runNotificationAgent } from '../src/agents/notificationAgent.js';
import { checkCandidateObjectCompatibility } from '../src/agents/objectCompatibility.js';
import { computePreFilterCandidateScore } from '../src/agents/orchestrator.js';
import { runTemporalAgent } from '../src/agents/temporalAgent.js';
import {
  buildItemSpecificQuestionTemplates,
  comparePrivateQuestionAnswers,
  evaluateVerificationResponses,
  generateVerificationQuestions,
  suggestOwnerPrivateQuestions,
} from '../src/agents/verificationAgent.js';
import {
  applySuggestedQuestionsSafely,
  getImagesSignature,
  shouldAutoTailorOnStep4,
} from '../../client/src/lib/privateQuestionState.js';
import { createApp } from '../src/app.js';
import { createRequireAuth, TokenVerifier } from '../src/middleware/auth.js';
import { InMemoryRepository } from '../src/repositories/memoryRepo.js';
import { ItemReportRecord } from '../src/types/domain.js';
import { DEMO_IMAGES } from '../src/utils/demoImages.js';
import { validateUploadedImage } from '../src/utils/imageValidation.js';

describe('RE:FOUND Automated Verification Suite', () => {
  const repo = new InMemoryRepository();
  let server: http.Server;
  let baseUrl: string;

  const mockVerifier: TokenVerifier = {
    async verifyIdToken(token: string) {
      if (token === 'token-owner') return { uid: 'user-owner', email: 'owner@campus.edu', name: 'Owner User' };
      if (token === 'token-finder') return { uid: 'user-finder', email: 'finder@campus.edu', name: 'Finder User' };
      if (token === 'token-stranger') return { uid: 'user-stranger', email: 'stranger@campus.edu', name: 'Stranger' };
      if (token === 'token-admin') return { uid: 'user-admin', email: 'admin@campus.edu', name: 'Admin User' };
      if (token === 'token-suspended') return { uid: 'user-suspended', email: 'sus@campus.edu', name: 'Suspended' };
      throw new Error('Invalid token');
    },
    async getUserProfile(uid, fallbackEmail, fallbackName) {
      const existing = await repo.getProfile(uid);
      if (existing) {
        return {
          id: existing.id,
          email: existing.email,
          role: existing.role,
          full_name: existing.full_name,
          account_status: existing.account_status,
        };
      }
      const created = await repo.upsertProfile({
        id: uid,
        email: fallbackEmail,
        full_name: fallbackName,
        phone: null,
        role: uid === 'user-admin' ? 'admin' : 'user',
        account_status: uid === 'user-suspended' ? 'suspended' : 'active',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      return {
        id: created.id,
        email: created.email,
        role: created.role,
        full_name: created.full_name,
        account_status: created.account_status,
      };
    },
  };

  before(async () => {
    const authMiddleware = createRequireAuth(mockVerifier, true);
    const app = createApp({
      repo,
      authMiddleware,
      forceConfigured: true,
      disableRateLimit: true,
    });
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}/api`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('1. User Authentication: rejects missing/invalid tokens & suspended accounts', async () => {
    const noToken = await fetch(`${baseUrl}/profile/me`);
    assert.equal(noToken.status, 401);

    const badToken = await fetch(`${baseUrl}/profile/me`, {
      headers: { Authorization: 'Bearer invalid-jwt' },
    });
    assert.equal(badToken.status, 401);

    const suspended = await fetch(`${baseUrl}/profile/me`, {
      headers: { Authorization: 'Bearer token-suspended' },
    });
    assert.equal(suspended.status, 403);

    const valid = await fetch(`${baseUrl}/profile/me`, {
      headers: { Authorization: 'Bearer token-owner' },
    });
    assert.equal(valid.status, 200);
    const body = (await valid.json()) as { profile: { role: string } };
    assert.equal(body.profile.role, 'user');
  });

  it('2. Image Upload Validation: checks magic bytes, MIME types, and 5MB cap', () => {
    const validJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const resJpeg = validateUploadedImage({
      buffer: validJpeg,
      declaredMime: 'image/jpeg',
      originalName: 'photo.jpg',
    });
    assert.equal(resJpeg.valid, true);

    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    assert.equal(
      validateUploadedImage({ buffer: validPng, declaredMime: 'image/png', originalName: 'item.png' }).valid,
      true
    );

    // Spoofed text file disguised as image/jpeg
    const spoofed = Buffer.from('#!/bin/bash\nrm -rf /', 'utf8');
    const spoofRes = validateUploadedImage({
      buffer: spoofed,
      declaredMime: 'image/jpeg',
      originalName: 'evil.jpg',
    });
    assert.equal(spoofRes.valid, false);

    // Oversized buffer > 5MB
    const oversized = Buffer.alloc(5 * 1024 * 1024 + 10);
    validJpeg.copy(oversized);
    const sizeRes = validateUploadedImage({
      buffer: oversized,
      declaredMime: 'image/jpeg',
      originalName: 'huge.jpg',
    });
    assert.equal(sizeRes.valid, false);
  });

  it('3. Location & Timestamp Compatibility: Haversine proximity, missing coords neutrality, chronological sequence', () => {
    const closeLoc = runLocationAgent(
      { latitude: 37.4275, longitude: -122.1701, location_description: 'Green Library' },
      { latitude: 37.4278, longitude: -122.1697, location_description: 'Library Bike Racks' }
    );
    assert.ok(closeLoc.distance_km !== null && closeLoc.distance_km < 0.1);
    assert.ok(closeLoc.location_score !== null && closeLoc.location_score >= 90);

    const missingCoords = runLocationAgent(
      { latitude: null, longitude: null, location_description: 'Student Center' },
      { latitude: 37.4278, longitude: -122.1697, location_description: 'Engineering Quad' }
    );
    assert.equal(missingCoords.location_score, null);
    assert.equal(missingCoords.missing_coordinates, true);

    const validTime = runTemporalAgent(
      { event_date: '2026-12-07', event_time: '14:00' },
      { event_date: '2026-12-07', event_time: '17:00' }
    );
    assert.equal(validTime.plausible_sequence, true);
    assert.ok((validTime.temporal_score ?? 0) >= 90);

    const implausibleTime = runTemporalAgent(
      { event_date: '2026-12-10', event_time: '14:00' },
      { event_date: '2026-12-05', event_time: '10:00' }
    );
    assert.equal(implausibleTime.plausible_sequence, false);
    assert.ok((implausibleTime.temporal_score ?? 100) < 25);
  });

  it('4. AI Matching & Pre-Filtering: handles missing evidence neutrally and filters implausible candidates', async () => {
    const lost: ItemReportRecord = {
      id: 'l1',
      user_id: 'u1',
      report_type: 'lost',
      item_name: 'Bellroy Black Laptop Backpack',
      category: 'Bags',
      description: 'Matte black nylon backpack with mountain patch lost near library.',
      brand: 'Bellroy',
      colour: 'Black',
      distinctive_features: 'Mountain patch',
      latitude: 37.4275,
      longitude: -122.1701,
      location_description: 'Green Library',
      event_date: '2026-12-07',
      event_time: '16:00',
      storage_status: null,
      status: 'open',
      is_demo: false,
      created_at: new Date().toISOString(),
      images: [],
    };
    const foundMatch: ItemReportRecord = {
      ...lost,
      id: 'f1',
      user_id: 'u2',
      report_type: 'found',
      item_name: 'Black Nylon Backpack',
      location_description: 'Green Library East',
      latitude: 37.4277,
      longitude: -122.1699,
      event_time: '17:30',
    };
    const distantUnrelated: ItemReportRecord = {
      ...lost,
      id: 'f2',
      user_id: 'u3',
      report_type: 'found',
      item_name: 'Silver House Keys',
      category: 'Keys',
      description: 'Three silver keys on a brass ring.',
      brand: null,
      colour: 'Silver',
      latitude: 39.0,
      longitude: -120.0,
      location_description: 'Tahoe Station',
    };

    const preGood = computePreFilterCandidateScore(
      lost,
      foundMatch,
      runLocationAgent(lost, foundMatch),
      runTemporalAgent(lost, foundMatch)
    );
    const preBad = computePreFilterCandidateScore(
      lost,
      distantUnrelated,
      runLocationAgent(lost, distantUnrelated),
      runTemporalAgent(lost, distantUnrelated)
    );
    assert.ok(preGood >= 50);
    assert.equal(preBad, 0);

    const matchOutput = await runMatchingAgent({
      lostReport: lost,
      foundReport: foundMatch,
      lostVision: null,
      foundVision: null,
      lostDescription: null,
      foundDescription: null,
      locationResult: runLocationAgent(lost, foundMatch),
      temporalResult: runTemporalAgent(lost, foundMatch),
      weights: { visual: 0.3, description: 0.25, category: 0.15, location: 0.2, temporal: 0.1 },
    });
    assert.ok(matchOutput.overall_score >= 60);
    assert.ok(matchOutput.evidence_coverage < 100); // Visual missing -> neutral, not 0-penalized
    assert.equal(matchOutput.visual_score, null);
  });

  it('5. Notification Deduplication: creates notification once per dedupKey', async () => {
    const first = await runNotificationAgent(
      {
        userId: 'user-owner',
        title: 'Match Alert',
        message: 'A match was found.',
        notificationType: 'Potential Match Found',
        dedupKey: 'unique-key-1',
      },
      repo
    );
    const second = await runNotificationAgent(
      {
        userId: 'user-owner',
        title: 'Match Alert',
        message: 'A match was found.',
        notificationType: 'Potential Match Found',
        dedupKey: 'unique-key-1',
      },
      repo
    );
    assert.equal(first.delivered, true);
    assert.equal(second.deduplicated, true);
  });

  it('6. Full End-to-End Workflow & Unauthorized Access Prevention: Lost -> Found -> Match -> Verify -> Notify -> Recover', async () => {
    // A. Owner submits Lost Report
    const cloudinaryUrl = 'https://res.cloudinary.com/demo/image/upload/v1733730000/refound-items/backpack.jpg';
    const lostRes = await fetch(`${baseUrl}/reports`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-owner',
      },
      body: JSON.stringify({
        report_type: 'lost',
        item_name: 'Matte Black Bellroy Backpack',
        category: 'Bags',
        description: 'Matte black nylon laptop backpack with embroidered mountain patch left at library.',
        brand: 'Bellroy',
        colour: 'Black',
        distinctive_features: 'Embroidered mountain patch and brass zipper pull',
        private_details: 'Cobalt blue carabiner and silver 14-inch laptop sleeve inside front pocket',
        private_questions: [
          {
            id: 'pq-carabiner',
            prompt: 'What accessory is clipped inside the front pocket?',
            answer: 'A cobalt blue aluminum carabiner clipped beside the sleeve.',
          },
          {
            id: 'pq-sleeve',
            prompt: 'What protective sleeve is inside the backpack?',
            answer: 'A silver padded 14-inch laptop sleeve.',
          },
        ],
        latitude: 37.4275,
        longitude: -122.1701,
        location_description: 'Green Library West Alcove',
        event_date: '2026-12-07',
        event_time: '16:30',
        image_urls: [cloudinaryUrl],
      }),
    });
    assert.equal(lostRes.status, 201);
    const lostData = (await lostRes.json()) as { report: ItemReportRecord };
    assert.equal(lostData.report.images?.[0]?.image_url, cloudinaryUrl);

    // Duplicate identical report is blocked with 409
    const dupRes = await fetch(`${baseUrl}/reports`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-owner',
      },
      body: JSON.stringify({
        report_type: 'lost',
        item_name: 'Matte Black Bellroy Backpack',
        category: 'Bags',
        description: 'Matte black nylon laptop backpack with embroidered mountain patch left at library.',
        brand: 'Bellroy',
        colour: 'Black',
        distinctive_features: 'Embroidered mountain patch and brass zipper pull',
        private_details: 'Cobalt blue carabiner',
        location_description: 'Green Library West Alcove',
        event_date: '2026-12-07',
        image_urls: [cloudinaryUrl],
      }),
    });
    assert.equal(dupRes.status, 409);

    // B. Finder submits Found Report (saved WITHOUT starting AI matching automatically)
    const foundRes = await fetch(`${baseUrl}/reports`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-finder',
      },
      body: JSON.stringify({
        report_type: 'found',
        item_name: 'Black Nylon Laptop Backpack',
        category: 'Bags',
        description: 'Black nylon laptop backpack with small mountain patch found near library bike racks.',
        brand: 'Bellroy',
        colour: 'Black',
        distinctive_features: 'Mountain patch and brass zipper pulls',
        private_details: 'Inside front zipper: cobalt blue carabiner and silver laptop sleeve',
        latitude: 37.4278,
        longitude: -122.1697,
        location_description: 'Green Library East Bike Racks',
        event_date: '2026-12-07',
        event_time: '18:00',
        storage_status: 'institutional_office',
        storage_notes: 'Security Desk Shelf B-4',
      }),
    });
    assert.equal(foundRes.status, 201);
    const foundData = (await foundRes.json()) as {
      report: ItemReportRecord;
      orchestration: unknown;
    };
    assert.equal(foundData.orchestration, null);

    // No matches created before clicking "Start AI Matching"
    const preMatchesRes = await fetch(`${baseUrl}/matches/my`, {
      headers: { Authorization: 'Bearer token-owner' },
    });
    assert.equal(preMatchesRes.status, 200);
    const preMatchesBody = (await preMatchesRes.json()) as { matches: unknown[] };
    assert.equal(preMatchesBody.matches.length, 0);

    // Explicit manual trigger via POST /api/reports/:id/reprocess ("Start AI Matching")
    const reprocessRes = await fetch(`${baseUrl}/reports/${foundData.report.id}/reprocess`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-finder' },
    });
    assert.equal(reprocessRes.status, 200);
    const reprocessBody = (await reprocessRes.json()) as {
      orchestration: { matchesCreated: number };
      matches: Array<{ id: string }>;
    };
    assert.ok(reprocessBody.orchestration.matchesCreated >= 1);

    // C. Confidentiality Check: Stranger inspecting Found or Lost Report cannot see private fields or answers
    const strangerReportRes = await fetch(`${baseUrl}/reports/${foundData.report.id}`, {
      headers: { Authorization: 'Bearer token-stranger' },
    });
    assert.equal(strangerReportRes.status, 200);
    const strangerReportBody = (await strangerReportRes.json()) as { report: Record<string, unknown> };
    assert.equal(strangerReportBody.report.private_details, undefined);
    assert.equal(strangerReportBody.report.storage_notes, undefined);

    const strangerLostRes = await fetch(`${baseUrl}/reports/${lostData.report.id}`, {
      headers: { Authorization: 'Bearer token-stranger' },
    });
    assert.equal(strangerLostRes.status, 200);
    const strangerLostBody = (await strangerLostRes.json()) as { report: Record<string, unknown> };
    assert.equal(strangerLostBody.report.private_questions, undefined);

    // D. Owner fetches Match
    const myMatchesRes = await fetch(`${baseUrl}/matches/my`, {
      headers: { Authorization: 'Bearer token-owner' },
    });
    assert.equal(myMatchesRes.status, 200);
    const myMatches = (await myMatchesRes.json()) as { matches: Array<{ id: string }> };
    assert.ok(myMatches.matches.length >= 1);
    const matchId = myMatches.matches[0].id;

    // Unauthorized access: Stranger cannot access owner/finder match details
    const strangerMatchRes = await fetch(`${baseUrl}/matches/${matchId}`, {
      headers: { Authorization: 'Bearer token-stranger' },
    });
    assert.equal(strangerMatchRes.status, 403);

    // E. Ownership Verification: Start challenge -> secrets NOT leaked -> Owner answers accurately
    const startVerifRes = await fetch(`${baseUrl}/verifications/start`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-owner',
      },
      body: JSON.stringify({ match_id: matchId }),
    });
    assert.equal(startVerifRes.status, 201);
    const verifStartBody = (await startVerifRes.json()) as {
      session: { id: string; questions: Array<{ id: string; prompt: string }>; expected_criteria?: unknown };
    };
    assert.equal(verifStartBody.session.expected_criteria, undefined);
    assert.ok(!JSON.stringify(verifStartBody.session.questions).includes('cobalt blue carabiner'));

    const submitVerifRes = await fetch(`${baseUrl}/verifications/${verifStartBody.session.id}/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-owner',
      },
      body: JSON.stringify({
        responses: verifStartBody.session.questions.map((q) => ({
          question_id: q.id,
          answer:
            'Inside the front zipper pocket there is a cobalt blue aluminum carabiner and a silver padded 14-inch laptop sleeve. It is a Bellroy matte black nylon backpack with an embroidered mountain patch and brass zipper pulls, lost at Green Library West Alcove on 2026-12-07 at 16:30.',
        })),
      }),
    });
    assert.equal(submitVerifRes.status, 200);
    const verifEvalBody = (await submitVerifRes.json()) as {
      session: { id: string; verification_status: string };
    };
    assert.ok(['Verified', 'Needs Manual Review', 'Rejected'].includes(verifEvalBody.session.verification_status));

    // If AI judge was conservative, exercise Administrator Manual Review to verify
    if (verifEvalBody.session.verification_status !== 'Verified') {
      const adminReviewRes = await fetch(
        `${baseUrl}/admin/verifications/${verifEvalBody.session.id}/review`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer token-admin',
          },
          body: JSON.stringify({ decision: 'Verified', notes: 'Confirmed private details manually.' }),
        }
      );
      assert.equal(adminReviewRes.status, 200);
    }

    // F. Notifications were generated for Owner
    const notifRes = await fetch(`${baseUrl}/notifications`, {
      headers: { Authorization: 'Bearer token-owner' },
    });
    assert.equal(notifRes.status, 200);
    const notifBody = (await notifRes.json()) as { notifications: Array<{ id: string }> };
    assert.ok(notifBody.notifications.length >= 2);

    // G. Coordinated Recovery: Propose handover -> Both parties confirm -> Successfully Recovered
    const recCreateRes = await fetch(`${baseUrl}/recovery`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-owner',
      },
      body: JSON.stringify({
        match_id: matchId,
        handover_location: 'Central Library Security Desk',
        is_safe_hub: true,
      }),
    });
    assert.equal(recCreateRes.status, 201);
    const recCreated = (await recCreateRes.json()) as { recovery: { id: string } };

    const ownerConfirm = await fetch(`${baseUrl}/recovery/${recCreated.recovery.id}/advance`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-owner',
      },
      body: JSON.stringify({ action: 'confirm_handover' }),
    });
    assert.equal(ownerConfirm.status, 200);

    const finderConfirm = await fetch(`${baseUrl}/recovery/${recCreated.recovery.id}/advance`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-finder',
      },
      body: JSON.stringify({ action: 'confirm_handover' }),
    });
    assert.equal(finderConfirm.status, 200);
    const finalRec = (await finderConfirm.json()) as { recovery: { recovery_status: string } };
    assert.equal(finalRec.recovery.recovery_status, 'Successfully Recovered');

    // H. Role-based Authorization: Regular user blocked from Admin routes; Admin allowed
    const userAdminRes = await fetch(`${baseUrl}/admin/overview`, {
      headers: { Authorization: 'Bearer token-owner' },
    });
    assert.equal(userAdminRes.status, 403);

    const adminRes = await fetch(`${baseUrl}/admin/overview`, {
      headers: { Authorization: 'Bearer token-admin' },
    });
    assert.equal(adminRes.status, 200);

    // Self-elevation attempt via PATCH /profile/me cannot change role
    await fetch(`${baseUrl}/profile/me`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-owner',
      },
      body: JSON.stringify({ full_name: 'Owner Updated', role: 'admin' }),
    });
    const ownerProfile = await repo.getProfile('user-owner');
    assert.equal(ownerProfile?.role, 'user');
    assert.equal(lostData.report.is_demo, false);

    // Direct unit check on question generator non-leaking behavior
    const gen = await generateVerificationQuestions({
      lostReport: lostData.report,
      foundReport: foundData.report,
    });
    assert.ok(gen.questions.length >= 2);
    const evalBad = await evaluateVerificationResponses({
      questions: gen.questions,
      expectedCriteria: gen.expectedCriteria,
      responses: gen.questions.map((q) => ({ question_id: q.id, answer: 'it is a bag' })),
      lostReport: lostData.report,
      foundReport: foundData.report,
    });
    assert.notEqual(evalBad.decision, 'Verified');
  });

  it('7. Demo Status, Image Analysis Upload & Honest Live vs Fallback Telemetry', async () => {
    const statusRes = await fetch(`${baseUrl}/demo/status`);
    assert.equal(statusRes.status, 200);
    const statusBody = (await statusRes.json()) as {
      gemini_configured: boolean;
      gemini_reachable: boolean;
      error: string | null;
    };
    assert.equal(typeof statusBody.gemini_configured, 'boolean');
    assert.equal(typeof statusBody.gemini_reachable, 'boolean');

    // Upload genuine PNG to /api/demo/analyze-image
    const form = new FormData();
    form.append('image', new Blob([new Uint8Array(DEMO_IMAGES.backpackLost.buffer)], { type: 'image/png' }), 'backpack.png');
    form.append('item_name', 'Black Backpack');
    form.append('category', 'Bags');
    form.append('description', 'Matte black nylon backpack with small green patch.');

    const analyzeRes = await fetch(`${baseUrl}/demo/analyze-image`, {
      method: 'POST',
      body: form,
    });
    assert.equal(analyzeRes.status, 200);
    const analyzeBody = (await analyzeRes.json()) as {
      vision: { engine: string; output: { detected_object: string; predicted_category: string; used_fallback: boolean } };
      description: { engine: string; output: { normalized_keywords: string[] } };
    };
    assert.ok(analyzeBody.vision.output.detected_object.length > 0);
    assert.ok(analyzeBody.description.output.normalized_keywords.length > 0);
    if (!statusBody.gemini_configured) {
      assert.equal(analyzeBody.vision.engine, 'deterministic_fallback');
      assert.equal(analyzeBody.vision.output.used_fallback, true);
    }

    // Run Demo pipeline and confirm agent engine attribution is truthful
    const demoRunRes = await fetch(`${baseUrl}/demo/run`, { method: 'POST' });
    assert.equal(demoRunRes.status, 200);
    const demoRunBody = (await demoRunRes.json()) as {
      gemini_live: boolean;
      results: Array<{
        agent_logs: Array<{ agent_name: string; engine: string }>;
        match: { overall_score: number };
      }>;
    };
    assert.equal(demoRunBody.results.length, 2);
    assert.ok(demoRunBody.results[0].agent_logs.some((l) => l.agent_name === 'Location Agent' && l.engine === 'deterministic_algorithm'));
    if (!statusBody.gemini_reachable) {
      assert.equal(demoRunBody.gemini_live, false);
    }
  });

  it('8. Private Ownership Questions & Flexible Semantic Answer Comparison (No Admin Dependency)', async () => {
    const ownerQuestions = [
      {
        id: 'q-keys-1',
        prompt: 'What is the condition of the keys?',
        answer: 'The keys are rusty and slightly bent.',
      },
    ];

    const sampleLostKeyReport: ItemReportRecord = {
      id: 'sample-lost-keys',
      user_id: 'user-owner',
      report_type: 'lost',
      item_name: 'Vintage Brass Keychain Set',
      category: 'Keys',
      description: 'Set of three older house keys on a steel ring lost near Science Hall.',
      brand: null,
      colour: 'Brass',
      distinctive_features: 'Tarnished edges on two keys',
      latitude: 37.4281,
      longitude: -122.1712,
      location_description: 'Science Hall North Steps',
      event_date: '2026-12-08',
      event_time: '09:15',
      storage_status: null,
      status: 'open',
      is_demo: false,
      created_at: new Date().toISOString(),
      images: [],
    };
    const sampleFoundKeyReport: ItemReportRecord = {
      ...sampleLostKeyReport,
      id: 'sample-found-keys',
      user_id: 'user-finder',
      report_type: 'found',
      location_description: 'Science Hall Main Door',
      event_time: '10:00',
      storage_status: 'with_finder',
    };

    // Semantically equivalent phrasing must verify without exact word match
    const semanticMatch = await comparePrivateQuestionAnswers({
      questions: ownerQuestions,
      finderResponses: [
        {
          question_id: 'q-keys-1',
          answer: 'Some keys have rust marks and look damaged.',
        },
      ],
      lostReport: sampleLostKeyReport,
      foundReport: sampleFoundKeyReport,
    });
    assert.equal(semanticMatch.decision, 'Verified');
    assert.ok(semanticMatch.similarity_score >= 60);

    // Insufficient / vague evidence requests clarification rather than auto-rejecting
    const unclear = await comparePrivateQuestionAnswers({
      questions: ownerQuestions,
      finderResponses: [
        {
          question_id: 'q-keys-1',
          answer: 'Metal keys.',
        },
      ],
      lostReport: sampleLostKeyReport,
      foundReport: sampleFoundKeyReport,
    });
    assert.equal(unclear.decision, 'Needs Clarification');
    assert.ok(unclear.clarification_prompt && unclear.clarification_prompt.length > 0);

    // End-to-end API flow: Lost report with private questions -> Found report -> Manual Start AI Matching -> Finder answers
    const lostKeyRes = await fetch(`${baseUrl}/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-owner' },
      body: JSON.stringify({
        report_type: 'lost',
        item_name: 'Vintage Brass Keychain Set',
        category: 'Keys',
        description: 'Set of three older house keys on a steel ring lost near Science Hall.',
        brand: null,
        colour: 'Brass',
        distinctive_features: 'Tarnished edges on two keys',
        private_details: 'One key has a faded red sticker dot and the keys look worn.',
        private_questions: ownerQuestions,
        latitude: 37.4281,
        longitude: -122.1712,
        location_description: 'Science Hall North Steps',
        event_date: '2026-12-08',
        event_time: '09:15',
      }),
    });
    assert.equal(lostKeyRes.status, 201);
    const lostKeyData = (await lostKeyRes.json()) as { report: ItemReportRecord };

    const foundKeyRes = await fetch(`${baseUrl}/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-finder' },
      body: JSON.stringify({
        report_type: 'found',
        item_name: 'Three Worn Keys on Ring',
        category: 'Keys',
        description: 'Older brass house keys found outside Science Hall entrance.',
        brand: null,
        colour: 'Brass',
        distinctive_features: 'Two tarnished keys with wear',
        latitude: 37.4282,
        longitude: -122.171,
        location_description: 'Science Hall Main Door',
        event_date: '2026-12-08',
        event_time: '10:00',
        storage_status: 'with_finder',
      }),
    });
    assert.equal(foundKeyRes.status, 201);
    const foundKeyData = (await foundKeyRes.json()) as {
      report: ItemReportRecord;
      orchestration: unknown;
    };
    assert.equal(foundKeyData.orchestration, null);

    // Trigger manual AI matching
    const runMatchRes = await fetch(`${baseUrl}/reports/${foundKeyData.report.id}/reprocess`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-finder' },
    });
    assert.equal(runMatchRes.status, 200);
    const runMatchBody = (await runMatchRes.json()) as {
      matches: Array<{
        id: string;
        lost_report_id: string;
        owner_question_prompts?: Array<{ id: string; prompt: string }>;
      }>;
    };
    const keyMatch = runMatchBody.matches.find((m) => m.lost_report_id === lostKeyData.report.id);
    assert.ok(keyMatch);
    assert.ok((keyMatch.owner_question_prompts?.length ?? 0) >= 1);

    // Finder inspects match: prompts are visible, owner's answer is NEVER exposed
    const finderMatchRes = await fetch(`${baseUrl}/matches/${keyMatch.id}`, {
      headers: { Authorization: 'Bearer token-finder' },
    });
    assert.equal(finderMatchRes.status, 200);
    const finderMatchRaw = await finderMatchRes.text();
    assert.ok(!finderMatchRaw.includes('rusty and slightly bent'));

    // Finder submits semantically equivalent physical description -> Verified directly without admin
    const submitFinderRes = await fetch(`${baseUrl}/matches/${keyMatch.id}/finder-answers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-finder' },
      body: JSON.stringify({
        responses: [
          {
            question_id: 'q-keys-1',
            answer: 'Some keys have rust marks and look damaged.',
          },
        ],
      }),
    });
    assert.equal(submitFinderRes.status, 200);
    const submitFinderBody = (await submitFinderRes.json()) as {
      evaluation: { decision: string };
      finder_verification: { evaluation?: { decision: string } | null };
    };
    assert.equal(submitFinderBody.evaluation.decision, 'Verified');
    assert.equal(submitFinderBody.finder_verification.evaluation?.decision, 'Verified');
  });

  it('9. Strict Object Compatibility Checks & Item-Specific Ownership Questions (Dog vs Pants Rejected, Dog vs Dog, Keys vs Keys)', async () => {
    const weights = { visual: 0.3, description: 0.25, category: 0.15, location: 0.2, temporal: 0.1 };
    const sharedLocation = {
      latitude: 37.4275,
      longitude: -122.1701,
      location_description: 'Central Park Gate',
    };

    const lostDog: ItemReportRecord = {
      id: 'dog-lost-1',
      user_id: 'user-owner',
      report_type: 'lost',
      item_name: 'Brown Golden Retriever Dog',
      category: 'Other',
      description: 'Friendly brown dog lost near the park bench wearing a red collar.',
      brand: null,
      colour: 'Brown',
      distinctive_features: 'White chest patch and red collar',
      ...sharedLocation,
      event_date: '2026-12-09',
      event_time: '14:00',
      storage_status: null,
      status: 'open',
      is_demo: false,
      created_at: new Date().toISOString(),
      images: [],
    };

    const foundPants: ItemReportRecord = {
      id: 'pants-found-1',
      user_id: 'user-finder',
      report_type: 'found',
      item_name: 'Brown Cargo Pants',
      category: 'Clothing',
      description: 'Brown pants found near the park bench with red belt.',
      brand: null,
      colour: 'Brown',
      distinctive_features: 'Red drawstring near waist',
      ...sharedLocation,
      event_date: '2026-12-09',
      event_time: '15:00',
      storage_status: 'with_finder',
      status: 'open',
      is_demo: false,
      created_at: new Date().toISOString(),
      images: [],
    };

    const foundDog: ItemReportRecord = {
      ...lostDog,
      id: 'dog-found-1',
      user_id: 'user-finder',
      report_type: 'found',
      item_name: 'Friendly Brown Dog with Red Collar',
      description: 'Brown dog wearing a faded collar found near Central Park Gate.',
      event_time: '15:00',
      storage_status: 'with_finder',
    };

    const lostWallet: ItemReportRecord = {
      ...lostDog,
      id: 'wallet-lost-1',
      item_name: 'Black Leather Wallet',
      category: 'Wallets',
      description: 'Black slim bi-fold leather wallet lost near gym.',
      colour: 'Black',
    };

    const foundShoes: ItemReportRecord = {
      ...foundPants,
      id: 'shoes-found-1',
      item_name: 'Black Running Shoes',
      category: 'Clothing',
      description: 'Pair of black running shoes left near gym entrance.',
      colour: 'Black',
    };

    const lostKeys: ItemReportRecord = {
      ...lostDog,
      id: 'keys-lost-1',
      item_name: 'Set of Silver House Keys',
      category: 'Keys',
      description: 'Four silver house keys on a blue carabiner keychain.',
      colour: 'Silver',
      distinctive_features: 'Bent tip on brass mailbox key',
    };

    const foundKeys: ItemReportRecord = {
      ...foundPants,
      id: 'keys-found-1',
      item_name: 'Silver Keyring with House Keys',
      category: 'Keys',
      description: 'Keyring holding four silver keys found near the park bench.',
      colour: 'Silver',
      distinctive_features: 'Mailbox key slightly bent',
    };

    // 1. Dog vs Pants -> REJECT even with identical colour, location, date & vision
    assert.equal(
      computePreFilterCandidateScore(
        lostDog,
        foundPants,
        runLocationAgent(lostDog, foundPants),
        runTemporalAgent(lostDog, foundPants)
      ),
      0
    );
    const dogVsPants = await runMatchingAgent({
      lostReport: lostDog,
      foundReport: foundPants,
      lostVision: {
        detected_object: 'Brown Golden Retriever dog',
        predicted_category: 'Other',
        primary_colors: ['brown'],
        identified_brand: null,
        brand_guesses: [],
        material_or_finish: ['fur'],
        distinctive_visible_features: ['white chest patch', 'red collar'],
        other_visual_features: [],
        condition_notes: 'Clear animal photo.',
        visual_tags: ['dog', 'brown'],
        confidence_note: 'High visual certainty.',
        used_fallback: false,
      },
      foundVision: {
        detected_object: 'Brown cargo pants',
        predicted_category: 'Clothing',
        primary_colors: ['brown'],
        identified_brand: null,
        brand_guesses: [],
        material_or_finish: ['cotton'],
        distinctive_visible_features: [],
        other_visual_features: ['pockets'],
        condition_notes: 'Clear clothing photo.',
        visual_tags: ['pants', 'brown'],
        confidence_note: 'High visual certainty.',
        used_fallback: false,
      },
      lostDescription: null,
      foundDescription: null,
      locationResult: runLocationAgent(lostDog, foundPants),
      temporalResult: runTemporalAgent(lostDog, foundPants),
      weights,
    });
    assert.equal(dogVsPants.overall_score, 0);
    assert.equal(dogVsPants.confidence_level, 'Low Confidence');
    assert.ok(dogVsPants.conflicting_characteristics.some((c) => /incompatible/i.test(c)));

    // 2. Wallet vs Shoes -> REJECT
    const walletVsShoesCompat = checkCandidateObjectCompatibility({
      lostReport: lostWallet,
      foundReport: foundShoes,
    });
    assert.equal(walletVsShoesCompat.compatible, false);

    // 3. Dog vs Dog -> POTENTIAL MATCH
    const dogVsDog = await runMatchingAgent({
      lostReport: lostDog,
      foundReport: foundDog,
      lostVision: null,
      foundVision: null,
      lostDescription: null,
      foundDescription: null,
      locationResult: runLocationAgent(lostDog, foundDog),
      temporalResult: runTemporalAgent(lostDog, foundDog),
      weights,
    });
    assert.ok(dogVsDog.overall_score >= 60);

    // 4. Keys vs Keys -> POTENTIAL MATCH
    const keysVsKeys = await runMatchingAgent({
      lostReport: lostKeys,
      foundReport: foundKeys,
      lostVision: null,
      foundVision: null,
      lostDescription: null,
      foundDescription: null,
      locationResult: runLocationAgent(lostKeys, foundKeys),
      temporalResult: runTemporalAgent(lostKeys, foundKeys),
      weights,
    });
    assert.ok(keysVsKeys.overall_score >= 60);

    // 5. Uncertain visual recognition caps confidence and requests clarification
    const uncertainMatch = await runMatchingAgent({
      lostReport: { ...lostDog, images: [{ id: 'img-blurry', image_url: 'https://example.com/blur.jpg' }] },
      foundReport: foundDog,
      lostVision: {
        detected_object: 'Uncertain animal',
        predicted_category: 'Other',
        primary_colors: ['brown'],
        identified_brand: null,
        brand_guesses: [],
        material_or_finish: [],
        distinctive_visible_features: [],
        other_visual_features: [],
        condition_notes: 'Blurry dark photo.',
        visual_tags: ['brown'],
        confidence_note: 'Uncertain due to heavy motion blur.',
        used_fallback: false,
      },
      foundVision: null,
      lostDescription: null,
      foundDescription: null,
      locationResult: runLocationAgent(lostDog, foundDog),
      temporalResult: runTemporalAgent(lostDog, foundDog),
      weights,
    });
    assert.equal(uncertainMatch.confidence_level, 'Low Confidence');
    assert.ok(/clarification/i.test(uncertainMatch.recommended_action));

    // 6. Dog reports generate dog-specific questions (never rust/scratches!)
    const dogQuestions = buildItemSpecificQuestionTemplates({
      itemName: lostDog.item_name,
      category: lostDog.category,
      description: lostDog.description,
    });
    const dogText = dogQuestions.map((q) => q.prompt.toLowerCase()).join(' ');
    assert.ok(dogText.includes('collar') || dogText.includes('coat') || dogText.includes('dog'));
    assert.ok(!dogText.includes('rust'));
    assert.ok(!dogText.includes('scratches'));

    const dogGen = await generateVerificationQuestions({ lostReport: lostDog, foundReport: foundDog });
    const dogGenText = dogGen.questions.map((q) => q.prompt.toLowerCase()).join(' ');
    assert.ok(!dogGenText.includes('rust'));
    assert.ok(!dogGenText.includes('scratches'));

    // Also verify /api/reports/suggest-questions returns dog-specific prompts without creating reports
    const suggestDogRes = await fetch(`${baseUrl}/reports/suggest-questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-owner' },
      body: JSON.stringify({
        item_name: 'Lost Brown Dog',
        category: 'Other',
        description: 'Friendly brown puppy with white paw lost near the park.',
      }),
    });
    assert.equal(suggestDogRes.status, 200);
    const suggestDogBody = (await suggestDogRes.json()) as {
      questions: Array<{ id: string; prompt: string }>;
    };
    const suggestDogText = suggestDogBody.questions.map((q) => q.prompt.toLowerCase()).join(' ');
    assert.ok(suggestDogText.includes('collar') || suggestDogText.includes('coat') || suggestDogText.includes('dog'));
    assert.ok(!suggestDogText.includes('rust'));

    // 7. Key reports generate key-specific questions
    const keyQuestions = buildItemSpecificQuestionTemplates({
      itemName: lostKeys.item_name,
      category: lostKeys.category,
      description: lostKeys.description,
    });
    const keyText = keyQuestions.map((q) => q.prompt.toLowerCase()).join(' ');
    assert.ok(keyText.includes('key') || keyText.includes('keychain') || keyText.includes('ring'));
  });

  it('10. Image-Based Question Generation, Persistence, Refresh Preservation & Honest Failure Handling', async () => {
    // 1. Dog image generates dog-specific questions (even with generic item name/category)
    const dogResult = await suggestOwnerPrivateQuestions({
      itemName: 'Lost buddy',
      category: 'Other',
      description: 'Found missing near West Gate.',
      imageProvided: true,
      visionOutput: {
        detected_object: 'Golden Retriever dog wearing a blue collar',
        predicted_category: 'Other',
        primary_colors: ['golden', 'white'],
        identified_brand: null,
        brand_guesses: [],
        material_or_finish: ['fur'],
        distinctive_visible_features: ['blue collar', 'white fur blaze on face', 'floppy ears'],
        other_visual_features: ['bushy tail'],
        condition_notes: 'Healthy medium dog clearly visible.',
        visual_tags: ['dog', 'golden retriever', 'blue collar'],
        confidence_note: 'Clear photo of a dog.',
        used_fallback: false,
      },
    });
    assert.equal(dogResult.source, 'image_vision');
    assert.equal(dogResult.imageAnalyzed, true);
    const dogJoined = dogResult.questions.map((q) => q.prompt.toLowerCase()).join(' ');
    assert.ok(dogJoined.includes('collar') || dogJoined.includes('markings') || dogJoined.includes('ears') || dogJoined.includes('dog'));
    assert.ok(!dogJoined.includes('rust'));

    // 2. Backpack image generates backpack-specific questions
    const backpackResult = await suggestOwnerPrivateQuestions({
      itemName: 'Missing item',
      category: 'Other',
      description: 'Left outside student hall.',
      imageProvided: true,
      visionOutput: {
        detected_object: 'Black nylon commuter backpack',
        predicted_category: 'Bags',
        primary_colors: ['black'],
        identified_brand: 'Bellroy',
        brand_guesses: ['Bellroy'],
        material_or_finish: ['matte nylon'],
        distinctive_visible_features: ['padded shoulder straps', 'front zippered compartment', 'small mountain logo patch'],
        other_visual_features: ['two side pockets'],
        condition_notes: 'Backpack clearly visible.',
        visual_tags: ['backpack', 'bag', 'straps'],
        confidence_note: 'Clear backpack photo.',
        used_fallback: false,
      },
    });
    assert.equal(backpackResult.source, 'image_vision');
    assert.equal(backpackResult.imageAnalyzed, true);
    const backpackJoined = backpackResult.questions.map((q) => q.prompt.toLowerCase()).join(' ');
    assert.ok(
      backpackJoined.includes('strap') ||
        backpackJoined.includes('compartment') ||
        backpackJoined.includes('logo') ||
        backpackJoined.includes('pocket') ||
        backpackJoined.includes('patch')
    );
    assert.ok(!backpackJoined.includes('collar'));

    // 3. Key image generates key-specific questions
    const keyResult = await suggestOwnerPrivateQuestions({
      itemName: 'Found metal object',
      category: 'Other',
      description: 'Dropped near bike rack.',
      imageProvided: true,
      visionOutput: {
        detected_object: 'Set of three brass and silver keys on a red carabiner keychain',
        predicted_category: 'Keys',
        primary_colors: ['silver', 'brass', 'red'],
        identified_brand: null,
        brand_guesses: [],
        material_or_finish: ['metal'],
        distinctive_visible_features: ['three keys', 'red aluminum carabiner keychain', 'notched mailbox key'],
        other_visual_features: ['split steel ring'],
        condition_notes: 'Keys clearly visible.',
        visual_tags: ['keys', 'keychain', 'ring'],
        confidence_note: 'Clear keys photo.',
        used_fallback: false,
      },
    });
    assert.equal(keyResult.source, 'image_vision');
    assert.equal(keyResult.imageAnalyzed, true);
    const keyJoined = keyResult.questions.map((q) => q.prompt.toLowerCase()).join(' ');
    assert.ok(keyJoined.includes('key') || keyJoined.includes('keychain') || keyJoined.includes('ring'));

    // 4. Generic defaults and stale async results MUST NOT overwrite successful AI-generated questions
    const currentDogQs = dogResult.questions.slice(0, 2).map((q) => ({
      id: q.id,
      prompt: q.prompt,
      answer: 'Blue nylon collar with bone tag',
    }));
    const genericBlocked = applySuggestedQuestionsSafely({
      currentQuestions: currentDogQs,
      currentSource: 'image_vision',
      nextPrompts: [{ id: 'pq1', prompt: 'What distinctive features help identify this item?' }],
      nextSource: 'item_details',
      explicitRefresh: false,
      requestSeq: 2,
      latestSeq: 2,
    });
    assert.equal(genericBlocked.updated, false);
    assert.equal(genericBlocked.source, 'image_vision');
    assert.equal(genericBlocked.questions[0].prompt, currentDogQs[0].prompt);

    const staleBlocked = applySuggestedQuestionsSafely({
      currentQuestions: currentDogQs,
      currentSource: 'image_vision',
      nextPrompts: backpackResult.questions,
      nextSource: 'image_vision',
      explicitRefresh: true,
      requestSeq: 1,
      latestSeq: 2,
    });
    assert.equal(staleBlocked.updated, false);
    assert.equal(staleBlocked.questions[0].prompt, currentDogQs[0].prompt);

    // 5. Explicit refresh preserves user answers
    const refreshed = applySuggestedQuestionsSafely({
      currentQuestions: currentDogQs,
      currentSource: 'image_vision',
      nextPrompts: [
        { id: currentDogQs[0].id, prompt: 'Updated: What colour or tag is on the collar?' },
        { id: currentDogQs[1].id, prompt: 'Updated: Describe facial markings.' },
      ],
      nextSource: 'image_vision',
      explicitRefresh: true,
      requestSeq: 3,
      latestSeq: 3,
    });
    assert.equal(refreshed.updated, true);
    assert.equal(refreshed.questions[0].answer, 'Blue nylon collar with bone tag');

    // 6. Reopening Step 4 with same image keeps existing questions; replacing image triggers re-analysis
    const dogImgSig = getImagesSignature([{ name: 'dog.png', size: 12000, lastModified: 1000 }]);
    const newBagImgSig = getImagesSignature([{ name: 'bag.png', size: 25000, lastModified: 2000 }]);
    assert.equal(
      shouldAutoTailorOnStep4({
        isLost: true,
        hasGeneratedQuestions: true,
        currentImageSignature: dogImgSig,
        analyzedImageSignature: dogImgSig,
        userEditedPrompts: false,
      }),
      false
    );
    assert.equal(
      shouldAutoTailorOnStep4({
        isLost: true,
        hasGeneratedQuestions: true,
        currentImageSignature: newBagImgSig,
        analyzedImageSignature: dogImgSig,
        userEditedPrompts: false,
      }),
      true
    );

    // 7. Failed image analysis does NOT pretend to generate image-based questions
    const failedVisionSuggest = await suggestOwnerPrivateQuestions({
      itemName: 'Mystery pouch',
      category: 'Other',
      description: 'Dark pouch left at library.',
      imageProvided: true,
      visionOutput: {
        detected_object: 'Mystery pouch',
        predicted_category: 'Other',
        primary_colors: [],
        identified_brand: null,
        brand_guesses: [],
        material_or_finish: [],
        distinctive_visible_features: [],
        other_visual_features: [],
        condition_notes: 'Fallback metadata extraction (no live AI vision analysis).',
        visual_tags: [],
        confidence_note: 'Gemini Vision API error',
        used_fallback: true,
      },
    });
    assert.equal(failedVisionSuggest.imageAnalyzed, false);
    assert.equal(failedVisionSuggest.source, 'item_details');
    assert.equal(failedVisionSuggest.usedFallback, true);
  });
});
