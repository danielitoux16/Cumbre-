// Configuración lista para empaquetar Cumbre como APK/AAB (Android) e IPA (iOS) con Capacitor.
// Guía paso a paso en GUIA_PUBLICACION.md

const config = {
  appId: 'com.cumbre.juego',
  appName: 'Cumbre',
  webDir: 'dist',
  bundledWebRuntime: false,
  backgroundColor: '#162130',
  server: {
    androidScheme: 'https',
    iosScheme: 'https',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      backgroundColor: '#162130',
      showSpinner: false,
    },
    AdMob: {
      // Reemplaza estos IDs de prueba por tus IDs reales de Google AdMob antes de publicar:
      androidAppId: 'ca-app-pub-3940256099942544~3347511713',
      iosAppId: 'ca-app-pub-3940256099942544~1458002511',
      initializeForTesting: true,
    },
  },
};

export default config;
