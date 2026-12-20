package app.athanor.steps

import org.json.JSONArray
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.time.Instant

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class SyncReceiptTest {
    private val now = Instant.parse("2026-12-13T05:15:00Z")
    private val sent get() = JSONArray("""[{"date":"2026-12-12","steps":8243}]""")
    private val saved get() = JSONArray("""[{"date":"2026-12-12","status":"saved","steps":8243}]""")
    private val skipped get() = JSONArray("""[{"date":"2026-12-12","status":"manual-entry-kept"}]""")

    @Test fun `manual setup and app open receipts never substitute for a worker receipt`() {
        val context = RuntimeEnvironment.getApplication()
        val store = PrivateStore(context)
        for (source in listOf(SyncTrigger.MANUAL, SyncTrigger.SETUP, SyncTrigger.APP_OPEN)) {
            store.recordUpload(now, sent, saved, source)
            assertNull(store.lastBackgroundSavedAt)
            assertNull(store.lastBackgroundSkippedAt)
            assertEquals(source, store.lastSyncTrigger)
        }
        store.recordUpload(now.plusSeconds(60), sent, saved, SyncTrigger.PERIODIC)
        store.recordUpload(now.plusSeconds(7200), sent, skipped, SyncTrigger.APP_OPEN)
        store.recordUpload(now.plusSeconds(7300), sent, saved, SyncTrigger.MANUAL)
        val reopened = PrivateStore(context)
        assertEquals(now.plusSeconds(7300).toString(), reopened.lastSuccess)
        assertEquals(SyncTrigger.MANUAL, reopened.lastSyncTrigger)
        assertEquals(now.plusSeconds(60).toString(), reopened.lastBackgroundSavedAt)
        assertEquals(SyncTrigger.PERIODIC, reopened.lastBackgroundSavedTrigger)
        assertEquals("2026-12-12", reopened.lastBackgroundDate)
        assertEquals(8243, reopened.lastBackgroundSteps)
        assertNull(reopened.lastBackgroundSkippedAt)
    }

    @Test fun `a skipped or invalid background upload cannot replace a saved total`() {
        val store = PrivateStore(RuntimeEnvironment.getApplication())
        store.recordUpload(now, sent, skipped, SyncTrigger.PERIODIC)
        assertNull(store.lastBackgroundSavedAt)
        assertNull(store.lastBackgroundSteps)
        assertEquals(now.toString(), store.lastBackgroundSkippedAt)
        store.recordUpload(now.plusSeconds(3600), sent, saved, SyncTrigger.RESTORE)
        assertNull(store.lastBackgroundSkippedAt)
        assertNull(store.lastBackgroundSkippedTrigger)
        store.recordUpload(now.plusSeconds(7200), sent, skipped, SyncTrigger.PERIODIC)
        assertThrows(IllegalStateException::class.java) {
            store.recordUpload(now.plusSeconds(10800), sent, JSONArray(), SyncTrigger.PERIODIC)
        }
        assertEquals(now.plusSeconds(3600).toString(), store.lastBackgroundSavedAt)
        assertEquals(SyncTrigger.RESTORE, store.lastBackgroundSavedTrigger)
        assertEquals(8243, store.lastBackgroundSteps)
        assertEquals(now.plusSeconds(7200).toString(), store.lastBackgroundSkippedAt)
        assertEquals(SyncTrigger.PERIODIC, store.lastBackgroundSkippedTrigger)
        assertEquals(store.lastBackgroundSkippedAt, store.lastSuccess)
    }

    @Test fun `disconnect clears worker receipts before another pairing`() {
        val store = PrivateStore(RuntimeEnvironment.getApplication())
        store.recordUpload(now, sent, saved, SyncTrigger.PERIODIC)
        store.recordUpload(now.plusSeconds(3600), sent, skipped, SyncTrigger.RESTORE)
        store.clear()
        assertNull(store.lastSyncTrigger)
        assertNull(store.lastSuccess)
        assertNull(store.lastBackgroundSavedAt)
        assertNull(store.lastBackgroundSavedTrigger)
        assertNull(store.lastBackgroundDate)
        assertNull(store.lastBackgroundSteps)
        assertNull(store.lastBackgroundSkippedAt)
        assertNull(store.lastBackgroundSkippedTrigger)
    }

    @Test fun `the card shows the latest saved date when today was manually corrected`() {
        val store = PrivateStore(RuntimeEnvironment.getApplication())
        val results = JSONArray("""[
            {"date":"2026-12-11","status":"saved","steps":6100},
            {"date":"2026-12-12","status":"saved","steps":8243},
            {"date":"2026-12-13","status":"manual-entry-kept"}
        ]""")
        val sent = JSONArray("""[
            {"date":"2026-12-11","steps":6100},
            {"date":"2026-12-12","steps":8243},
            {"date":"2026-12-13","steps":9137}
        ]""")
        repeat(2) { store.recordUpload(now, sent, results) }
        assertEquals("2026-12-12", store.lastSyncedDate)
        assertEquals(8243, store.lastSyncedSteps)
        assertTrue(!store.lastUploadSkipped)
        assertTrue(store.status.contains("Manual entries kept: 1"))
    }

    @Test fun `a confirmed upload with only skipped dates reports no saved total`() {
        val store = PrivateStore(RuntimeEnvironment.getApplication())
        val previous = JSONArray("""[{"date":"2026-12-11","status":"saved","steps":6100}]""")
        store.recordUpload(now.minusSeconds(3600), previous, previous)
        val sent = JSONArray("""[
            {"date":"2026-12-12","steps":8243},
            {"date":"2026-12-13","steps":9137}
        ]""")
        val results = JSONArray("""[
            {"date":"2026-12-12","status":"manual-entry-kept"},
            {"date":"2026-12-13","status":"stale"}
        ]""")
        store.recordUpload(now, sent, results)
        assertEquals(now.toString(), store.lastSuccess)
        assertNull(store.lastSyncedDate)
        assertNull(store.lastSyncedSteps)
        assertTrue(store.lastUploadSkipped)
        assertTrue(store.status.contains("No totals changed"))
        assertTrue(store.status.contains("Outdated readings skipped: 1"))
    }
}
