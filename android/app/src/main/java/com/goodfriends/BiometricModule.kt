package com.goodfriends

import android.os.Handler
import android.os.Looper
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/** Authentification biométrique (empreinte, reconnaissance faciale) pour le verrouillage de l'application. */
class BiometricModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

  override fun getName() = NAME

  /** "available", "none_enrolled" (matériel présent, rien d'enregistré) ou "unavailable". */
  @ReactMethod
  fun getStatus(promise: Promise) {
    val status =
        when (BiometricManager.from(reactApplicationContext).canAuthenticate(AUTHENTICATORS)) {
          BiometricManager.BIOMETRIC_SUCCESS -> "available"
          BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED -> "none_enrolled"
          else -> "unavailable"
        }
    promise.resolve(status)
  }

  /** Résout "success", "cancelled" (annulation ou bouton secondaire) ou "failed" (erreur, blocage). */
  @ReactMethod
  fun authenticate(title: String, subtitle: String?, cancelLabel: String, promise: Promise) {
    val activity = reactApplicationContext.currentActivity as? FragmentActivity
    if (activity == null) {
      promise.resolve("failed")
      return
    }
    Handler(Looper.getMainLooper()).post {
      var settled = false
      fun settle(result: String) {
        if (settled) return
        settled = true
        promise.resolve(result)
      }
      try {
        val callback =
            object : BiometricPrompt.AuthenticationCallback() {
              override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                settle("success")
              }

              override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                val cancelled =
                    errorCode == BiometricPrompt.ERROR_USER_CANCELED ||
                        errorCode == BiometricPrompt.ERROR_NEGATIVE_BUTTON ||
                        errorCode == BiometricPrompt.ERROR_CANCELED
                settle(if (cancelled) "cancelled" else "failed")
              }
            }
        val prompt =
            BiometricPrompt(activity, ContextCompat.getMainExecutor(activity), callback)
        val info =
            BiometricPrompt.PromptInfo.Builder()
                .setTitle(title)
                .setAllowedAuthenticators(AUTHENTICATORS)
                .setNegativeButtonText(cancelLabel)
                .apply { if (!subtitle.isNullOrEmpty()) setSubtitle(subtitle) }
                .build()
        prompt.authenticate(info)
      } catch (_: Exception) {
        settle("failed")
      }
    }
  }

  companion object {
    const val NAME = "GoodfriendsBiometric"
    private const val AUTHENTICATORS = BiometricManager.Authenticators.BIOMETRIC_WEAK
  }
}
