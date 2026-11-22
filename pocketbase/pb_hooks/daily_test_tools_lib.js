const lib = require('./daily_tests_lib.js');
function settings(series) {
  const config = lib.json(series, 'result_tool_config', {});
  return Object.fromEntries(['manual', 'attempts', 'credits'].map(key => [key, typeof config[key] === 'boolean' ? config[key] : true]));
}
function flags(series) { return Object.fromEntries(Object.entries(settings(series)).map(([key, value]) => [key, series.getBool('results_tools') && value])); }
function requireTool(series, key) { if (!flags(series)[key]) throw new ForbiddenError('Этот инструмент результатов выключен для серии'); }
function manage(app, auth, body) {
  const series = lib.seriesAccess(app, auth, body.id), config = body.settings;
  if (!config || Object.keys(config).length !== 3 || !['manual', 'attempts', 'credits'].every(key => typeof config[key] === 'boolean')) throw new BadRequestError('Укажите три настройки инструментов');
  const stable = require('./daily_test_history_lib.js').stable, current = settings(series);
  if (stable(current) === stable(config)) return { settings: current, flags: flags(series), replayed: true };
  if (stable(body.expected_settings) !== stable(current)) throw new ApiError(409, 'Настройки инструментов изменились. Обновите серию перед сохранением');
  series.set('result_tool_config', config); app.save(series);lib.audit(app, auth, series, 'Изменены отдельные инструменты результатов ЕДТ');
  return { settings: settings(series), flags: flags(series) };
}
module.exports = { settings, flags, requireTool, manage };
