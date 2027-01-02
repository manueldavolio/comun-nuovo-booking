const path = require('node:path');
const fs = require('node:fs');
const icon = '../public/gioca/icon-512.png';
const hasIcon = fs.existsSync(path.resolve(__dirname,icon));

module.exports = {
  name: 'Tap&Play',
  slug: 'tapandplay',
  version: '1.0.0',
  userInterfaceStyle: 'light',
  backgroundColor: '#07142d',
  ...(hasIcon ? {icon} : {}),
  ios: {
    bundleIdentifier: 'it.tapandplay.app',
    supportsTablet: true
  },
  android: {
    package: 'it.tapandplay.app',
    blockedPermissions: ['android.permission.RECORD_AUDIO','android.permission.READ_EXTERNAL_STORAGE','android.permission.WRITE_EXTERNAL_STORAGE','android.permission.SYSTEM_ALERT_WINDOW']
  }
};
