package app.athanor.steps

import org.json.JSONArray
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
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
