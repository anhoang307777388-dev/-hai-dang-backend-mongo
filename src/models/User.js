const mongoose = require('mongoose');
const { encryptedField, getterOptions } = require('../utils/encryption');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, ...encryptedField },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['citizen', 'medical', 'admin', 'director', 'leader'], required: true },
    status: { type: String, enum: ['active', 'pending', 'blocked'], default: 'active' },
  },
  { timestamps: true, ...getterOptions }
);

userSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    id: this._id.toString(),
    name: this.name,
    email: this.email,
    role: this.role,
    status: this.status,
  };
};

module.exports = mongoose.model('User', userSchema);
