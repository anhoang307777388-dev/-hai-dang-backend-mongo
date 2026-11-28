const express = require('express');
const DiseaseAlert = require('../models/DiseaseAlert');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

const LEVELS = ['theo_doi', 'canh_bao', 'khan_cap'];
const MANAGERS = ['director', 'leader', 'admin'];

function pickFields(body) {
  const out = {};
  ['title', 'disease', 'area', 'content', 'prevention', 'sourceName', 'sourceUrl'].forEach((k) => {
    if (body[k] !== undefined) out[k] = String(body[k]).slice(0, 4000);
  });
  if (out.sourceUrl && !/^https?:\/\//i.test(out.sourceUrl)) out.sourceUrl = '';
  if (body.level !== undefined) {
    if (!LEVELS.includes(body.level)) throw new Error('Mức cảnh báo không hợp lệ.');
    out.level = body.level;
  }
  if (body.active !== undefined) out.active = !!body.active;
  if (body.expiresAt !== undefined) {
    const d = body.expiresAt ? new Date(body.expiresAt) : null;
    out.expiresAt = d && !Number.isNaN(d.getTime()) ? d : null;
  }
  return out;
}

// Công khai: cảnh báo đang hiệu lực, hiển thị cho mọi người trên trang chủ (không cần đăng nhập).
router.get('/', async (req, res) => {
  try {
    const now = new Date();
    const list = await DiseaseAlert.find({ active: true, $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] })
      .sort({ createdAt: -1 })
      .limit(20);
    const order = { khan_cap: 0, canh_bao: 1, theo_doi: 2 };
    list.sort((a, b) => order[a.level] - order[b.level]);
    res.json({ alerts: list.map((a) => a.toClientJSON()) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Chưa tải được cảnh báo dịch bệnh.' });
  }
});

// Lãnh đạo và nhân viên y tế xem toàn bộ (kể cả đã gỡ) để quản lý.
router.get('/all', requireAuth, requireRole(...MANAGERS, 'medical'), async (req, res) => {
  try {
    const list = await DiseaseAlert.find().sort({ createdAt: -1 }).limit(100);
    res.json({ alerts: list.map((a) => a.toClientJSON()) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Chưa tải được danh sách cảnh báo.' });
  }
});

router.post('/', requireAuth, requireRole(...MANAGERS), async (req, res) => {
  try {
    const fields = pickFields(req.body || {});
    if (!fields.title) return res.status(400).json({ error: 'Vui lòng nhập tiêu đề cảnh báo.' });
    const alert = await DiseaseAlert.create({
      ...fields,
      createdById: req.user._id,
      createdByName: req.user.name,
      createdByRole: req.user.role,
    });
    res.json({ alert: alert.toClientJSON() });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Không lưu được cảnh báo.' });
  }
});

router.patch('/:id', requireAuth, requireRole(...MANAGERS), async (req, res) => {
  try {
    const alert = await DiseaseAlert.findById(req.params.id);
    if (!alert) return res.status(404).json({ error: 'Không tìm thấy cảnh báo.' });
    Object.assign(alert, pickFields(req.body || {}));
    await alert.save();
    res.json({ alert: alert.toClientJSON() });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Không cập nhật được cảnh báo.' });
  }
});

module.exports = router;
