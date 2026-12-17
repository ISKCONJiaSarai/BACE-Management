const express = require('express');
const { requireApproved } = require('../middleware/preachingAccess');

const router = express.Router();
router.use(...requireApproved);

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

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
    console.warn('BACE Gemini request failed', { status: res.status, model: GEMINI_MODEL });
    const msg = 'Gemini request failed.';
    const err = new Error(msg);
    err.status = res.status === 429 ? 429 : 502;
    throw err;
  }
  return data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
}

const WEBSITE_GUIDE = "BACE is a signed-in community portal. This guide is static and contains no live records. Do not infer user rights; never provide Admin Console instructions or offer to edit, call, message, post, or share.\nHome: Today's Updates shows current or upcoming items when available. Main navigation: Home, Dept. Hub, Preaching, Devotees, Calendar. Phone layout may differ from desktop.\nDept. Hub: open an active department. Morning Program has attendance and progress reports. Deity/DT and Cleaning have rosters and chart exports. Visibility depends on the user's permissions.\nPreaching: open the correct level and an authorized batch. Schedule opens monthly planning. The nearby share icon previews the selected month and offers WhatsApp or Download. The assistant cannot share anything. Combined reports support selected batches and periods when authorized.\nBatch Overview: select a date range. See classes held, attendance trend, breakdown and sessions. Unrecorded attendance is not zero. Batch PDF uses that range.\nClass & Care: Attendance uses the selected session, member search and a status filter. Calling responses and actual attendance are separate. Calling Report is for the selected session. Student Progress shows attendance and sadhana. Follow-up sits beside Student Progress and shows outstanding and completed care work. Facilitators are limited to assigned students; coordinators depend on batch assignment.\nStudent PDF includes a local summary of recent calling and follow-up notes. There is no separate Follow-up PDF. Authorized users choose Print or Download in the preview; nothing is automatically published or sent.\nCalendar: use month and date controls to browse events. The assistant cannot access Devotees Directory profiles or Admin Console, contact anyone, or make changes.\nAssistant: Website help uses Gemini on the static guide. Batch summary and PDF commands use existing access checks and stay inside BACE. Voice input uses an opt-in online Google Chrome microphone. After opting in, tapping the mic or holding the AI button starts online voice. BACE does not send the transcript to Gemini; it sends only the matching help topic.";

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
      systemInstruction: 'You provide general, read-only BACE website navigation help. Never claim to access records, read notes, view the Admin Console, or make changes. Use plain text with no Markdown, asterisks, headers, tables, or emoji. Reply warmly and naturally. A short conversational answer is usually best. Use steps only when they make a task clearer. Use the map below and mention that actions depend on the user’s permissions.\n' + WEBSITE_GUIDE,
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
