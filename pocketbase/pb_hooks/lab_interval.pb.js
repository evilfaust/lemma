/// <reference path="../pb_data/types.d.ts" />
// Тренажёр «Метод интервалов» (v3.9.573). Логика — lab_interval_lib.js
// (🚨 на VPS класть ОБА файла + restart). Обработчики не видят переменных
// файла, поэтому библиотека подключается внутри каждого.
routerAdd('GET', '/api/lab-interval/teacher', c => require(`${__hooks}/lab_interval_lib.js`).route($app, c, 'teacherClasses'));
routerAdd('POST', '/api/lab-interval/teacher/class', c => require(`${__hooks}/lab_interval_lib.js`).route($app, c, 'setClass'));
routerAdd('GET', '/api/lab-interval/teacher/progress/{group}', c => require(`${__hooks}/lab_interval_lib.js`).route($app, c, 'teacherProgress'));
routerAdd('GET', '/api/lab-interval/my', c => require(`${__hooks}/lab_interval_lib.js`).route($app, c, 'my'));
routerAdd('POST', '/api/lab-interval/my/task', c => require(`${__hooks}/lab_interval_lib.js`).route($app, c, 'task'));
routerAdd('POST', '/api/lab-interval/my/restart', c => require(`${__hooks}/lab_interval_lib.js`).route($app, c, 'restart'));
