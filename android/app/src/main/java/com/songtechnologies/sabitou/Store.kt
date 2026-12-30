package com.songtechnologies.sabitou

import android.content.Context
import android.security.keystore.*
import android.util.Base64
import com.songtechnologies.sabitou.data.*
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.security.KeyStore
import javax.crypto.*
import javax.crypto.spec.GCMParameterSpec

/** Tokens are encrypted with a Keystore key. */
class SecureStore(context: Context) : TokenStore {
    private val prefs = context.getSharedPreferences("session", Context.MODE_PRIVATE)
    override val deviceId: String = prefs.getString("device", null)
        ?: java.util.UUID.randomUUID().toString().also { prefs.edit().putString("device", it).apply() }

    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey("tokens", null) as SecretKey?)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder("tokens", KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
        }.generateKey()
    }

    override var session: Session?
        get() = runCatching {
            val (iv, data) = prefs.getString("tokens", null)!!.split(":").map { Base64.decode(it, Base64.NO_WRAP) }
            val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, iv)) }
            Json.decodeFromString<Session>(String(cipher.doFinal(data)))
        }.getOrNull()
        set(value) {
            if (value == null) { prefs.edit().remove("tokens").apply(); return }
            val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, key()) }
            val data = cipher.doFinal(Json.encodeToString(value).toByteArray())
            val text = listOf(cipher.iv, data).joinToString(":") { Base64.encodeToString(it, Base64.NO_WRAP) }
            prefs.edit().putString("tokens", text).apply()
        }
}
