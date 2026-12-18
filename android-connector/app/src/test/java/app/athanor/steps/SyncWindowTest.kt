package app.athanor.steps

import org.junit.Assert.*
import org.junit.Test
import java.time.*

class SyncWindowTest {
    @Test fun `pairing day is the oldest allowed day`() {
        val days = SyncWindow.days(LocalDate.parse("2026-11-05"), ZoneId.of("America/New_York"), Instant.parse("2026-11-06T17:00:00Z"))
        assertEquals(listOf("2026-11-05", "2026-11-06"), days.map { it.date.toString() })
        assertEquals(Instant.parse("2026-11-06T17:00:00Z"), days.last().end)
    }

    @Test fun `fall daylight saving day spans 25 hours`() {
        val days = SyncWindow.days(LocalDate.parse("2026-10-01"), ZoneId.of("America/New_York"), Instant.parse("2026-11-06T17:00:00Z"))
        assertEquals(7, days.size)
        val day = days.first { it.date.toString() == "2026-11-01" }
        assertEquals(25, Duration.between(day.start, day.end).toHours())
    }

    @Test fun `midnight rollover finalizes full 24h yesterday window in account timezone alongside today`() {
        // 2026-11-30 00:12 NZDT (UTC+13) == 2026-11-29T11:12:00Z
        val zone = ZoneId.of("Pacific/Auckland")
        val now = Instant.parse("2026-11-29T11:12:00Z")
        val days = SyncWindow.days(LocalDate.parse("2026-11-25"), zone, now)
        val yesterday = days.first { it.date == LocalDate.parse("2026-11-29") }
        val today = days.first { it.date == LocalDate.parse("2026-11-30") }
        assertEquals(LocalDate.parse("2026-11-29").atStartOfDay(zone).toInstant(), yesterday.start)
        assertEquals(LocalDate.parse("2026-11-30").atStartOfDay(zone).toInstant(), yesterday.end)
        assertEquals(24, Duration.between(yesterday.start, yesterday.end).toHours())
        assertEquals(now, today.end)
    }

    @Test fun `foreground fallback sync triggers only when missing or at least 30 minutes stale`() {
        val now = Instant.parse("2026-11-30T12:00:00Z")
        assertTrue(SyncEngine.shouldTriggerForegroundSync(null, now))
        assertFalse(SyncEngine.shouldTriggerForegroundSync("2026-11-30T11:40:00Z", now))
        assertTrue(SyncEngine.shouldTriggerForegroundSync("2026-11-30T11:30:00Z", now))
        assertFalse(SyncEngine.shouldTriggerForegroundSync("2026-11-30T11:30:01Z", now))
        assertTrue(SyncEngine.shouldTriggerForegroundSync("invalid", now))
        assertTrue(SyncEngine.shouldTriggerForegroundSync("2026-12-01T12:00:00Z", now))
    }

    @Test fun `future pairing date and midnight have no readable window`() {
        assertTrue(SyncWindow.days(LocalDate.parse("2026-11-07"), ZoneId.of("UTC"), Instant.parse("2026-11-06T17:00:00Z")).isEmpty())
        assertTrue(SyncWindow.days(LocalDate.parse("2026-11-06"), ZoneId.of("UTC"), Instant.parse("2026-11-06T00:00:00Z")).isEmpty())
    }
}
