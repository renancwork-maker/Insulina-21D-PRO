export function normalizePhone(input) {
  const value = typeof input === 'string' ? input.trim() : '';
  if (value.length > 32 || !/^\+?[0-9(). -]+$/.test(value)) return null;
  const digits = value.replace(/\D/g,'');
  if (value.startsWith('+')) return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null;
  if (/^[1-9]\d9\d{8}$/.test(digits)) return `+55${digits}`;
  if (/^55[1-9]\d9\d{8}$/.test(digits)) return `+${digits}`;
  return null;
}
