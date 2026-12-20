package app.athanor.steps

import android.content.Context
import android.content.DialogInterface
import android.os.Looper
import android.util.Base64
import android.view.View
import android.view.ViewGroup
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowAlertDialog
import java.time.Instant
import javax.crypto.Cipher
import javax.crypto.spec.SecretKeySpec

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28, 35])
class UpgradeTest {
    private val context get() = RuntimeEnvironment.getApplication()
    private val prefs get() = context.getSharedPreferences("athanor_steps_private", Context.MODE_PRIVATE)
    private val now = Instant.parse("2026-11-30T12:00:00Z")

    @Test fun decliningDisconnectPreservesTheExistingPairing() {
        prefs.edit().putString("connection", "unreadable:fixture").putString("lastSuccess", now.toString()).commit()
        val before = prefs.all
        Robolectric.buildActivity(StepConnectionActivity::class.java).use { controller ->
            val activity = controller.create().get()
            activity.confirmDisconnect()
            val dialog = ShadowAlertDialog.getLatestAlertDialog()
            assertTrue(dialog.isShowing)
            assertEquals("Disconnect", dialog.getButton(DialogInterface.BUTTON_POSITIVE).text)
            val keep = dialog.getButton(DialogInterface.BUTTON_NEGATIVE)
            assertEquals("Keep paired", keep.text)
            keep.performClick()
            shadowOf(Looper.getMainLooper()).idle()
            assertFalse(dialog.isShowing)
            assertEquals(before, prefs.all)
        }
    }

    @Test fun upgradeDoesNotClaimPreviousReceiptsRanInBackground() {
        prefs.edit().putString("lastSuccess", now.toString())
            .putString("lastSyncedDate", "2026-11-29")
            .putString("lastSyncedSteps", "8243").commit()
        Robolectric.buildActivity(StepConnectionActivity::class.java).use { controller ->
            val activity = controller.create().get()
            val content = activity.findViewById<ViewGroup>(android.R.id.content)
            val texts = shadowOf(content).innerText()
            assertTrue(texts.contains("Source unknown"))
            assertTrue(texts.contains("2026-11-29"))
            assertTrue(texts.contains("Waiting for the first background total"))
            assertFalse(texts.contains("Scheduled ·"))
            val matches = ArrayList<View>()
            content.findViewsWithText(matches, "Training", View.FIND_VIEWS_WITH_TEXT)
            matches.single().performClick()
            val intent = shadowOf(activity).nextStartedActivity
            assertEquals(MainActivity::class.java.name, intent.component?.className)
            assertEquals(AppDestination.HOME + "workout", intent.dataString)
        }
    }

    @Test fun readinessShowsSeparateScheduledAndCatchUpReceipts() {
        val store = PrivateStore(context)
        val overnight = JSONArray("""[{"date":"2026-11-29","steps":8243,"status":"saved"}]""")
        val morning = JSONArray("""[{"date":"2026-11-30","steps":137,"status":"saved"}]""")
        store.recordUpload(now.minusSeconds(3600), overnight, overnight, SyncTrigger.PERIODIC)
        store.recordUpload(now, morning, morning, SyncTrigger.APP_OPEN)
        Robolectric.buildActivity(StepConnectionActivity::class.java).use { controller ->
            val activity = controller.create().get()
            val texts = shadowOf(activity.findViewById<ViewGroup>(android.R.id.content)).innerText()
            assertTrue(texts.contains("Scheduled ·"))
            assertTrue(texts.contains("steps · 2026-11-29"))
            assertTrue(texts.contains("App opened ·"))
            assertTrue(texts.contains("steps · 2026-11-30"))
        }
    }

    @Test fun lockedStepConnectionScreenDoesNotOfferToOverwritePairing() {
        prefs.edit().putString("connection", "unreadable:fixture").commit()
        Robolectric.buildActivity(StepConnectionActivity::class.java).use { controller ->
            val activity = controller.create().start().resume().get()
            val content = activity.findViewById<android.view.ViewGroup>(android.R.id.content)
            val texts = org.robolectric.Shadows.shadowOf(content).innerText()
            assertTrue(texts.contains("Retry saved pairing"))
            assertFalse(texts.contains("Pair with Athanor"))
            assertEquals("unreadable:fixture", prefs.getString("connection", null))
        }
    }

    @Test fun existingPairingSurvivesUnavailableKeystoreAndRecoversWithoutRewriting() {
        // Reproduce the v1.1.1 envelope independently of the current save implementation.
        val fixtureKey = SecretKeySpec(ByteArray(32) { it.toByte() }, "AES")
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, fixtureKey)
        val oldJson = """{"token":"fixture","timezone":"Pacific/Auckland","startedOn":"2026-11-02","timezoneAccepted":true}"""
        val encrypted = Base64.encodeToString(cipher.iv, Base64.NO_WRAP) + ":" +
            Base64.encodeToString(cipher.doFinal(oldJson.toByteArray()), Base64.NO_WRAP)
        prefs.edit().putString("connection", encrypted).putString("lastSuccess", now.toString()).commit()
        val before = prefs.all
        val locked = PrivateStore(context) { null }
        assertThrows(PairingUnavailable::class.java) { locked.read() }
        assertThrows(PairingUnavailable::class.java) { PrivateStore(context) { error("locked") }.read() }
        val original = Connection("fixture", "Pacific/Auckland", "2026-11-02", true)
        assertThrows(PairingUnavailable::class.java) { locked.save(original) }
        val recovered = PrivateStore(context) { fixtureKey }
        assertEquals(original, recovered.read())
        assertEquals(now.toString(), recovered.lastSuccess)
        assertEquals(before, prefs.all)
        assertFalse(original.toString().contains(original.token))
        recovered.pauseUploads("Check connection")
        assertTrue(recovered.paused)
        assertEquals(original, recovered.read())
        assertEquals(now.toString(), recovered.lastSuccess)
        val day = JSONObject().put("date", "2026-11-30").put("steps", 100)
        recovered.recordUpload(now, JSONArray().put(day), JSONArray().put(JSONObject(day.toString()).put("status", "saved")))
        assertFalse(recovered.paused)
        assertEquals(original, recovered.read())
    }

    @Test fun confirmationUsesOnlySavedTotalsAndRejectsIncompleteResponses() {
        val store = PrivateStore(context)
        val days = JSONArray()
        val results = JSONArray()
        for ((i, status) in listOf("saved", "manual-entry-kept", "stale").withIndex()) {
            val date = "2026-11-${28 + i}"
            days.put(JSONObject().put("date", date).put("steps", 1000 + i))
            val result = JSONObject().put("date", date).put("status", status)
            if (status == "saved") result.put("steps", 1000 + i)
            results.put(result)
        }
        store.recordUpload(now, days, results)
        assertEquals("2026-11-28", store.lastSyncedDate)
        assertEquals(1000, store.lastSyncedSteps)
        assertTrue(store.status.contains("Manual entries kept"))
        assertThrows(IllegalStateException::class.java) {
            store.recordUpload(now.plusSeconds(10), days, JSONArray())
        }
        results.getJSONObject(0).put("steps", 8080)
        assertThrows(IllegalStateException::class.java) {
            store.recordUpload(now.plusSeconds(10), days, results)
        }
        assertEquals(now.toString(), store.lastSuccess)
        assertEquals(1000, store.lastSyncedSteps)
        results.getJSONObject(0).put("status", "manual-entry-kept")
        store.recordUpload(now.plusSeconds(20), days, results)
        assertNull(store.lastSyncedSteps)
        assertNull(store.lastSyncedDate)
    }
}
