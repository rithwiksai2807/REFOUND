import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { runLocationAgent } from '../src/agents/locationAgent.js';
import { runMatchingAgent } from '../src/agents/matchingAgent.js';
import { runNotificationAgent } from '../src/agents/notificationAgent.js';
import { computePreFilterCandidateScore } from '../src/agents/orchestrator.js';
import { runTemporalAgent } from '../src/agents/temporalAgent.js';
import {
  evaluateVerificationResponses,
  generateVerificationQuestions,
} from '../src/agents/verificationAgent.js';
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

    // B. Finder submits Found Report (triggers autonomous match + notifications)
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
      orchestration: { matchesCreated: number };
    };
    assert.ok(foundData.orchestration.matchesCreated >= 1);

    // C. Confidentiality Check: Stranger inspecting Found Report cannot see private_details or storage_notes
    const strangerReportRes = await fetch(`${baseUrl}/reports/${foundData.report.id}`, {
      headers: { Authorization: 'Bearer token-stranger' },
    });
    assert.equal(strangerReportRes.status, 200);
    const strangerReportBody = (await strangerReportRes.json()) as { report: Record<string, unknown> };
    assert.equal(strangerReportBody.report.private_details, undefined);
    assert.equal(strangerReportBody.report.storage_notes, undefined);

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
});
