const listAllSettings = require('./listAllSettings');
const cacheService = require('@/services/cacheService');

const SETTINGS_CACHE_KEY = 'settings:all';

const loadSettings = async () => {
  const cached = cacheService.get(SETTINGS_CACHE_KEY);
  if (cached) return cached;

  const allSettings = {};
  const datas = await listAllSettings();
  datas.forEach(({ settingKey, settingValue }) => {
    allSettings[settingKey] = settingValue;
  });
  cacheService.set(SETTINGS_CACHE_KEY, allSettings, 300);
  return allSettings;
};

module.exports = loadSettings;
