import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowRight, CloudOff, Delete, Key, Mail } from 'lucide-react-native';
import { useApp } from '../context/AppContext';
import { colors, radius, spacing } from '../theme/colors';

export default function LoginScreen() {
  const { login, isOnline } = useApp();

  const [email, setEmail] = useState('constructorahabitecsas@gmail.com');
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleDigit = (digit: string) => {
    setError('');
    if (pin.length < 4) {
      setPin((prev) => prev + digit);
    }
  };

  const handleBackspace = () => {
    setPin((prev) => prev.slice(0, -1));
  };

  const handleClear = () => {
    setPin('');
    setError('');
  };

  const handleSubmit = async () => {
    if (!email.trim()) {
      setError('Ingresa tu correo electrónico.');
      return;
    }
    if (pin.length !== 4) {
      setError('El PIN debe tener 4 dígitos.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      await login(email.trim(), pin);
    } catch (err: any) {
      setError(err?.message || 'No se pudo iniciar sesión.');
    } finally {
      setLoading(false);
    }
  };

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
        >
          {/* Logo & Header */}
          <View style={styles.brandBlock}>
            <View style={styles.logoWrap}>
              <Image
                source={require('../../assets/logo.png')}
                style={styles.logo}
                resizeMode="contain"
              />
            </View>
            <Text style={styles.subtitle}>CRONOGRAMA DE OBRAS · MÓVIL</Text>
          </View>

          {!isOnline && (
            <View style={styles.offlineNotice}>
              <CloudOff size={15} color={colors.amber} />
              <Text style={styles.offlineNoticeText}>
                Sin conexión. Si ya ingresaste antes en este dispositivo, puedes acceder con tu PIN guardado.
              </Text>
            </View>
          )}

          <View style={styles.card}>
            {error ? (
              <View style={styles.errorBanner}>
                <Text style={styles.errorBannerText}>{error}</Text>
              </View>
            ) : null}

            {/* Email Input */}
            <View style={styles.fieldGroup}>
              <View style={styles.labelRow}>
                <Mail size={15} color={colors.orange} />
                <Text style={styles.label}>Correo Electrónico</Text>
              </View>
              <TextInput
                style={styles.input}
                placeholder="correo@constructora.com"
                placeholderTextColor={colors.textMuted}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                editable={!loading}
              />
            </View>

            {/* PIN Indicator */}
            <View style={styles.fieldGroup}>
              <View style={styles.labelRow}>
                <Key size={15} color={colors.orange} />
                <Text style={styles.label}>PIN de Seguridad (4 dígitos)</Text>
              </View>
              <View style={styles.pinDotsRow}>
                {[0, 1, 2, 3].map((idx) => {
                  const filled = idx < pin.length;
                  return (
                    <View
                      key={idx}
                      style={[styles.pinBox, filled && styles.pinBoxFilled]}
                    >
                      <View
                        style={[styles.pinDot, filled && styles.pinDotFilled]}
                      />
                    </View>
                  );
                })}
              </View>
            </View>

            {/* Numeric Keypad */}
            <View style={styles.keypadGrid}>
              {keys.map((digit) => (
                <TouchableOpacity
                  key={digit}
                  activeOpacity={0.7}
                  disabled={loading}
                  onPress={() => handleDigit(digit)}
                  style={styles.keypadBtn}
                >
                  <Text style={styles.keypadText}>{digit}</Text>
                </TouchableOpacity>
              ))}

              <TouchableOpacity
                activeOpacity={0.7}
                disabled={loading}
                onPress={handleClear}
                style={[styles.keypadBtn, styles.keypadBtnDanger]}
              >
                <Text style={styles.keypadDangerText}>Borrar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.7}
                disabled={loading}
                onPress={() => handleDigit('0')}
                style={styles.keypadBtn}
              >
                <Text style={styles.keypadText}>0</Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.7}
                disabled={loading}
                onPress={handleBackspace}
                style={styles.keypadBtn}
              >
                <Delete size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            {/* Submit Button */}
            <TouchableOpacity
              activeOpacity={0.85}
              disabled={loading}
              onPress={handleSubmit}
              style={[styles.submitBtn, loading && { opacity: 0.7 }]}
            >
              {loading ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <>
                  <Text style={styles.submitBtnText}>Ingresar al Cronograma</Text>
                  <ArrowRight size={18} color={colors.white} />
                </>
              )}
            </TouchableOpacity>
          </View>

          <Text style={styles.footerHint}>
            Conectado a la misma base de datos de HABITECH SAS con copia local automática.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bgPrimary,
  },
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: spacing.xl,
    gap: spacing.lg,
  },
  brandBlock: {
    alignItems: 'center',
    gap: 10,
  },
  logoWrap: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xl,
    paddingHorizontal: 24,
    paddingVertical: 14,
  },
  logo: {
    width: 140,
    height: 76,
  },
  subtitle: {
    color: colors.orange,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  offlineNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.amberSoft,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
    borderRadius: radius.md,
    padding: spacing.md,
  },
  offlineNoticeText: {
    color: colors.amber,
    fontSize: 12,
    flex: 1,
    lineHeight: 17,
  },
  card: {
    backgroundColor: colors.bgSecondary,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    gap: spacing.lg,
  },
  errorBanner: {
    backgroundColor: colors.redSoft,
    borderWidth: 1,
    borderColor: 'rgba(244, 63, 94, 0.35)',
    borderRadius: radius.md,
    padding: spacing.md,
  },
  errorBannerText: {
    color: '#fda4af',
    fontSize: 13,
    textAlign: 'center',
  },
  fieldGroup: {
    gap: 8,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  label: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  input: {
    backgroundColor: 'rgba(0,0,0,0.3)',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.textPrimary,
    fontSize: 15,
  },
  pinDotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 14,
    marginTop: 4,
  },
  pinBox: {
    width: 52,
    height: 52,
    borderRadius: radius.md,
    backgroundColor: 'rgba(0,0,0,0.3)',
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinBoxFilled: {
    borderColor: colors.orange,
    backgroundColor: colors.orangeSoft,
  },
  pinDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: 'rgba(255,255,255,0.15)',
  },
  pinDotFilled: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: colors.orange,
  },
  keypadGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
  },
  keypadBtn: {
    width: '31%',
    height: 50,
    borderRadius: radius.md,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keypadBtnDanger: {
    backgroundColor: 'rgba(244, 63, 94, 0.08)',
    borderColor: 'rgba(244, 63, 94, 0.25)',
  },
  keypadText: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '700',
  },
  keypadDangerText: {
    color: '#fda4af',
    fontSize: 13,
    fontWeight: '700',
  },
  submitBtn: {
    backgroundColor: colors.orange,
    borderRadius: radius.md,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginTop: 4,
  },
  submitBtnText: {
    color: colors.white,
    fontSize: 16,
    fontWeight: '700',
  },
  footerHint: {
    color: colors.textMuted,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
  },
});
