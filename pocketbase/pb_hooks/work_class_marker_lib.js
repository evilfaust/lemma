function normalizeWorkClassMarker(marker) {
  if (marker === null) return null;
  const label = typeof marker?.label === 'string' ? marker.label.trim() : '';
  if (!label || label.length > 100) throw new BadRequestError('Укажите метку длиной до 100 символов');
  const grade = Number.isInteger(marker.grade) && marker.grade >= 1 && marker.grade <= 11 ? marker.grade : 0;
  const color = typeof marker.color === 'string' && /^[a-z]{1,16}$/.test(marker.color) ? marker.color : '';
  const groupId = typeof marker.groupId === 'string' && /^[a-z0-9]{1,32}$/.test(marker.groupId) ? marker.groupId : '';
  return { label, grade, color, ...(groupId ? { groupId } : {}) };
}

module.exports = { normalizeWorkClassMarker };
