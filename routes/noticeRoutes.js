const express = require('express');
const router = express.Router();
const { Notice } = require('../models');
const { protect, requireAdminOrAreaLeader } = require('../middleware/auth');

function formatNotice(n) {
  return {
    id: n.customId || n._id.toString(),
    _id: n._id,
    title: n.title || '',
    summary: n.summary || '',
    badge: n.badge || '',
    buttonText: n.buttonText || '',
    link: n.link || '',
    imageUrl: n.imageUrl || '',
    active: n.active !== false,
    showFrom: n.showFrom || '',
    showUntil: n.showUntil || '',
    createdBy: n.createdBy || '',
    createdAt: n.createdAt
  };
}

// @route   GET /api/notices
// @desc    Get all notices from MongoDB
router.get('/', async (req, res) => {
  try {
    const notices = await Notice.find().sort({ createdAt: -1 }).lean();
    res.json({
      success: true,
      count: notices.length,
      notices: notices.map(formatNotice)
    });
  } catch (err) {
    console.error('Error fetching notices:', err.message);
    res.status(500).json({ success: false, message: 'Server error fetching notices' });
  }
});

// @route   POST /api/notices
// @desc    Create a noticeboard card (Admin/Area Leader/Counsellor only)
router.post('/', protect, requireAdminOrAreaLeader, async (req, res) => {
  try {
    const { id, customId, title, summary, badge, buttonText, link, imageUrl, active, showFrom, showUntil } = req.body;
    if (!title || !String(title).trim()) {
      return res.status(400).json({ success: false, message: 'Title is required' });
    }
    const notice = await Notice.create({
      customId: customId || id || ('nb_' + Date.now().toString(36)),
      title: String(title).trim(),
      summary: String(summary || '').trim(),
      badge: String(badge || '').trim(),
      buttonText: String(buttonText || '').trim(),
      link: String(link || '').trim(),
      imageUrl: String(imageUrl || ''),
      active: active !== false,
      showFrom: String(showFrom || ''),
      showUntil: String(showUntil || ''),
      createdBy: req.user?.email || ''
    });
    res.status(201).json({ success: true, notice: formatNotice(notice) });
  } catch (err) {
    console.error('Error creating notice:', err.message);
    res.status(500).json({ success: false, message: 'Server error creating notice' });
  }
});

// @route   PATCH /api/notices/:id/toggle
// @desc    Toggle notice visibility on Home
router.patch('/:id/toggle', protect, requireAdminOrAreaLeader, async (req, res) => {
  try {
    const rawId = req.params.id;
    const notice = await Notice.findOne({ $or: [{ customId: rawId }, ...(rawId.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: rawId }] : [])] });
    if (!notice) {
      return res.status(404).json({ success: false, message: 'Notice not found' });
    }
    notice.active = !notice.active;
    await notice.save();
    res.json({ success: true, notice: formatNotice(notice) });
  } catch (err) {
    console.error('Error toggling notice:', err.message);
    res.status(500).json({ success: false, message: 'Server error toggling notice' });
  }
});

// @route   DELETE /api/notices/:id
// @desc    Delete a noticeboard card
router.delete('/:id', protect, requireAdminOrAreaLeader, async (req, res) => {
  try {
    const rawId = req.params.id;
    const deleted = await Notice.findOneAndDelete({ $or: [{ customId: rawId }, ...(rawId.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: rawId }] : [])] });
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Notice not found' });
    }
    res.json({ success: true, message: 'Notice deleted' });
  } catch (err) {
    console.error('Error deleting notice:', err.message);
    res.status(500).json({ success: false, message: 'Server error deleting notice' });
  }
});

module.exports = router;
