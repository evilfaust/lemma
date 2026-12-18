/// <reference path="../pb_data/types.d.ts" />
// Старые адреса тренажёра «Метод интервалов» (v3.9.573) — для вкладок,
// открытых до выпуска 3.9.576. Данные и логика — общие с остальными
// тренажёрами: lab_trainer_lib.js, тренажёр 'interval'.
routerAdd('GET', '/api/lab-interval/teacher', c => require(`${__hooks}/lab_trainer_lib.js`).route($app, c, 'teacherClasses', 'interval'));
routerAdd('POST', '/api/lab-interval/teacher/class', c => require(`${__hooks}/lab_trainer_lib.js`).route($app, c, 'setClass', 'interval'));
routerAdd('GET', '/api/lab-interval/teacher/progress/{group}', c => require(`${__hooks}/lab_trainer_lib.js`).route($app, c, 'teacherProgress', 'interval'));
routerAdd('GET', '/api/lab-interval/my', c => require(`${__hooks}/lab_trainer_lib.js`).route($app, c, 'my', 'interval'));
routerAdd('POST', '/api/lab-interval/my/task', c => require(`${__hooks}/lab_trainer_lib.js`).route($app, c, 'task', 'interval'));
routerAdd('POST', '/api/lab-interval/my/restart', c => require(`${__hooks}/lab_trainer_lib.js`).route($app, c, 'restart', 'interval'));
