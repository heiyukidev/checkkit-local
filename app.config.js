// Only the internal build and update command opt in to the development channel.
module.exports = ({ config }) => {
  if (process.env.CHECKKIT_OTA !== '1' || !config.extra?.eas?.projectId) return config
  return {
    ...config,
    updates: {
      enabled: true,
      url: 'https://u.expo.dev/' + config.extra.eas.projectId,
      // Check from JS once the local preference is available.
      checkAutomatically: 'NEVER',
      fallbackToCacheTimeout: 0,
      // Both SDK 58 downloaders apply these after the launch error header.
      requestHeaders: { 'expo-channel-name': 'development', 'Expo-Fatal-Error': '' },
    },
  }
}
