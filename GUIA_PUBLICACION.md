# Guía para publicar **Cumbre** en Google Play (APK / AAB) y App Store

La arquitectura del juego ya incluye:
- Economía de retención (**Chispas**, **Tienda de temas**, **Retos diarios**, **Racha diaria**).
- Puntos de monetización reales (**Anuncio con recompensa** para Segunda oportunidad, x2 Chispas y +50 Chispas; **Intersticial** con enfriamiento respetuoso; y estado **Sin anuncios**).
- Capa de háptica y sonido desactivables.
- Panel de **Ajustes y Privacidad** (consentimiento de anuncios, restaurar compras y reiniciar datos).
- Adaptación a muescas/áreas seguras (`viewport-fit=cover`) y bloqueo táctil en retrato.

---

## 1. Convertir la web en proyecto nativo (Android e iOS)

En tu ordenador (con **Node.js 20+**, **Android Studio** para Android y **Xcode en Mac** para iOS):

```bash
# 1. Instalar dependencias y compilar la versión de producción
npm install
npm run build

# 2. Instalar Capacitor y plugins nativos (AdMob + Háptica + Splash + StatusBar)
npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor/ios
npm install @capacitor/haptics @capacitor/status-bar @capacitor/splash-screen
npm install @capacitor-community/admob

# 3. Generar las carpetas nativas (usa el archivo capacitor.config.ts ya incluido)
npx cap add android
npx cap add ios
npx cap sync
```

> **Consejo:** cada vez que cambies el código web, ejecuta `npm run build && npx cap sync`.

---

## 2. Conectar Google AdMob (anuncios reales)

1. Crea una cuenta en **Google AdMob** y registra dos apps: **Cumbre (Android)** y **Cumbre (iOS)**.
2. Crea **2 bloques de anuncios** en cada plataforma:
   - **Bonificado (Rewarded)** → Segunda oportunidad, x2 Chispas y +50 Chispas.
   - **Intersticial (Interstitial)** → Se muestra como máximo cada 3 partidas y con 60 segundos de enfriamiento.
3. Sustituye los IDs en `capacitor.config.ts` y en `src/game/monetization.ts` (`AD_UNIT_IDS`).
4. Añade tu `APPLICATION_ID` de AdMob en:
   - Android: `android/app/src/main/AndroidManifest.xml`
   - iOS: `ios/App/App/Info.plist` (`GADApplicationIdentifier` + `SKAdNetworkItems` + `NSUserTrackingUsageDescription` para ATT en iOS).
5. Activa el **formulario UMP (GDPR)** en AdMob para cumplir con la normativa europea de consentimiento antes de mostrar anuncios personalizados.

---

## 3. Compras integradas ("Sin anuncios")

Para activar la compra real de **Sin anuncios** (pago único recomendado: `$2.99 USD`):
- Instala `@revenuecat/purchases-capacitor` o `cordova-plugin-purchase`.
- Crea el producto no consumible `cumbre_remove_ads` en **Google Play Console** y **App Store Connect**.
- Conecta la función `purchaseRemoveAds()` y `restorePurchases()` en `src/game/monetization.ts`.

---

## 4. Generar APK / AAB (Google Play)

```bash
npx cap open android
```

En **Android Studio**:
1. Configura icono (`1024×1024` usando Android Asset Studio) y `versionCode` / `versionName`.
2. Para **probar en tu teléfono**: `Build → Build Bundle(s) / APK(s) → Build APK(s)`.
3. Para **subir a Google Play**: `Build → Generate Signed Bundle / APK → Android App Bundle (.aab)`.
4. Sube el `.aab` en **Google Play Console** ($25 pago único), añade política de privacidad, capturas (`1080×1920`), clasificación por edades y envía a revisión.

---

## 5. Publicar en App Store (iOS)

```bash
npx cap open ios
```

En **Xcode** (requiere Mac y cuenta Apple Developer de $99/año):
1. Elige tu **Team** y `Bundle Identifier` (`com.cumbre.juego`).
2. Configura icono `1024×1024` y `PrivacyInfo.xcprivacy`.
3. `Product → Archive → Distribute App → App Store Connect`.
4. Completa ficha, capturas, cuestionario de privacidad de AdMob y envía a revisión.
