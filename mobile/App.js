import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Dimensions,
  Platform,
  Pressable,
  StatusBar as RNStatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import Constants from 'expo-constants';
import * as Haptics from 'expo-haptics';
import { WebView } from 'react-native-webview';

function detectDefaultGameUrl() {
  const envUrl = process.env.EXPO_PUBLIC_GAME_URL;
  if (envUrl && /^https?:\/\//i.test(envUrl.trim())) {
    return envUrl.trim().replace(/\/+$/, '');
  }
  const extra = Constants.expoConfig?.extra || {};
  const port = extra.gamePort || 3000;
  const fallbackHost = extra.fallbackHost || '192.168.1.47';

  const rawHost =
    Constants.expoConfig?.hostUri ||
    Constants.manifest2?.extra?.expoGo?.debuggerHost ||
    Constants.manifest?.debuggerHost ||
    '';
  const host = String(rawHost).split(':')[0].trim();
  const isLanHost =
    host &&
    !host.includes('exp.direct') &&
    !host.includes('expo.dev') &&
    host !== 'localhost' &&
    host !== '127.0.0.1';

  return `http://${isLanHost ? host : fallbackHost}:${port}`;
}

function estimateSafeInsets() {
  const { width, height } = Dimensions.get('window');
  const tall = Math.max(width, height) / Math.max(1, Math.min(width, height)) > 1.85;
  if (Platform.OS === 'android') {
    const sb = Math.round(RNStatusBar.currentHeight || 16);
    return {
      top: Math.min(24, Math.max(8, Math.round(sb * 0.6))),
      bottom: tall ? 14 : 8,
      left: 8,
      right: 8,
    };
  }
  return {
    top: tall ? 18 : 6,
    bottom: tall ? 18 : 8,
    left: 8,
    right: 8,
  };
}

export default function App() {
  const initialUrl = useMemo(() => detectDefaultGameUrl(), []);
  const insets = useMemo(() => estimateSafeInsets(), []);
  const [url, setUrl] = useState(initialUrl);
  const [draftUrl, setDraftUrl] = useState(initialUrl);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const webRef = useRef(null);

  const bootScript = useMemo(
    () => `
      (function() {
        window.__IS_MOBILE_APP__ = true;
        var root = document.documentElement;
        if (root) {
          root.style.setProperty('--safe-top', '${insets.top}px');
          root.style.setProperty('--safe-bottom', '${insets.bottom}px');
          root.style.setProperty('--safe-left', '${insets.left}px');
          root.style.setProperty('--safe-right', '${insets.right}px');
        }
      })();
      true;
    `,
    [insets]
  );

  // Android donanım geri tuşu: oyundan çıkmak yerine açık tepsiyi veya seçimi kapatır
  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (webRef.current && !errorMsg) {
        webRef.current.injectJavaScript(`
          (function() {
            var handled = typeof window.__handleMobileBack === 'function' ? !!window.__handleMobileBack() : false;
            window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'backResult', handled: handled }));
          })();
          true;
        `);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [errorMsg]);

  const handleMessage = (event) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg?.type === 'haptic') {
        const style =
          msg.style === 'heavy'
            ? Haptics.ImpactFeedbackStyle.Heavy
            : msg.style === 'medium'
              ? Haptics.ImpactFeedbackStyle.Medium
              : Haptics.ImpactFeedbackStyle.Light;
        Haptics.impactAsync(style).catch(() => {});
      }
    } catch {
      // JSON dışı mesajları yoksay
    }
  };

  const applyAndReload = () => {
    const cleaned = draftUrl.trim().replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(cleaned)) {
      setErrorMsg('Adres http:// veya https:// ile başlamalı.');
      return;
    }
    setErrorMsg('');
    setLoading(true);
    setUrl(cleaned);
    setReloadKey((k) => k + 1);
  };

  return (
    <View style={styles.root}>
      <StatusBar hidden translucent backgroundColor="#070d14" style="light" />

      <WebView
        key={`${url}#${reloadKey}`}
        ref={webRef}
        source={{ uri: url }}
        style={styles.webview}
        containerStyle={styles.webview}
        originWhitelist={['*']}
        injectedJavaScriptBeforeContentLoaded={bootScript}
        javaScriptEnabled
        domStorageEnabled
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        allowsBackForwardNavigationGestures={false}
        allowsLinkPreview={false}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        mixedContentMode="always"
        setBuiltInZoomControls={false}
        setDisplayZoomControls={false}
        textZoom={100}
        androidLayerType="hardware"
        onLoadStart={() => {
          setErrorMsg('');
          setLoading(true);
        }}
        onLoadEnd={() => setLoading(false)}
        onError={(e) => {
          setLoading(false);
          setErrorMsg(e.nativeEvent?.description || 'Oyun sunucusuna ulaşılamadı.');
        }}
        onHttpError={(e) => {
          if (e.nativeEvent?.statusCode >= 400) {
            setLoading(false);
            setErrorMsg(`Sunucu hatası (HTTP ${e.nativeEvent.statusCode})`);
          }
        }}
        onMessage={handleMessage}
      />

      {loading && !errorMsg ? (
        <View style={styles.overlay} pointerEvents="none">
          <View style={styles.card}>
            <Text style={styles.title}>KULE İTTİFAKI</Text>
            <ActivityIndicator size="large" color="#e8be64" style={{ marginVertical: 14 }} />
            <Text style={styles.sub}>Sunucuya bağlanılıyor…</Text>
            <Text style={styles.urlText}>{url}</Text>
          </View>
        </View>
      ) : null}

      {errorMsg ? (
        <View style={styles.overlay}>
          <View style={styles.card}>
            <Text style={styles.title}>BAĞLANTI KURULAMADI</Text>
            <Text style={styles.err}>{errorMsg}</Text>
            <Text style={styles.hint}>
              PC&apos;de oyun sunucusunun açık olduğundan (npm run mobile) ve telefonun aynı Wi-Fi
              ağında olduğundan emin ol.
            </Text>
            <TextInput
              style={styles.input}
              value={draftUrl}
              onChangeText={setDraftUrl}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              placeholder="http://192.168.1.47:3000"
              placeholderTextColor="#688096"
            />
            <Pressable style={styles.btn} onPress={applyAndReload}>
              <Text style={styles.btnText}>TEKRAR BAĞLAN</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#070d14',
  },
  webview: {
    flex: 1,
    backgroundColor: '#070d14',
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(7, 13, 20, 0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#0e1926',
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#c99b42',
    padding: 22,
    alignItems: 'center',
  },
  title: {
    color: '#f6ebd0',
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 1.4,
    marginBottom: 8,
    textAlign: 'center',
  },
  sub: {
    color: '#b8ccdc',
    fontSize: 13,
    textAlign: 'center',
  },
  urlText: {
    color: '#e6be68',
    fontSize: 12,
    marginTop: 6,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  err: {
    color: '#ff856b',
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 10,
  },
  hint: {
    color: '#9db4c7',
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    marginBottom: 14,
  },
  input: {
    width: '100%',
    height: 44,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#3a5168',
    backgroundColor: '#070f18',
    color: '#f6ebd0',
    paddingHorizontal: 12,
    fontSize: 13,
    marginBottom: 14,
  },
  btn: {
    width: '100%',
    height: 44,
    borderRadius: 10,
    backgroundColor: '#c99636',
    borderWidth: 1,
    borderColor: '#f5d98a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: {
    color: '#120b03',
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 1,
  },
});
