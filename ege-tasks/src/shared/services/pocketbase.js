// API-сервис Lemma — тонкий barrel-реэкспорт.
// Реализация разбита по доменам в ./pb/*.js (см. CLAUDE.md). Места вызова не
// меняются: импортируйте { api } и/или default (pb) как раньше.
//
// Сборка api = spread всех доменных объектов. `this.X` внутри методов
// резолвится на этот объединённый объект (порядок доменов = порядок исходного
// файла, поэтому дубль-ключ getTasksByIds сохраняет прежнее поведение).
import { pb } from './pb/client.js';
import { resultsApi } from './pb/results.js';
import { extrasApi } from './pb/extras.js';
import { topicsApi } from './pb/topics.js';
import { tasksApi } from './pb/tasks.js';
import { catalogApi } from './pb/catalog.js';
import { worksApi } from './pb/works.js';
import { theoryApi } from './pb/theory.js';
import { sessionsApi } from './pb/sessions.js';
import { answersApi } from './pb/answers.js';
import { remediationApi } from './pb/remediation.js';
import { hermesApi } from './pb/hermes.js';
import { achievementsApi } from './pb/achievements.js';
import { studentsApi } from './pb/students.js';
import { geometryApi } from './pb/geometry.js';
import { tdfApi } from './pb/tdf.js';
import { worksheetsApi } from './pb/worksheets.js';
import { groupsApi } from './pb/groups.js';
import { membershipsApi } from './pb/memberships.js';
import { rolloverApi } from './pb/rollover.js';
import { ktpApi } from './pb/ktp.js';
import { lessonsApi } from './pb/lessons.js';
import { notesApi } from './pb/notes.js';
import { todosApi, todoFoldersApi } from './pb/todos.js';
import { extJournalApi } from './pb/extjournal.js';
import { programsApi } from './pb/programs.js';
import { campaignsApi } from './pb/campaigns.js';
import { attendanceApi } from './pb/attendance.js';
import { listkiApi } from './pb/listki.js';
import { coursesApi } from './pb/courses.js';
import { sheetsApi } from './pb/sheets.js';
import { schoolEventsApi } from './pb/schoolEvents.js';
import { journalApi } from './pb/journal.js';
import { stereoApi } from './pb/stereo.js';
import { calendarFeedApi } from './pb/calendarFeed.js';
import { labTrainersApi } from './pb/labTrainers.js';
import { dailyTestsApi } from './pb/dailyTests.js';
import { storiesApi } from './pb/stories.js';
import { deskApi } from './pb/desk.js';
import { taskDeskApi } from './pb/taskDesk.js';

export const api = {
  ...storiesApi,
  ...deskApi,
  ...taskDeskApi,
  ...resultsApi,
  ...dailyTestsApi,
  ...labTrainersApi,
  ...extrasApi,
  ...topicsApi,
  ...tasksApi,
  ...catalogApi,
  ...worksApi,
  ...theoryApi,
  ...sessionsApi,
  ...answersApi,
  ...remediationApi,
  ...hermesApi,
  ...achievementsApi,
  ...studentsApi,
  ...geometryApi,
  ...tdfApi,
  ...worksheetsApi,
  ...groupsApi,
  ...membershipsApi,
  ...rolloverApi,
  ...ktpApi,
  ...lessonsApi,
  ...notesApi,
  ...todosApi,
  ...todoFoldersApi,
  ...extJournalApi,
  ...programsApi,
  ...campaignsApi,
  ...attendanceApi,
  ...listkiApi,
  ...coursesApi,
  ...sheetsApi,
  ...schoolEventsApi,
  ...journalApi,
  ...stereoApi,
  ...calendarFeedApi,
};

// Заголовок авторизации для ИИ-ручек pdf-service (см. pb/client.js).
export { aiHeaders } from './pb/client.js';

export default pb;
