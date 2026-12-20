package app.athanor.steps

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.security.KeyStore
import java.time.Instant
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

data class Connection(val token: String, val timezone: String, val startedOn: String, val timezoneAccepted: Boolean) {
    override fun toString() = "Connection(redacted)"
}

class PairingUnavailable : IllegalStateException("Saved pairing unavailable. Unlock the phone and retry. Your pairing is still stored.")

private fun existingKey(): SecretKey? {
    val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    return store.getKey("athanor_step_token", null) as? SecretKey
}

class PrivateStore(context: Context, private val loadKey: () -> SecretKey? = ::existingKey) {
    private val prefs = context.getSharedPreferences("athanor_steps_private", Context.MODE_PRIVATE)
    val hasPairing get() = prefs.contains("connection")
    val paused get() = prefs.getBoolean("paused", false)

    private fun keyForSave(): SecretKey {
        loadKey()?.let { return it }
        if (hasPairing) throw PairingUnavailable()
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder("athanor_step_token", KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build())
        }.generateKey()
    }
    @Synchronized fun read(): Connection? {
        val encrypted = prefs.getString("connection", null) ?: return null
        return try {
            val parts = encrypted.split(":")
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, loadKey() ?: throw PairingUnavailable(), GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)))
            val json = JSONObject(String(cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)), Charsets.UTF_8))
            Connection(json.getString("token"), json.getString("timezone"), json.getString("startedOn"), json.getBoolean("timezoneAccepted"))
        } catch (_: Exception) {
            // Boot and package replacement can run before the Keystore is ready.
            // A failed read must never erase or replace the v1.1.1 encrypted token.
            throw PairingUnavailable()
        }
    }
    @Synchronized fun save(connection: Connection) {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, keyForSave())
        val json = JSONObject().put("token", connection.token).put("timezone", connection.timezone).put("startedOn", connection.startedOn).put("timezoneAccepted", connection.timezoneAccepted)
        val encrypted = Base64.encodeToString(cipher.iv, Base64.NO_WRAP) + ":" + Base64.encodeToString(cipher.doFinal(json.toString().toByteArray(Charsets.UTF_8)), Base64.NO_WRAP)
        check(prefs.edit().putString("connection", encrypted).commit()) { "Could not store the device key. Please retry." }
    }
    @Synchronized fun clear() {
        check(
            prefs.edit()
                .remove("connection")
                .remove("lastSuccess")
                .remove("lastSyncTrigger")
                .remove("lastSyncedDate")
                .remove("lastSyncedSteps")
                .remove("lastUploadSkipped")
                .remove("lastBackgroundSavedAt")
                .remove("lastBackgroundSavedTrigger")
                .remove("lastBackgroundDate")
                .remove("lastBackgroundSteps")
                .remove("lastBackgroundSkippedAt")
                .remove("lastBackgroundSkippedTrigger")
                .remove("lastError")
                .remove("paused")
                .commit()
        )
    }

    fun pauseUploads(message: String) {
        prefs.edit().putBoolean("paused", true).putString("status", message).putString("lastError", message).apply()
    }

    fun recordUpload(now: Instant, sent: JSONArray, results: JSONArray, trigger: SyncTrigger = SyncTrigger.MANUAL) {
        // The API replies once per day in request order. Never label a skipped
        // Samsung total as saved, or advance the clock on a partial response.
        val invalid = "Incomplete upload confirmation. Retry safely."
        check(sent.length() > 0 && sent.length() == results.length()) { invalid }
        var latest: JSONObject? = null
        var manual = 0
        var stale = 0
        for (i in 0 until results.length()) {
            val result = results.getJSONObject(i)
            val day = sent.getJSONObject(i)
            check(result.getString("date") == day.getString("date")) { invalid }
            when (result.getString("status")) {
                "saved" -> {
                    check(result.getInt("steps") == day.getInt("steps")) { invalid }
                    if (latest == null || result.getString("date") > latest.getString("date")) latest = result
                }
                "manual-entry-kept" -> manual++
                "stale" -> stale++
                else -> error(invalid)
            }
        }
        val message = buildString {
            append(if (latest != null) "Samsung Health totals saved." else "No totals changed.")
            if (manual > 0) append(" Manual entries kept: $manual.")
            if (stale > 0) append(" Outdated readings skipped: $stale.")
        }
        val at = now.toString()
        val date = latest?.getString("date")
        val steps = latest?.getInt("steps")?.toString()
        prefs.edit().apply {
            putString("lastSuccess", at)
            putString("lastSyncTrigger", trigger.id)
            putString("lastSyncedDate", date)
            putString("lastSyncedSteps", steps)
            putBoolean("lastUploadSkipped", latest == null)
            // A confirmed but skipped batch proves the worker ran, not that it saved a total.
            if (trigger.background) {
                if (latest != null) {
                    putString("lastBackgroundSavedAt", at)
                    putString("lastBackgroundSavedTrigger", trigger.id)
                    putString("lastBackgroundDate", date)
                    putString("lastBackgroundSteps", steps)
                    remove("lastBackgroundSkippedAt")
                    remove("lastBackgroundSkippedTrigger")
                } else {
                    putString("lastBackgroundSkippedAt", at)
                    putString("lastBackgroundSkippedTrigger", trigger.id)
                }
            }
            remove("lastError")
            remove("paused")
            putString("status", message)
        }.apply()
    }
    var status: String
        get() = prefs.getString("status", "Pair with Athanor to begin.")!!
        set(value) { prefs.edit().putString("status", value).apply() }
    val lastSuccess: String?
        get() = prefs.getString("lastSuccess", null)
    private fun trigger(key: String): SyncTrigger? {
        val id = prefs.getString(key, null)
        return SyncTrigger.entries.firstOrNull { it.id == id }
    }
    val lastSyncTrigger: SyncTrigger?
        get() = trigger("lastSyncTrigger")
    val lastBackgroundSavedAt: String?
        get() = prefs.getString("lastBackgroundSavedAt", null)
    val lastBackgroundSavedTrigger: SyncTrigger?
        get() = trigger("lastBackgroundSavedTrigger")
    val lastBackgroundDate: String?
        get() = prefs.getString("lastBackgroundDate", null)
    val lastBackgroundSteps: Int?
        get() = prefs.getString("lastBackgroundSteps", null)?.toIntOrNull()
    val lastBackgroundSkippedAt: String?
        get() = prefs.getString("lastBackgroundSkippedAt", null)
    val lastBackgroundSkippedTrigger: SyncTrigger?
        get() = trigger("lastBackgroundSkippedTrigger")
    val lastSyncedDate: String?
        get() = prefs.getString("lastSyncedDate", null)
    val lastSyncedSteps: Int?
        get() = prefs.getString("lastSyncedSteps", null)?.toIntOrNull()
    val lastUploadSkipped: Boolean
        get() = prefs.getBoolean("lastUploadSkipped", false)
    var lastError: String?
        get() = prefs.getString("lastError", null)
        set(value) { prefs.edit().putString("lastError", value).apply() }
}
