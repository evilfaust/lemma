/// <reference path="../pb_data/types.d.ts" />
onFileDownloadRequest(e => require(`${__hooks}/daily_tests_media_lib.js`).guard(e), 'daily_test_assets', 'daily_test_uploads', 'daily_test_library_assets');
onRecordViewRequest(e => require(`${__hooks}/daily_tests_media_lib.js`).guard(e), 'daily_test_assets', 'daily_test_uploads', 'daily_test_library_assets');
