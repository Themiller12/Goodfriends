package com.goodfriends

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import android.util.Base64
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.io.ByteArrayOutputStream

/**
 * Réception des contenus partagés depuis d'autres applications (ACTION_SEND / ACTION_SEND_MULTIPLE).
 * Le partage est mémorisé tant que le JavaScript ne l'a pas récupéré, puis un évènement prévient
 * l'application quand elle est déjà ouverte.
 */
class ShareModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

  override fun getName() = NAME

  override fun initialize() {
    super.initialize()
    instance = this
  }

  override fun invalidate() {
    if (instance === this) instance = null
    super.invalidate()
  }

  /** Retourne le partage en attente (puis l'oublie), ou null. */
  @ReactMethod
  fun getPendingShare(promise: Promise) {
    val share = pending
    pending = null
    promise.resolve(share?.let { toMap(it) })
  }

  /** Lit une image partagée, la réduit (1280 px max) et la retourne en JPEG base64. */
  @ReactMethod
  fun readImageBase64(uriString: String, promise: Promise) {
    Thread {
          try {
            val resolver = reactApplicationContext.contentResolver
            val uri = Uri.parse(uriString)
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
            var sample = 1
            while (bounds.outWidth / (sample * 2) >= MAX_IMAGE_DIMENSION &&
                bounds.outHeight / (sample * 2) >= MAX_IMAGE_DIMENSION) {
              sample *= 2
            }
            val options = BitmapFactory.Options().apply { inSampleSize = sample }
            var bitmap =
                resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, options) }
                    ?: throw IllegalStateException("Image illisible")

            val matrix = Matrix()
            val orientation =
                resolver.openInputStream(uri)?.use {
                  ExifInterface(it)
                      .getAttributeInt(
                          ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
                } ?: ExifInterface.ORIENTATION_NORMAL
            when (orientation) {
              ExifInterface.ORIENTATION_ROTATE_90 -> matrix.postRotate(90f)
              ExifInterface.ORIENTATION_ROTATE_180 -> matrix.postRotate(180f)
              ExifInterface.ORIENTATION_ROTATE_270 -> matrix.postRotate(270f)
              ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> matrix.postScale(-1f, 1f)
              ExifInterface.ORIENTATION_FLIP_VERTICAL -> matrix.postScale(1f, -1f)
            }
            val largest = maxOf(bitmap.width, bitmap.height)
            if (largest > MAX_IMAGE_DIMENSION) {
              val ratio = MAX_IMAGE_DIMENSION.toFloat() / largest
              matrix.postScale(ratio, ratio)
            }
            if (!matrix.isIdentity) {
              bitmap = Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true)
            }

            val out = ByteArrayOutputStream()
            bitmap.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, out)
            val result =
                Arguments.createMap().apply {
                  putString("base64", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP))
                  putString("mime", "image/jpeg")
                }
            promise.resolve(result)
          } catch (e: Exception) {
            promise.reject("IMAGE_READ_FAILED", e.message ?: "Image illisible", e)
          }
        }
        .start()
  }

  @ReactMethod fun addListener(eventName: String) {}

  @ReactMethod fun removeListeners(count: Int) {}

  private class SharedFile(val uri: String, val mimeType: String, val name: String, val size: Long)

  private class SharedContent(val text: String?, val files: List<SharedFile>)

  private fun toMap(share: SharedContent): WritableMap {
    val files = Arguments.createArray()
    share.files.forEach { file ->
      files.pushMap(
          Arguments.createMap().apply {
            putString("uri", file.uri)
            putString("mimeType", file.mimeType)
            putString("name", file.name)
            putDouble("size", file.size.toDouble())
          })
    }
    return Arguments.createMap().apply {
      putString("text", share.text)
      putArray("files", files)
    }
  }

  private fun emitReceived() {
    if (!reactApplicationContext.hasActiveReactInstance()) return
    reactApplicationContext
        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
        .emit(EVENT_RECEIVED, null)
  }

  companion object {
    const val NAME = "GoodfriendsShare"
    private const val EVENT_RECEIVED = "GoodfriendsShareReceived"
    private const val MAX_IMAGE_DIMENSION = 1280
    private const val JPEG_QUALITY = 50

    @Volatile private var pending: SharedContent? = null
    @Volatile private var instance: ShareModule? = null

    /** À appeler depuis MainActivity (onCreate et onNewIntent). */
    fun handleIntent(context: Context, intent: Intent?) {
      if (intent == null) return
      if (intent.action != Intent.ACTION_SEND && intent.action != Intent.ACTION_SEND_MULTIPLE) return
      // Réouverture depuis les applications récentes : le partage a déjà été traité
      if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return

      val uris = mutableListOf<Uri>()
      if (intent.action == Intent.ACTION_SEND) {
        streamExtra(intent)?.let { uris.add(it) }
      } else {
        uris.addAll(streamListExtra(intent))
      }
      val text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()?.takeIf { it.isNotBlank() }
      val files =
          uris.map { uri ->
            val resolver = context.contentResolver
            var name: String? = null
            var size = -1L
            try {
              resolver.query(uri, null, null, null, null)?.use { cursor ->
                if (cursor.moveToFirst()) {
                  val nameIndex = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                  val sizeIndex = cursor.getColumnIndex(OpenableColumns.SIZE)
                  if (nameIndex >= 0) name = cursor.getString(nameIndex)
                  if (sizeIndex >= 0 && !cursor.isNull(sizeIndex)) size = cursor.getLong(sizeIndex)
                }
              }
            } catch (_: Exception) {}
            SharedFile(
                uri.toString(),
                resolver.getType(uri) ?: intent.type ?: "application/octet-stream",
                name ?: uri.lastPathSegment ?: "fichier",
                size)
          }
      if (text == null && files.isEmpty()) return

      pending = SharedContent(text, files)
      // L'intent est consommé : une recréation de l'activité ne doit pas le rejouer
      intent.action = null
      instance?.emitReceived()
    }

    @Suppress("DEPRECATION")
    private fun streamExtra(intent: Intent): Uri? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
        } else {
          intent.getParcelableExtra(Intent.EXTRA_STREAM) as? Uri
        }

    @Suppress("DEPRECATION")
    private fun streamListExtra(intent: Intent): List<Uri> =
        (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
              intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)
            } else {
              intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)
            })
            ?: emptyList()
  }
}
