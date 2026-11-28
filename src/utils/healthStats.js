// Tổng hợp tình hình sức khỏe toàn đảo cho lãnh đạo (giám đốc CSYT, lãnh đạo địa phương).
// Chỉ trả về số đếm và tỉ lệ, không trả về tên hay thông tin nhận dạng từng người.
// Các hàm ở đây là hàm thuần (không đụng cơ sở dữ liệu) để dễ kiểm thử.

const { computeVitalAlerts } = require('./vitals');

// Nhóm bệnh nhận diện từ tiền sử, ghi chú khám và yêu cầu của người dân (so khớp không dấu).
const CONDITION_GROUPS = [
  { key: 'tang_huyet_ap', label: 'Tăng huyết áp', words: ['tang huyet ap', 'cao huyet ap', 'huyet ap cao'] },
  { key: 'dai_thao_duong', label: 'Đái tháo đường', words: ['dai thao duong', 'tieu duong', 'duong huyet cao'] },
  { key: 'tim_mach', label: 'Bệnh tim mạch', words: ['tim mach', 'suy tim', 'mach vanh', 'nhoi mau', 'dot quy', 'roi loan nhip'] },
  { key: 'ho_hap', label: 'Bệnh hô hấp', words: ['hen suyen', 'hen phe quan', 'copd', 'phoi tac nghen', 'viem phoi', 'viem phe quan', 'lao phoi', 'ho keo dai'] },
  { key: 'sot_xuat_huyet', label: 'Sốt xuất huyết', words: ['sot xuat huyet', 'dengue'] },
  { key: 'tieu_hoa', label: 'Tiêu chảy / tiêu hóa', words: ['tieu chay', 'ngo doc thuc pham', 'roi loan tieu hoa', 'da day', 'viem ruot'] },
  { key: 'cum_sot', label: 'Cúm / sốt', words: ['bi cum', 'nhiem cum', 'cum a', 'cum b', 'cum mua', 'sot', 'covid', 'cam lanh'] },
  { key: 'xuong_khop', label: 'Xương khớp', words: ['xuong khop', 'thoai hoa', 'gout', 'gut', 'dau lung', 'viem khop'] },
  { key: 'tay_chan_mieng', label: 'Tay chân miệng', words: ['tay chan mieng'] },
];

function stripVi(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd');
}

// Trả về danh sách key nhóm bệnh xuất hiện trong đoạn văn bản (so khớp theo từ nguyên vẹn).
function detectConditions(text) {
  let t = ' ' + stripVi(text).replace(/[^a-z0-9]+/g, ' ') + ' ';
  const found = [];
  // Nhận sốt xuất huyết trước rồi xóa cụm từ đó, để chữ "sốt" bên trong không bị đếm thêm vào nhóm cúm/sốt.
  const sxh = CONDITION_GROUPS.find((g) => g.key === 'sot_xuat_huyet');
  if (sxh.words.some((w) => t.includes(' ' + w + ' '))) {
    found.push(sxh.key);
    sxh.words.forEach((w) => { t = t.split(' ' + w + ' ').join(' '); });
  }
  CONDITION_GROUPS.forEach((g) => {
    if (g !== sxh && g.words.some((w) => t.includes(' ' + w + ' '))) found.push(g.key);
  });
  return found;
}

function ageFromDob(dob, now) {
  if (!dob) return null;
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return null;
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--;
  return age >= 0 && age < 130 ? age : null;
}

const AGE_GROUPS = [
  { key: 'tre_em', label: 'Dưới 16 tuổi', min: 0, max: 15 },
  { key: 'tuoi_lao_dong', label: '16–59 tuổi', min: 16, max: 59 },
  { key: 'nguoi_cao_tuoi', label: 'Từ 60 tuổi', min: 60, max: 200 },
];

const DAY = 24 * 60 * 60 * 1000;

// members: hồ sơ sức khỏe (lean); sosAlerts, requests: bản ghi có createdAt; now: Date
function computeOverview({ members = [], sosAlerts = [], requests = [], now = new Date() }) {
  const since30 = new Date(now.getTime() - 30 * DAY);
  const conditionCounts = Object.fromEntries(CONDITION_GROUPS.map((g) => [g.key, 0]));
  const recentConditionCounts = Object.fromEntries(CONDITION_GROUPS.map((g) => [g.key, 0]));
  const ageCounts = Object.fromEntries(AGE_GROUPS.map((g) => [g.key, 0]));
  let ageUnknown = 0;
  let elderlyWithChronic = 0;
  let membersWithVitals = 0;
  const abnormal = { huyet_ap_cao: 0, duong_huyet_bat_thuong: 0, nhip_tim_bat_thuong: 0 };
  let membersAbnormal = 0;
  const behaviorLevels = { 'Thấp': 0, 'Trung bình thấp': 0, 'Trung bình cao': 0, 'Cao': 0 };
  let behaviorAssessed = 0;

  // 8 tuần gần nhất: số lần đo có chỉ số bất thường và số ca bệnh mới ghi nhận khi khám
  const weeks = Array.from({ length: 8 }, (_, i) => {
    const end = new Date(now.getTime() - i * 7 * DAY);
    return { start: new Date(end.getTime() - 7 * DAY), end, abnormalReadings: 0, newCases: 0 };
  }).reverse();
  const weekOf = (date) => weeks.find((w) => date > w.start && date <= w.end);

  members.forEach((m) => {
    const historyText = [m.history, ...(m.exams || []).map((e) => e.note)].join(' . ');
    const conds = detectConditions(historyText);
    conds.forEach((k) => { conditionCounts[k]++; });

    (m.exams || []).forEach((e) => {
      const when = new Date(e.createdAt || e.date);
      if (Number.isNaN(when.getTime())) return;
      const found = detectConditions(e.note);
      if (when >= since30) found.forEach((k) => { recentConditionCounts[k]++; });
      const w = weekOf(when);
      if (w) w.newCases += found.length;
    });

    const age = ageFromDob(m.dob, now);
    if (age === null) ageUnknown++;
    else {
      const g = AGE_GROUPS.find((x) => age >= x.min && age <= x.max);
      ageCounts[g.key]++;
      const chronic = conds.some((k) => ['tang_huyet_ap', 'dai_thao_duong', 'tim_mach', 'ho_hap'].includes(k));
      if (age >= 60 && chronic) elderlyWithChronic++;
    }

    const vitals = (m.vitals || []).slice().sort((a, b) => new Date(a.date) - new Date(b.date));
    if (vitals.length) {
      membersWithVitals++;
      const latest = vitals[vitals.length - 1];
      const alerts = computeVitalAlerts(latest);
      if (alerts.length) membersAbnormal++;
      alerts.forEach((a) => {
        if (a.message.startsWith('Huyết áp cao')) abnormal.huyet_ap_cao++;
        else if (a.message.startsWith('Đường huyết')) abnormal.duong_huyet_bat_thuong++;
        else if (a.message.startsWith('Nhịp tim')) abnormal.nhip_tim_bat_thuong++;
      });
      vitals.forEach((v) => {
        const w = weekOf(new Date(v.date));
        if (w && computeVitalAlerts(v).length) w.abnormalReadings++;
      });
    }

    const ba = (m.behaviorAssessments || []).slice().sort((a, b) => new Date(a.date) - new Date(b.date));
    if (ba.length) {
      behaviorAssessed++;
      const lvl = ba[ba.length - 1].level;
      if (lvl in behaviorLevels) behaviorLevels[lvl]++;
    }
  });

  // Yêu cầu của người dân trong 30 ngày có nhắc tới triệu chứng/bệnh
  requests.forEach((r) => {
    if (new Date(r.createdAt) < since30) return;
    detectConditions(`${r.type} ${r.note}`).forEach((k) => { recentConditionCounts[k]++; });
  });

  const sos30 = sosAlerts.filter((s) => new Date(s.createdAt) >= since30);

  const overview = {
    generatedAt: now.toISOString(),
    totals: {
      profiles: members.length,
      membersWithVitals,
      membersAbnormal,
      elderlyWithChronic,
      sos30: sos30.length,
      sosOpen: sosAlerts.filter((s) => s.status !== 'resolved').length,
      requests30: requests.filter((r) => new Date(r.createdAt) >= since30).length,
    },
    conditions: CONDITION_GROUPS.map((g) => ({
      key: g.key,
      label: g.label,
      total: conditionCounts[g.key],
      recent30: recentConditionCounts[g.key],
    })).sort((a, b) => b.total - a.total || b.recent30 - a.recent30),
    abnormal,
    ageGroups: AGE_GROUPS.map((g) => ({ key: g.key, label: g.label, count: ageCounts[g.key] })).concat(
      ageUnknown ? [{ key: 'chua_ro', label: 'Chưa rõ tuổi', count: ageUnknown }] : []
    ),
    behavior: { assessed: behaviorAssessed, levels: behaviorLevels },
    weekly: weeks.map((w) => ({ weekEnd: w.end.toISOString().slice(0, 10), abnormalReadings: w.abnormalReadings, newCases: w.newCases })),
  };
  overview.suggestions = buildSuggestions(overview);
  return overview;
}

// Đề xuất hướng giải quyết dựa trên số liệu (quy tắc cố định, dễ giải thích với lãnh đạo).
function buildSuggestions(o) {
  const s = [];
  const pct = (n, d) => (d ? Math.round((n / d) * 100) : 0);
  const cond = Object.fromEntries(o.conditions.map((c) => [c.key, c]));
  const P = o.totals.profiles;

  if (!P) {
    return [{ level: 'info', title: 'Chưa có dữ liệu', detail: 'Chưa có hồ sơ sức khỏe nào. Cần vận động người dân tạo hồ sơ (CLB Đại sứ sức khỏe số hỗ trợ tại nhà).' }];
  }

  if (cond.sot_xuat_huyet.recent30 > 0) {
    s.push({ level: 'high', title: `Có ${cond.sot_xuat_huyet.recent30} ca/nhắc tới sốt xuất huyết trong 30 ngày`,
      detail: 'Phát động diệt lăng quăng, phun hóa chất khu vực có ca bệnh; nhắc người dân đi khám sớm khi sốt cao liên tục.' });
  }
  if (cond.tieu_hoa.recent30 >= 3) {
    s.push({ level: 'high', title: `${cond.tieu_hoa.recent30} trường hợp tiêu chảy/tiêu hóa trong 30 ngày`,
      detail: 'Kiểm tra an toàn thực phẩm, nguồn nước sinh hoạt; truyền thông ăn chín uống sôi.' });
  }
  if (cond.tay_chan_mieng.recent30 > 0) {
    s.push({ level: 'high', title: `Có ${cond.tay_chan_mieng.recent30} trường hợp tay chân miệng trong 30 ngày`,
      detail: 'Phối hợp trường mầm non, tiểu học: vệ sinh đồ chơi, rửa tay bằng xà phòng, cho trẻ bệnh nghỉ học.' });
  }
  if (o.weekly.length >= 2) {
    const last = o.weekly[o.weekly.length - 1].newCases;
    const prev = o.weekly[o.weekly.length - 2].newCases;
    if (last >= 3 && last >= prev * 2) {
      s.push({ level: 'high', title: `Ca bệnh mới tăng nhanh: ${prev} → ${last} ca trong tuần`,
        detail: 'Rà soát xem các ca có cùng loại bệnh, cùng khu dân cư không để khoanh vùng sớm.' });
    }
  }
  if (pct(o.abnormal.huyet_ap_cao, o.totals.membersWithVitals) >= 20) {
    s.push({ level: 'medium', title: `${pct(o.abnormal.huyet_ap_cao, o.totals.membersWithVitals)}% người đo gần nhất có huyết áp cao`,
      detail: 'Tổ chức đợt khám sàng lọc tăng huyết áp, đặc biệt người từ 40 tuổi; tăng cường tư vấn ăn nhạt.' });
  }
  if (o.abnormal.duong_huyet_bat_thuong > 0) {
    s.push({ level: 'medium', title: `${o.abnormal.duong_huyet_bat_thuong} người có đường huyết bất thường ở lần đo gần nhất`,
      detail: 'Nhân viên y tế liên hệ mời khám lại, kiểm tra việc dùng thuốc và chế độ ăn.' });
  }
  if (o.totals.elderlyWithChronic > 0) {
    s.push({ level: 'medium', title: `${o.totals.elderlyWithChronic} người cao tuổi đang có bệnh mạn tính`,
      detail: 'Lập danh sách theo dõi định kỳ, ưu tiên thăm khám tại nhà và dự trữ đủ thuốc mạn tính.' });
  }
  if (o.totals.sosOpen > 0) {
    s.push({ level: 'high', title: `${o.totals.sosOpen} ca SOS chưa xử lý xong`,
      detail: 'Kiểm tra lực lượng trực cấp cứu và phương tiện chuyển viện.' });
  }
  const lowBehavior = o.behavior.levels['Thấp'] + o.behavior.levels['Trung bình thấp'];
  if (o.behavior.assessed && pct(lowBehavior, o.behavior.assessed) >= 40) {
    s.push({ level: 'medium', title: `${pct(lowBehavior, o.behavior.assessed)}% người tự đánh giá có hành vi chăm sóc sức khỏe chủ động thấp`,
      detail: 'Đẩy mạnh truyền thông của CLB Đại sứ sức khỏe số tại khu dân cư; hướng dẫn tự theo dõi chỉ số.' });
  }
  if (pct(o.totals.membersWithVitals, P) < 50) {
    s.push({ level: 'info', title: `Chỉ ${pct(o.totals.membersWithVitals, P)}% hồ sơ có chỉ số sức khỏe`,
      detail: 'Số liệu còn ít nên thống kê chưa đại diện. Nên tổ chức đo huyết áp, đường huyết miễn phí để bổ sung dữ liệu.' });
  }
  if (!s.length) {
    s.push({ level: 'info', title: 'Chưa thấy dấu hiệu bất thường', detail: 'Tiếp tục theo dõi hằng tuần và cập nhật cảnh báo dịch bệnh từ đất liền.' });
  }
  const order = { high: 0, medium: 1, info: 2 };
  return s.sort((a, b) => order[a.level] - order[b.level]);
}

module.exports = { computeOverview, buildSuggestions, detectConditions, CONDITION_GROUPS, stripVi };
