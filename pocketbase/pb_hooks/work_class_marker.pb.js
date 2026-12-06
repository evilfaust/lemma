/// <reference path="../pb_data/types.d.ts" />

// Ученическая ссылка читает works по id. Личные метки доступны владельцу и
// администратору учителей, у которых уже есть право управлять работой.
onRecordEnrich((e) => {
  const owner = e.record.getString('owner');
  const auth = e.requestInfo.auth;
  if (auth?.collection().name === 'teachers'
    && (auth.id === owner || auth.getString('role') === 'superadmin')) {
    e.record.unhide('class_marker');
  }
  e.next();
}, 'works');

// PocketBase игнорирует скрытые поля при обычной записи через API.
// Принимаем classMarker и применяем метку в том же запросе и транзакции, что и остальные поля работы.
const setWorkClassMarker = (e) => {
  const body = e.requestInfo().body;
  if (!Object.prototype.hasOwnProperty.call(body, 'classMarker')) return e.next();

  const owner = e.record.getString('owner');
  if (!e.hasSuperuserAuth() && !(e.auth?.collection().name === 'teachers'
    && (e.auth.id === owner || e.auth.getString('role') === 'superadmin'))) {
    throw new ForbiddenError('Нельзя изменить метку этой работы');
  }
  const { normalizeWorkClassMarker } = require(`${__hooks}/work_class_marker_lib.js`);
  e.record.set('class_marker', normalizeWorkClassMarker(body.classMarker));
  return e.next();
};

onRecordCreateRequest(setWorkClassMarker, 'works');
onRecordUpdateRequest(setWorkClassMarker, 'works');
