/// <reference path="../pb_data/types.d.ts" />
// Тренажёры лаборатории (каркас v3.9.576). Логика — lab_trainer_lib.js
// (🚨 на VPS класть ОБА файла + restart). Обработчики не видят переменных
// файла, поэтому библиотека подключается внутри каждого.
routerAdd('GET', '/api/lab-trainer/teacher', c => require(`${__hooks}/lab_trainer_lib.js`).route($app, c, 'teacherClasses'));
routerAdd('POST', '/api/lab-trainer/teacher/class', c => require(`${__hooks}/lab_trainer_lib.js`).route($app, c, 'setClass'));
routerAdd('GET', '/api/lab-trainer/teacher/progress/{trainer}/{group}', c => require(`${__hooks}/lab_trainer_lib.js`).route($app, c, 'teacherProgress'));
routerAdd('GET', '/api/lab-trainer/my', c => require(`${__hooks}/lab_trainer_lib.js`).route($app, c, 'myAll'));
routerAdd('GET', '/api/lab-trainer/my/{trainer}', c => require(`${__hooks}/lab_trainer_lib.js`).route($app, c, 'my'));
routerAdd('POST', '/api/lab-trainer/my/{trainer}/task', c => require(`${__hooks}/lab_trainer_lib.js`).route($app, c, 'task'));
routerAdd('POST', '/api/lab-trainer/my/{trainer}/restart', c => require(`${__hooks}/lab_trainer_lib.js`).route($app, c, 'restart'));
