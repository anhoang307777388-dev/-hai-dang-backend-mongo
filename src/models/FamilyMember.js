const mongoose = require('mongoose');
const { encryptedField, getterOptions } = require('../utils/encryption');

const examSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    date: String,
    place: { type: String, ...encryptedField },
    note: { type: String, ...encryptedField },
    staffId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    staffName: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false, ...getterOptions }
);

const medSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    name: { type: String, ...encryptedField },
    schedule: { type: String, ...encryptedField },
    enteredBy: { type: String, default: '' },
  },
  { _id: false, ...getterOptions }
);

const vitalSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    bp: { type: String, ...encryptedField },
    hr: { type: String, ...encryptedField },
    sugar: { type: String, ...encryptedField },
    date: { type: Date, default: Date.now },
    enteredBy: { type: String, default: '' },
  },
  { _id: false, ...getterOptions }
);

const behaviorAssessmentSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    answers: { type: mongoose.Schema.Types.Mixed, default: {} },
    groupScores: { type: mongoose.Schema.Types.Mixed, default: {} },
    totalScore: Number,
    level: String,
    date: { type: Date, default: Date.now },
  },
  { _id: false, ...getterOptions }
);

const familyMemberSchema = new mongoose.Schema(
  {
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true, ...encryptedField },
    relationship: { type: String, default: '', ...encryptedField },
    dob: { type: String, default: '', ...encryptedField },
    gender: { type: String, default: 'Nam' },
    history: { type: String, default: '', ...encryptedField },
    qrCode: { type: String, unique: true, sparse: true, index: true },
    exams: { type: [examSchema], default: [] },
    meds: { type: [medSchema], default: [] },
    vitals: { type: [vitalSchema], default: [] },
    behaviorAssessments: { type: [behaviorAssessmentSchema], default: [] },
  },
  { timestamps: true, ...getterOptions }
);

familyMemberSchema.methods.toClientJSON = function toClientJSON() {
  return {
    id: this._id.toString(),
    name: this.name,
    relationship: this.relationship,
    dob: this.dob,
    gender: this.gender,
    history: this.history,
    qrCode: this.qrCode,
    exams: this.exams,
    meds: this.meds,
    vitals: this.vitals,
    behaviorAssessments: this.behaviorAssessments,
  };
};

module.exports = mongoose.model('FamilyMember', familyMemberSchema);
