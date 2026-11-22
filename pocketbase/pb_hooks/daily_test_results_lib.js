const lib = require('./daily_tests_lib.js');
function ordinary(app, auth, workId) {
  if (!workId || (auth.getString('role') !== 'superadmin' && !auth.getStringSlice('allowed_sections').includes('works'))) return [];
  const work = lib.rows(app, 'works', 'id = {:id}', { id: workId })[0];
  if (!work || (auth.getString('role') !== 'superadmin' && work.getString('owner') !== auth.id)) return [];
  const results = require('./work_results_lib.js');
  return results.ordinaryRows(app, auth, results.access(app, auth, 'work', workId));
}
module.exports = { ordinary };
