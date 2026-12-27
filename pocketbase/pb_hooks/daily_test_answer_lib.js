// Проверка ЕДТ выполняется только сервером — правилом из work_answer_check_lib.js
// (копия utils/answerChecker.js). Вид ответа (соответствие, номера, цифры по
// порядку, число) — по условию задачи, поэтому прежние снимки проверяются так же.
const core = require('./work_answer_check_lib.js');

/** Верен ли ответ на задание снимка ({ statement_md, answer }). */
function check(raw, task) {
  return core.checkTaskAnswer(raw, task).isCorrect;
}

/**
 * Можно ли вообще ответить верно. В банке встречаются обрывки разбора вместо
 * ответа («ствует высота в 2 км») — такая задача в тест не идёт.
 */
function gradable(answer) {
  return String(answer || '').split('|').some(value => !Number.isNaN(core.normalizeAnswer(value)));
}

module.exports = { check, gradable, clean: core.cleanAnswer, numeric: core.normalizeAnswer };
