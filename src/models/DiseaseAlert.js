const mongoose = require('mongoose');

// Cảnh báo dịch bệnh do lãnh đạo (giám đốc CSYT / lãnh đạo địa phương) đăng để người dân phòng tránh sớm.
const diseaseAlertSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    disease: { type: String, default: '', trim: true },
    // theo_doi: đang có ở đất liền, cần theo dõi; canh_bao: nguy cơ lan tới đảo; khan_cap: đã có ca tại Côn Đảo
    level: { type: String, enum: ['theo_doi', 'canh_bao', 'khan_cap'], default: 'theo_doi' },
    area: { type: String, default: '', trim: true },
    content: { type: String, default: '' },
    prevention: { type: String, default: '' },
    sourceName: { type: String, default: '' },
    sourceUrl: { type: String, default: '' },
    active: { type: Boolean, default: true },
    expiresAt: { type: Date, default: null },
    createdById: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    createdByName: { type: String, default: '' },
    createdByRole: { type: String, default: '' },
  },
  { timestamps: true }
);

diseaseAlertSchema.methods.toClientJSON = function toClientJSON() {
  return {
    id: this._id.toString(),
    title: this.title,
    disease: this.disease,
    level: this.level,
    area: this.area,
    content: this.content,
    prevention: this.prevention,
    sourceName: this.sourceName,
    sourceUrl: this.sourceUrl,
    active: this.active,
    expiresAt: this.expiresAt,
    createdByName: this.createdByName,
    createdByRole: this.createdByRole,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

module.exports = mongoose.model('DiseaseAlert', diseaseAlertSchema);
