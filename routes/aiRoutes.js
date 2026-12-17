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

const WEBSITE_GUIDE = "BACE is a signed-in community portal. This guide is static and contains no live records. Do not infer user rights; never provide Admin Console instructions or offer to edit, call, message, post, or share.\nHome: Today's Updates shows current or upcoming items when available. Main navigation: Home, Dept. Hub, Preaching, Devotees, Calendar. Phone layout may differ from desktop.\nDept. Hub: open an active department. Morning Program has attendance and progress reports. Deity/DT and Cleaning have rosters and chart exports. Visibility depends on the user's permissions.\nPreaching: open the correct level and an authorized batch. Schedule opens monthly planning. The nearby share icon previews the selected month and offers WhatsApp or Download. The assistant cannot share anything. Combined reports support selected batches and periods when authorized.\nBatch Overview: select a date range. See classes held, attendance trend, breakdown and sessions. Unrecorded attendance is not zero. Batch PDF sits to the right of the batch name on Overview and uses that range.\nClass & Care: Attendance uses the selected session, member search and a status filter. Calling responses and actual attendance are separate. Calling Report is for the selected session. Student Progress shows attendance and sadhana. Follow-up sits beside Student Progress and shows outstanding and completed care work. Facilitators are limited to assigned students; coordinators depend on batch assignment.\nStudent PDF sits in the same header position on Class & Care and includes a local summary of recent calling and follow-up notes. There is no separate Follow-up PDF. Authorized users choose Print or Download in the preview; nothing is automatically published or sent.\nCalendar: use month and date controls to browse events. The assistant does not open Devotees Directory profiles or Admin Console, contact anyone, or make changes. In the panel, users can ask what is on their calendar today or tomorrow and request a calling-note summary by batch and session. BACE processes these records itself without sending them to Gemini.\nAssistant: Website help uses Gemini on the static guide. Batch summary and PDF commands use existing access checks and stay inside BACE. Voice input uses an opt-in online Google Chrome microphone. After opting in, tapping the mic or holding the AI button starts online voice. BACE does not send the transcript to Gemini; it sends only matching help categories and question intent.";

router.get('/status', (req, res) => {
  res.json({
    success: true,
    configured: !!process.env.GEMINI_API_KEY,
    model: GEMINI_MODEL
  });
});

const HELP_TOPICS = new Map(Object.entries({
  navigation: 'finding your way around BACE',
  attendance: 'finding a class and marking attendance',
  exports: 'finding the appropriate report and exporting it',
  'calling-report': 'finding the session-specific Calling Report and distinguishing calling responses from saved attendance',
  'student-pdf': 'the Student PDF on Class & Care, covering individual student progress',
  'batch-pdf': 'the Batch PDF on Overview, covering batch totals, trends, sessions and the selected period',
  'schedule-share': 'previewing the selected month and using WhatsApp or Download for the schedule image',
  'attendance-marks': 'Present, Absent, Excused, and untouched rows; attendance swipes and saving',
  'attendance-rate': 'attendance percentage and trends based on saved eligible marks; Excused is excluded and missing records are not zero',
  'student-progress': 'Student Progress within Class & Care, including attendance and sadhana such as Japa',
  'follow-up': 'Follow-up beside Student Progress in Class & Care; no separate Follow-up PDF',
  'morning-program': 'attendance and progress reports for Morning Program in Department Hub',
  'duty-charts': 'Deity/DT and Cleaning roster charts and image exports in Department Hub',
  schedule: 'monthly Preaching Schedule versus the website Calendar for browsing events',
  directory: 'finding the Devotees section, and understanding that directory visibility depends on access',
  updates: 'finding Today\'s Updates on Home and understanding that it only shows available items'
}));
const INTENTS = new Map(Object.entries({
  find: 'Say where to go. Give the shortest useful path, with the exact button or tab when known.',
  explain: 'Explain what it means and what is included. Avoid giving unrelated navigation.',
  compare: 'Explain the practical difference and when to use each. If only one is named, compare it with the closest relevant BACE option.',
  troubleshoot: 'Give likely reasons and the first useful check without claiming to know which reason applies or what is on screen.',
  download: 'Explain how to preview and download or print. If it is a chart image rather than a PDF, say so.'
}));

router.post('/chat', async (req, res) => {
  // Only server-owned strings go to Gemini. Clients cannot forward free text, transcripts, or records.
  const { topic, related, intent = 'find', mobile } = req.body || {};
  const primary = HELP_TOPICS.get(topic);
  const second = HELP_TOPICS.get(related);
  const framing = INTENTS.get(intent);
  if (!primary || !framing || (related != null && !second)) {
    return res.status(400).json({ success: false, message: 'Choose a valid BACE question topic.' });
  }
  const question = 'The user asks about ' + primary + (second && related !== topic ? ', also mentioning ' + second : '') + '. ' + framing +
    (mobile === true ? ' Tailor the instructions to phone layout.' : '');
  try {
    const reply = await callGemini({
      systemInstruction: 'You provide general, read-only BACE website help. Never claim to access records, view the Admin Console, or make changes. Use plain text, no Markdown or emoji. Start with the specific answer, not a general overview. Write like a helpful BACE volunteer speaking to one person. One plain sentence is enough for a simple question. Use steps only if the person needs them. If two interpretations would lead to different instructions, ask one short clarifying question rather than listing generic possibilities. Avoid stock openings and robotic wording. Do not invent controls not in the guide. BACE itself can show authorized calendar events and summarize calling notes in the panel, independently of Gemini. Do not say BACE AI cannot do those things; offer the appropriate in-app route. If the guide cannot resolve the question, say what to check.\n' + WEBSITE_GUIDE,
      contents: [{ role: 'user', parts: [{ text: question }] }]
    });
    if (!reply.trim()) return res.status(502).json({ success: false, message: 'BACE AI returned no answer.' });
    res.json({ success: true, reply: reply.trim() });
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
