const express = require('express');
const { requireApproved } = require('../middleware/preachingAccess');

const router = express.Router();
router.use(...requireApproved);

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

async function callGemini({ systemInstruction, contents }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error('GEMINI_API_KEY is not configured on the server.');
    err.status = 503;
    throw err;
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent`;
  const body = {
    system_instruction: { parts: [{ text: systemInstruction }] },
    contents,
    generationConfig: {
      temperature: 0.35,
      maxOutputTokens: 700
    }
  };
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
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

const HELP_TOPICS = new Map([
  ['navigation', 'Give a short overview of how to navigate the BACE website.'],
  ['attendance', 'Explain how to find Attendance in Class & Care and mark attendance if authorized.'],
  ['exports', 'Explain where authorized users find the Calling Report, Student PDF, and Batch PDF.']
]);

router.post('/chat', async (req, res) => {
  // Only server-owned static content is sent to Gemini. Never forward user text,
  // page state, conversation history, roles, or any database records.
  const question = HELP_TOPICS.get(req.body?.topic);
  if (!question) return res.status(400).json({ success: false, message: 'Choose one of the website help topics.' });

  try {
    const reply = await callGemini({
      systemInstruction: 'You provide general, read-only BACE website navigation help. Never claim to access records, read notes, view the Admin Console, or make changes. Use the map below and mention that actions depend on the user’s permissions.\n' + WEBSITE_GUIDE,
      contents: [{ role: 'user', parts: [{ text: question }] }]
    });
    res.json({ success: true, reply: reply.trim() || 'No response generated.' });
  } catch (err) {
    const status = [429, 503].includes(err.status) ? err.status : 502;
    const message = status === 503 ? 'Live AI is not configured.'
      : status === 429 ? 'AI usage limit reached. Try again later.'
      : 'Could not reach BACE AI. Try again later.';
    res.status(status).json({ success: false, message });
  }
});

// Older cached clients must not forward Student PDF notes to Gemini.
router.post('/summarize', (_req, res) => {
  res.json({ success: true, summaries: {} });
});

module.exports = router;
