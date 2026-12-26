// Список работ учителя одним SQL (v3.9.620). Подключается из works_list.pb.js
// через require внутри обработчика.
//
// Обычный список коллекции `works` стоил 2–6 с: личные поля (class_marker,
// folder_path) скрыты от учеников и открываются владельцу в onRecordEnrich, а
// он выполняется отдельно на КАЖДУЮ запись — и JSVM поднимается сотни раз на
// один ответ. Сам SQL занимает миллисекунды. Здесь обработчик один на запрос,
// поэтому скрытые поля отдаёт сам запрос: только своё, суперадмину — всё.
//
// 🚨 Новое поле works, нужное в списках, дописывать в FIELDS (и в BOOL/JSON у
// клиента — pb/works.js → worksFromRows). `import_meta` и `original_files` в
// список намеренно не входят: они тяжёлые и нужны только самой работе.
// 🚨 На VPS класть ОБА файла в /opt/pocketbase/pb_hooks/ + restart. Клиент без
// хука откатывается на прежний запрос.

const FIELDS = [
  'id', 'title', 'class', 'topic', 'time_limit', 'created', 'updated', 'archived',
  'is_pinned', 'folder', 'folder_path', 'class_marker', 'owner', 'visibility',
  'source', 'show_open', 'show_groups', 'exam_level',
];
const JSON_FIELDS = { folder_path: 'null', class_marker: 'null', show_groups: '[]' };
const TOPIC_FIELDS = [
  'id', 'title', 'section', 'ege_number', 'order', 'exam_type', 'exam_part', 'archived', 'code_prefix',
];

const column = name => (JSON_FIELDS[name]
  ? `json(CASE WHEN json_valid(w."${name}") THEN w."${name}" ELSE '${JSON_FIELDS[name]}' END)`
  : `w."${name}"`);

// Видимость — как у клиентского andOwner: своё, суперадмину — всё.
const VISIBLE = '({:all} = 1 OR w.owner = {:me})';

const WORKS_SQL = `
SELECT coalesce(json_group_array(json_array(${FIELDS.map(column).join(', ')})), '[]') AS data
FROM (SELECT * FROM works ORDER BY created DESC, id DESC) w
WHERE ${VISIBLE}`;

const TOPICS_SQL = `
SELECT coalesce(json_group_array(json_array(${TOPIC_FIELDS.map(name => `t."${name}"`).join(', ')})), '[]') AS data
FROM topics t
WHERE t.id IN (SELECT w.topic FROM works w WHERE ${VISIBLE})`;

function list(app, auth) {
  const params = { me: auth.id, all: auth.getString('role') === 'superadmin' ? 1 : 0 };
  const read = sql => {
    const row = new DynamicModel({ data: '' });
    app.db().newQuery(sql).bind(params).one(row);
    return row.data || '[]';
  };
  return `{"fields":${JSON.stringify(FIELDS)},"rows":${read(WORKS_SQL)},`
    + `"topicFields":${JSON.stringify(TOPIC_FIELDS)},"topics":${read(TOPICS_SQL)}}`;
}

module.exports = { FIELDS, TOPIC_FIELDS, WORKS_SQL, TOPICS_SQL, list };
