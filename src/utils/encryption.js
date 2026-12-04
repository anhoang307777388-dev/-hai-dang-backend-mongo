// Mã hóa thông tin cá nhân khi lưu vào cơ sở dữ liệu (AES-256-GCM).
// Nếu cơ sở dữ liệu bị lộ, người khác chỉ thấy chuỗi "enc:v1:..." chứ không đọc được tên, bệnh, thuốc, chỉ số.
//
// Khóa lấy từ biến môi trường DATA_ENCRYPTION_KEY (chuỗi bí mật bất kỳ, nên dài từ 32 ký tự).
// MẤT KHÓA = KHÔNG ĐỌC LẠI ĐƯỢC DỮ LIỆU ĐÃ MÃ HÓA. Hãy lưu khóa ở nơi an toàn ngoài Render.
// Chưa đặt khóa thì hệ thống vẫn chạy bình thường nhưng không mã hóa (và báo trong log).

const crypto = require('crypto');

const PREFIX = 'enc:v1:';
const secret = process.env.DATA_ENCRYPTION_KEY || '';
const key = secret ? crypto.createHash('sha256').update(secret, 'utf8').digest() : null;

if (!key) {
  console.warn('⚠️  Chưa đặt DATA_ENCRYPTION_KEY: thông tin cá nhân đang được lưu KHÔNG mã hóa.');
}

function isEncrypted(v) {
  return typeof v === 'string' && v.startsWith(PREFIX);
}

function encrypt(value) {
  if (value === undefined || value === null || value === '') return value;
  const text = String(value);
  if (!key || isEncrypted(text)) return text;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64');
}

function decrypt(value) {
  if (!isEncrypted(value)) return value; // dữ liệu cũ chưa mã hóa vẫn đọc được bình thường
  if (!key) return '[đã mã hóa]';
  try {
    const raw = Buffer.from(value.slice(PREFIX.length), 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
  } catch (err) {
    return '[không giải mã được]';
  }
}

// Dùng trong khai báo schema: { type: String, ...encryptedField }
const encryptedField = { set: encrypt, get: decrypt };

// Bật getter khi chuyển tài liệu sang JSON để trả về dữ liệu đã giải mã.
const getterOptions = { toJSON: { getters: true, virtuals: false }, toObject: { getters: true, virtuals: false } };

// Giải mã các trường trong kết quả .lean() (lean bỏ qua getter của mongoose).
function decryptFields(obj, fields) {
  if (!obj) return obj;
  fields.forEach((f) => { if (f in obj) obj[f] = decrypt(obj[f]); });
  return obj;
}

module.exports = { encrypt, decrypt, isEncrypted, encryptedField, getterOptions, decryptFields, enabled: !!key };
