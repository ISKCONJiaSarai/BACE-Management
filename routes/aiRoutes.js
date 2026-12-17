const express = require('express');
const { requireApproved } = require('../middleware/preachingAccess');

const router = express.Router();
router.use(...requireApproved);

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

function scrubPii(text) {
  if (!text) return '';
  return String(text)
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
    .replace(/(?:\+?\d[\d\s-]{7,}\d)/g, '[redacted-phone]');
}

async function callGemini({ systemInstruction, contents, responseMimeType }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error('GEMINI_API_KEY is not configured on the server.');
    err.status = 503;
    throw err;
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const body = {
    system_instruction: { parts: [{ text: systemInstruction }] },
    contents,
    generationConfig: {
      temperature: 0.35,
      maxOutputTokens: 1200,
      ...(responseMimeType ? { responseMimeType } : {})
    }
  };
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(25000)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || `Gemini API error (${res.status})`;
    const err = new Error(msg);
    err.status = res.status === 429 ? 429 : 502;
    throw err;
  }
  return data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
}

const WEBSITE_GUIDE = `ISKCON BACE Jia Sarai Website Map (Read-Only Assistant):
- Home: Daily overview, today's updates, announcements, nectar quote, quick actions.
- Dept. Hub: Department rosters & schedules (Deity Dressing & Morning Program, Kitchen, Cleaning, Maintenance, etc.) + PNG photo exports.
- Preaching: Batch cards (Level 1–4+), Contacts & Outreach Pipeline, Combined Reports.
  - Inside a Batch -> Overview: Date-range filter, Classes, Attendance %, Students attended, Attendance Trend, Breakdown, Sessions Held, Batch PDF.
  - Inside a Batch -> Class & Care: Top "Student PDF" button + 3 sub-tabs:
    1) Attendance: Mark Present/Late/Absent/Excused per class, log calling responses, export Calling Report Photo (PNG).
    2) Student Progress: Stacked Students & Avg Attendance cards, interactive Japa pie chart (16+, 8-15, 0-7, Unrecorded), individual student sadhana cards.
    3) Followup (Facilitators/Coordinators+ only; Facilitators see only their assigned students): Pending/Overdue/Completed follow-ups, Schedule/Log, Mark Done, +3 Days, Followup Report PDF.
- Calendar: Monthly preaching classes, events, and schedules.
- Devotees Directory: Read-only in UI; personal contact details (phone, email, address, DOB) are strictly off-limits to AI.`;

router.get('/status', (req, res) => {
  res.json({
    success: true,
    configured: !!process.env.GEMINI_API_KEY,
    model: GEMINI_MODEL
  });
});

router.post('/chat', async (req, res) => {
  try {
    const message = scrubPii(String(req.body?.message || '').trim()).slice(0, 1500);
    const history = Array.isArray(req.body?.history) ? req.body.history.slice(-8) : [];
    const safeContext = scrubPii(JSON.stringify(req.body?.context || {})).slice(0, 6000);
    if (!message) return res.status(400).json({ success: false, message: 'Message is required.' });

    const systemInstruction = [
      'You are the helpful, read-only BACE Assistant for ISKCON BACE, Jia Sarai.',
      'STRICT RULES:',
      '1. You have ZERO edit, create, update, or delete access. Never claim you modified data; instead guide the user to the exact tab/button.',
      '2. You have ZERO access to the Admin Console, user credentials, or system configuration. Refuse politely if asked.',
      '3. You have ZERO access to personal details of the Devotee Directory (phone numbers, emails, addresses, DOBs, emergency contacts). Refuse politely if asked.',
      '4. Answer concisely, warmly, and accurately using the Website Map and Safe Context below.',
      '',
      WEBSITE_GUIDE,
      '',
      `User Role: ${String(req.user?.role || 'devotee')}`,
      `Safe Live Page Context (PII-free): ${safeContext}`
    ].join('\n');

    const contents = [
      ...history
        .filter(h => h && (h.role === 'user' || h.role === 'model') && typeof h.text === 'string')
        .map(h => ({ role: h.role, parts: [{ text: scrubPii(h.text).slice(0, 1200) }] })),
      { role: 'user', parts: [{ text: message }] }
    ];

    const reply = await callGemini({ systemInstruction, contents });
    res.json({ success: true, reply: reply.trim() || 'No response generated.' });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, message: err.message || 'AI chat failed.' });
  }
});

router.post('/summarize', async (req, res) => {
  try {
    const batchName = scrubPii(String(req.body?.batchName || 'Batch')).slice(0, 100);
    const students = Array.isArray(req.body?.students) ? req.body.students.slice(0, 60) : [];
    const withComments = students.filter(s => s && s.id && Array.isArray(s.comments) && s.comments.length > 0);
    if (!withComments.length) return res.json({ success: true, summaries: {} });

    const payload = withComments.map(s => ({
      id: String(s.id),
      name: scrubPii(String(s.name || '')).slice(0, 80),
      comments: s.comments.slice(0, 12).map(c => scrubPii(String(c)).slice(0, 250))
    }));

    const systemInstruction = [
      'You summarize facilitator calling & follow-up remarks for ISKCON BACE student progress reports.',
      'For each student, write a natural, concise 1-2 sentence summary (max ~35 words) capturing attendance attitude, spiritual progress, and care needs.',
      'Do not invent facts. Output strictly valid JSON: {"summaries": {"<id>": "<summary>"}}.'
    ].join(' ');

    const raw = await callGemini({
      systemInstruction,
      contents: [{ role: 'user', parts: [{ text: `Batch: ${batchName}\nStudents:\n${JSON.stringify(payload)}` }] }],
      responseMimeType: 'application/json'
    });

    let parsed = {};
    try { parsed = JSON.parse(raw); } catch { parsed = {}; }
    res.json({ success: true, summaries: parsed?.summaries && typeof parsed.summaries === 'object' ? parsed.summaries : {} });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, message: err.message || 'AI summarize failed.' });
  }
});

module.exports = router;
