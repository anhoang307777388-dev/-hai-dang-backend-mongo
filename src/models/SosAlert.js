const mongoose = require('mongoose');
const { encryptedField, getterOptions } = require('../utils/encryption');

const sosAlertSchema = new mongoose.Schema(
  {
    citizenId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, ...encryptedField },
    phone: { type: String, default: '', ...encryptedField },
    relativePhone: { type: String, default: '', ...encryptedField },
    note: { type: String, default: '', ...encryptedField },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    status: { type: String, enum: ['active', 'confirmed', 'resolved'], default: 'active' },
    confirmedBy: { type: String, default: '' },
  },
  { timestamps: true, ...getterOptions }
);

sosAlertSchema.methods.toClientJSON = function toClientJSON() {
  return {
    id: this._id.toString(),
    name: this.name,
    phone: this.phone,
    relativePhone: this.relativePhone,
    note: this.note,
    lat: this.lat,
    lng: this.lng,
    status: this.status,
    confirmedBy: this.confirmedBy,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

module.exports = mongoose.model('SosAlert', sosAlertSchema);
