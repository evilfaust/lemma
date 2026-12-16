/// <reference path="../pb_data/types.d.ts" />
// Аудит 17.12.2026: правила записи teachers, students и attempts.
//
// 1. teachers — учитель правил свою запись целиком: одним PATCH из DevTools
//    viewer или editor делал себя superadmin (role), открывал себе разделы
//    (allowed_sections) и ИИ (ai_enabled). Теперь о себе учитель меняет только
//    имя, аватар, пароль, last_login и образцы отзывов; роль, разделы, ИИ,
//    логин и почту — только superadmin.
// 2. students — создавать мог любой аноним (самостоятельной регистрации в
//    интерфейсе нет: учеников заводит учитель или хук), а сам ученик правил
//    свою запись целиком — указатель класса, владельца, статус. Через
//    teaching_group он «переводил» себя в чужой класс (уроки, ДЗ, сторис,
//    одноклассники). Теперь создаёт учитель (не viewer), а ученик о себе
//    меняет только пароль, аватар и флаг смены пароля.
// 3. attempts — гость создавал попытку от имени любого ученика (student = чужой
//    id) и мог перепривязать свою попытку к другому ученику, выдаче или
//    устройству. Теперь в новой попытке student — пустой или я сам, статус —
//    started, метка paper-scan — только у учителя; при правке student можно
//    только заполнить собой (привязка гостевой попытки после входа), выдачу и
//    устройство менять нельзя. Учитель — как раньше.
//
// Балл по-прежнему считает браузер ученика (BACKLOG § 7, п. 1) — эта миграция
// закрывает подмену личности, а не подделку собственного балла.
// Фронт не меняется: все его запросы под новые правила проходят.

const T = '@request.auth.collectionName = "teachers"';
const unset = (fields) => fields.map((f) => `@request.body.${f}:isset = false`).join(' && ');

// calendar_token — скрытое поле: PocketBase сам не даёт его писать никому, кроме
// суперпользователя (запрос проходит, значение не меняется), выдаёт его хук.
const TEACHER_SELF_LOCKED = ['role', 'allowed_sections', 'ai_enabled', 'username', 'email', 'verified'];
const STUDENT_SELF_LOCKED = [
  'teaching_group', 'owner', 'status', 'external', 'grad_year', 'student_class',
  'name', 'short_name', 'username', 'telegram_id', 'email', 'verified',
];

const OWN = '(student != "" && student = @request.auth.id)';
const DEV = '(device_id != "" && device_id != "paper-scan" && device_id = @request.query.device)';
const ATTEMPT_READ = `${T} || ${OWN} || ${DEV}`;

const RULES = {
  teachers: {
    updateRule: `${T} && (@request.auth.role = "superadmin" || (id = @request.auth.id && ${unset(TEACHER_SELF_LOCKED)}))`,
  },
  students: {
    createRule: `${T} && @request.auth.role != "viewer"`,
    updateRule: `(${T} && @request.auth.role != "viewer" && (owner = @request.auth.id || owner = "" || @request.auth.role = "superadmin"))`
      + ` || (@request.auth.collectionName = "students" && id = @request.auth.id && ${unset(STUDENT_SELF_LOCKED)})`,
  },
  attempts: {
    createRule: `${T} || (`
      + '(@request.body.student:isset = false || @request.body.student = ""'
      + ' || (@request.auth.collectionName = "students" && @request.body.student = @request.auth.id))'
      + ' && @request.body.device_id != "paper-scan"'
      + ' && (@request.body.status:isset = false || @request.body.status = "started"))',
    updateRule: `${T} || ((${OWN} || ${DEV})`
      + ' && (@request.body.student:isset = false || @request.body.student = student'
      + ' || (student = "" && @request.auth.collectionName = "students" && @request.body.student = @request.auth.id))'
      + ' && (@request.body.session:isset = false || @request.body.session = session)'
      + ' && (@request.body.device_id:isset = false || @request.body.device_id = device_id))',
  },
};

// Снимок прода 17.12.2026 до миграции — для отката
const BEFORE = {
  teachers: {
    updateRule: '@request.auth.collectionName = "teachers" && (id = @request.auth.id || @request.auth.role = "superadmin")',
  },
  students: {
    createRule: '',
    updateRule: '(@request.auth.collectionName = "teachers" && @request.auth.role != "viewer" && (owner = @request.auth.id || owner = "" || @request.auth.role = "superadmin")) || id = @request.auth.id',
  },
  attempts: {
    createRule: '',
    updateRule: ATTEMPT_READ,
  },
};

function apply(app, rules) {
  for (const [name, patch] of Object.entries(rules)) {
    const col = app.findCollectionByNameOrId(name);
    for (const [key, value] of Object.entries(patch)) col[key] = value;
    app.save(col);
  }
}

migrate((app) => {
  apply(app, RULES);
  console.log('[1796400000] teachers/students/attempts: закрыта правка роли, чужого класса и чужой попытки');
}, (app) => {
  apply(app, BEFORE);
});
