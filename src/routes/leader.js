const express = require('express');
const FamilyMember = require('../models/FamilyMember');
const SosAlert = require('../models/SosAlert');
const RequestModel = require('../models/Request');
const { requireAuth, requireRole } = require('../middleware/auth');
const { computeOverview } = require('../utils/healthStats');
const { fetchDiseaseNews } = require('../utils/newsFeed');
const { decryptFields } = require('../utils/encryption');

const router = express.Router();
const LEADERS = ['director', 'leader', 'admin'];

// Tổng hợp tình hình sức khỏe toàn đảo (chỉ số đếm, không lộ thông tin cá nhân).
router.get('/overview', requireAuth, requireRole(...LEADERS), async (req, res) => {
  try {
    const [members, sosAlerts, requests] = await Promise.all([
      FamilyMember.find({}, { history: 1, dob: 1, exams: 1, vitals: 1, behaviorAssessments: 1 }).lean(),
      SosAlert.find({}, { status: 1, createdAt: 1 }).lean(),
      RequestModel.find({}, { type: 1, note: 1, createdAt: 1 }).lean(),
    ]);
    // .lean() trả dữ liệu thô (đã mã hóa) nên giải mã các trường cần cho thống kê.
    members.forEach((m) => {
      decryptFields(m, ['history', 'dob']);
      (m.exams || []).forEach((e) => decryptFields(e, ['note']));
      (m.vitals || []).forEach((v) => decryptFields(v, ['bp', 'hr', 'sugar']));
    });
    requests.forEach((r) => decryptFields(r, ['note']));
    res.json(computeOverview({ members, sosAlerts, requests, now: new Date() }));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Chưa tổng hợp được số liệu, vui lòng thử lại.' });
  }
});

// Tin dịch bệnh mới nhất từ báo chính thống (lưu tạm 30 phút).
router.get('/news', requireAuth, requireRole(...LEADERS, 'medical'), async (req, res) => {
  try {
    res.json(await fetchDiseaseNews());
  } catch (err) {
    console.error(err);
    res.status(502).json({ error: 'Chưa lấy được tin từ các báo, vui lòng thử lại sau.' });
  }
});

module.exports = router;
