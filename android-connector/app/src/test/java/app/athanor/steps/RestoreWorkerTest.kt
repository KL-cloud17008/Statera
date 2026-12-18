package app.athanor.steps

import android.content.Context
import androidx.work.Configuration
import androidx.work.ListenableWorker.Result
import androidx.work.NetworkType
import androidx.work.WorkManager
import androidx.work.testing.SynchronousExecutor
import androidx.work.testing.TestListenableWorkerBuilder
import androidx.work.testing.WorkManagerTestInitHelper
import androidx.work.workDataOf
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class RestoreWorkerTest {
    private val context get() = RuntimeEnvironment.getApplication()

    @Before fun initWorkManager() {
        val config = Configuration.Builder().setExecutor(SynchronousExecutor()).build()
        WorkManagerTestInitHelper.initializeTestWorkManager(context, config)
    }

    @After fun closeWorkManager() = WorkManagerTestInitHelper.closeWorkDatabase()

    private fun restore() {
        val finished = CountDownLatch(1)
        SyncEngine.onSystemEvent(context) { finished.countDown() }
        assertTrue(finished.await(10, TimeUnit.SECONDS))
    }

    @Test fun repairingAnExistingHourlyScheduleKeepsTheOriginalWorker() {
        val wm = WorkManager.getInstance(context)
        fun hourly() = wm.getWorkInfosForUniqueWork("athanor-step-sync").get(5, TimeUnit.SECONDS).single()
        runBlocking { SyncEngine.ensurePeriodicSchedule(context) }
        val original = hourly()
        assertEquals(NetworkType.CONNECTED, original.constraints.requiredNetworkType)
        assertEquals(TimeUnit.HOURS.toMillis(1), original.periodicityInfo?.repeatIntervalMillis)
        assertTrue(original.tags.contains("app.athanor.steps.StepSyncWorker"))
        runBlocking { SyncEngine.ensurePeriodicSchedule(context) }
        assertEquals(original.id, hourly().id)
    }

    @Test fun bootAndUpdateKeepOneNetworkJobAndRetryIfDeviceKeyIsUnavailable() {
        val wm = WorkManager.getInstance(context)
        fun jobs() = wm.getWorkInfosForUniqueWork(SyncEngine.IMMEDIATE_WORK).get(5, TimeUnit.SECONDS)
        restore()
        assertTrue(jobs().isEmpty())
        val prefs = context.getSharedPreferences("athanor_steps_private", Context.MODE_PRIVATE)
        prefs.edit().putString("connection", "unreadable:fixture").commit()
        restore()
        val job = jobs().single()
        assertEquals(NetworkType.CONNECTED, job.constraints.requiredNetworkType)
        restore()
        assertEquals(job.id, jobs().single().id)
        val worker = TestListenableWorkerBuilder<StepSyncWorker>(context)
            .setInputData(workDataOf(SyncEngine.RESTORE to true)).build()
        assertEquals(Result.retry(), runBlocking { worker.doWork() })
        assertEquals("unreadable:fixture", prefs.getString("connection", null))
        assertEquals(job.id, jobs().single().id)
    }
}
