const express = require('express');
const User = require('../models/User');
const FamilyMember = require('../models/FamilyMember');
const SosAlert = require('../models/SosAlert');
const RequestModel = require('../models/Request');
const encryption = require('../utils/encryption');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

router.get('/users', requireAuth, requireRole('admin'), async (req, res) => {
  const users = await User.find().sort({ createdAt: -1 });
  res.json({ users: users.map((u) => u.toSafeJSON()) });
});

router.patch('/users/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
  if (user.role === 'admin') return res.status(400).json({ error: 'Không thể chỉnh sửa tài khoản quản trị viên khác qua đây.' });

  const { role, status } = req.body || {};
  if (role !== undefined) {
    if (!['citizen', 'medical', 'director', 'leader', 'admin'].includes(role)) {
      return res.status(400).json({ error: 'Vai trò không hợp lệ.' });
    }
    user.role = role;
  }
  if (status !== undefined) {
    if (!['active', 'pending', 'blocked'].includes(status)) {
      return res.status(400).json({ error: 'Trạng thái không hợp lệ.' });
    }
    user.status = status;
  }
  await user.save();
  res.json({ user: user.toSafeJSON() });
});

// Trạng thái mã hóa và số bản ghi còn lưu dạng chữ thường (chưa mã hóa).
async function countPlain() {
  const isPlain = (v) => typeof v === 'string' && v !== '' && !encryption.isEncrypted(v);
  const tally = { users: 0, familyMembers: 0, sosAlerts: 0, requests: 0 };
  (await User.find({}, { name: 1 }).lean()).forEach((u) => { if (isPlain(u.name)) tally.users++; });
  (await FamilyMember.find({}, { name: 1, history: 1, dob: 1, relationship: 1, exams: 1, meds: 1, vitals: 1 }).lean()).forEach((m) => {
    const vals = [m.name, m.history, m.dob, m.relationship]
      .concat((m.exams || []).flatMap((e) => [e.note, e.place]))
      .concat((m.meds || []).flatMap((x) => [x.name, x.schedule]))
      .concat((m.vitals || []).flatMap((v) => [v.bp, v.hr, v.sugar]));
    if (vals.some(isPlain)) tally.familyMembers++;
  });
  (await SosAlert.find({}, { name: 1, phone: 1, relativePhone: 1, note: 1 }).lean()).forEach((a) => {
    if ([a.name, a.phone, a.relativePhone, a.note].some(isPlain)) tally.sosAlerts++;
  });
  (await RequestModel.find({}, { citizenName: 1, note: 1, response: 1 }).lean()).forEach((r) => {
    if ([r.citizenName, r.note, r.response].some(isPlain)) tally.requests++;
  });
  return tally;
}

router.get('/security', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    res.json({ encryptionEnabled: encryption.enabled, plainRecords: await countPlain() });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Chưa kiểm tra được trạng thái mã hóa.' });
  }
});

// Mã hóa lại toàn bộ dữ liệu cũ đang lưu dạng chữ thường: đọc (getter giải mã) rồi gán lại (setter mã hóa) và lưu.
router.post('/encrypt-existing', requireAuth, requireRole('admin'), async (req, res) => {
  if (!encryption.enabled) {
    return res.status(400).json({ error: 'Máy chủ chưa có khóa DATA_ENCRYPTION_KEY nên chưa mã hóa được. Hãy thêm khóa trên Render trước.' });
  }
  try {
    const done = { users: 0, familyMembers: 0, sosAlerts: 0, requests: 0 };
    // Chỉ mã hóa giá trị còn ở dạng chữ thường (đọc giá trị thô, bỏ qua getter); giá trị đã mã hóa giữ nguyên.
    const isPlain = (v) => typeof v === 'string' && v !== '' && !encryption.isEncrypted(v);
    const fix = (doc, fields) => {
      let changed = false;
      fields.forEach((f) => {
        const raw = doc.get(f, null, { getters: false });
        if (isPlain(raw)) { doc.set(f, raw); changed = true; }
      });
      return changed;
    };
    for (const u of await User.find()) if (fix(u, ['name'])) { await u.save(); done.users++; }
    for (const m of await FamilyMember.find()) {
      let changed = fix(m, ['name', 'relationship', 'dob', 'history']);
      [['exams', ['note', 'place']], ['meds', ['name', 'schedule']], ['vitals', ['bp', 'hr', 'sugar']]].forEach(([k, fields]) => {
        (m[k] || []).forEach((sub) => { if (fix(sub, fields)) { changed = true; m.markModified(k); } });
      });
      if (changed) { await m.save(); done.familyMembers++; }
    }
    for (const a of await SosAlert.find()) if (fix(a, ['name', 'phone', 'relativePhone', 'note'])) { await a.save(); done.sosAlerts++; }
    for (const r of await RequestModel.find()) if (fix(r, ['citizenName', 'note', 'response'])) { await r.save(); done.requests++; }
    res.json({ done, plainRecords: await countPlain() });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Mã hóa dữ liệu cũ bị lỗi giữa chừng, vui lòng thử lại.' });
  }
});

module.exports = router;
