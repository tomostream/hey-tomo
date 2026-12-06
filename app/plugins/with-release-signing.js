// Signs release builds with the keystore named in ~/.gradle/gradle.properties (HEYTOMO_STORE_FILE and friends).
// Without those properties the release build falls back to the debug key, so the repo never needs a secret.
const { withAppBuildGradle, withGradleProperties } = require('expo/config-plugins')

module.exports = function withReleaseSigning(config) {
  // R8 strips the WorkManager database constructor that expo-background-task needs, so release builds skip minify.
  config = withGradleProperties(config, (cfg) => {
    cfg.modResults = cfg.modResults.filter((p) => !(p.type === 'property' && p.key === 'android.enableMinifyInReleaseBuilds'))
    cfg.modResults.push({ type: 'property', key: 'android.enableMinifyInReleaseBuilds', value: 'false' })
    return cfg
  })
  return withAppBuildGradle(config, (cfg) => {
    let s = cfg.modResults.contents
    if (s.includes('HEYTOMO_STORE_FILE')) return cfg
    s = s.replace(
      /signingConfigs \{\n(\s+)debug \{/,
      `signingConfigs {\n$1release {\n$1    if (project.hasProperty('HEYTOMO_STORE_FILE')) {\n$1        storeFile file(HEYTOMO_STORE_FILE)\n$1        storePassword HEYTOMO_STORE_PASSWORD\n$1        keyAlias HEYTOMO_KEY_ALIAS\n$1        keyPassword HEYTOMO_KEY_PASSWORD\n$1    }\n$1}\n$1debug {`,
    )
    const i = s.indexOf('release {', s.indexOf('buildTypes'))
    const j = s.indexOf('signingConfig signingConfigs.debug', i)
    if (i > 0 && j > 0) {
      s = s.slice(0, j) + "signingConfig project.hasProperty('HEYTOMO_STORE_FILE') ? signingConfigs.release : signingConfigs.debug" + s.slice(j + 'signingConfig signingConfigs.debug'.length)
    }
    cfg.modResults.contents = s
    return cfg
  })
}
