// Проверка ЕДТ выполняется только сервером — тем же правилом, что обычные
// тесты и РНО (work_answer_check_lib.js = копия utils/answerChecker.js).
// answer_kind 'sequence' (база №7, №11, «последовательность цифр») —
// строгое посимвольное сравнение.
const core = require('./work_answer_check_lib.js');

function check(raw, correct, kind = 'numeric') {
  return core.checkAnswer(raw, correct, { sequence: kind === 'sequence' }).isCorrect;
}

module.exports = { check, clean: core.cleanAnswer, numeric: core.normalizeAnswer };
