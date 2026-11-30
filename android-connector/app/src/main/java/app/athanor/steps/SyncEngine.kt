package app.athanor.steps

import android.content.Context
import android.os.PowerManager
import androidx.health.connect.client.permission.HealthPermission
import androidx.work.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.time.Duration
import java.time.Instant
import java.util.concurrent.TimeUnit

object SyncEngine {
    const val WORK = "athanor-step-sync"
    private const val IMMEDIATE_WORK = "athanor-step-sync-immediate"
    const val FOREGROUND_STALE_MINUTES = 30L
    private val mutex = Mutex()
    private val appScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    fun shouldTriggerForegroundSync(lastSuccessIso: String?, now: Instant = Instant.now()): Boolean {
        if (lastSuccessIso.isNullOrBlank()) return true
        return try {
            val previous = Instant.parse(lastSuccessIso)
            Duration.between(previous, now).toMinutes() >= FOREGROUND_STALE_MINUTES
        } catch (_: Exception) {
            true
        }
    }

    fun isBatteryUnrestricted(context: Context): Boolean {
        val power = context.getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return false
        return power.isIgnoringBatteryOptimizations(context.packageName)
    }

    fun cancel(context: Context) {
        runCatching {
            val wm = WorkManager.getInstance(context)
            wm.cancelUniqueWork(WORK)
            wm.cancelUniqueWork(IMMEDIATE_WORK)
        }
    }

    suspend fun configure(context: Context) {
        val store = PrivateStore(context)
        val connection = store.read()
        val health = HealthSteps(context)
        val permissions = health.permissions()
        if (connection?.timezoneAccepted != true || !health.supportsBackground() || !permissions.containsAll(health.requestedPermissions())) {
            cancel(context)
            return
        }
        val constraints = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
        val work = PeriodicWorkRequestBuilder<StepSyncWorker>(1, TimeUnit.HOURS, 15, TimeUnit.MINUTES)
            .setConstraints(constraints)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.MINUTES)
            .build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.KEEP, work)
    }

    /** Reconfigures periodic WorkManager schedule after device reboot or APK upgrade, plus catch-up if stale. */
    fun onSystemEvent(context: Context, onComplete: (() -> Unit)? = null) {
        val appContext = context.applicationContext
        appScope.launch {
            try {
                configure(appContext)
                val store = PrivateStore(appContext)
                val connection = store.read()
                val health = HealthSteps(appContext)
                if (
                    connection?.timezoneAccepted == true &&
                    health.supportsBackground() &&
                    health.permissions().containsAll(health.requestedPermissions()) &&
                    shouldTriggerForegroundSync(store.lastSuccess)
                ) {
                    val immediate = OneTimeWorkRequestBuilder<StepSyncWorker>()
                        .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                        .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.MINUTES)
                        .build()
                    WorkManager.getInstance(appContext)
                        .enqueueUniqueWork(IMMEDIATE_WORK, ExistingWorkPolicy.KEEP, immediate)
                }
            } catch (_: Throwable) {
                // Safe no-op in uninitialized test/boot states; next app open or WorkManager tick retries.
            } finally {
                onComplete?.invoke()
            }
        }
    }

    /** Lightweight non-blocking self-heal + >30m foreground fallback whenever the user opens Athanor. */
    fun onAppOpen(context: Context, onSynced: (() -> Unit)? = null) {
        val appContext = context.applicationContext
        appScope.launch {
            try {
                configure(appContext)
                val store = PrivateStore(appContext)
                val connection = store.read()
                if (connection?.timezoneAccepted == true && shouldTriggerForegroundSync(store.lastSuccess)) {
                    val health = HealthSteps(appContext)
                    if (health.permissions().contains(HealthSteps.READ_STEPS)) {
                        sync(appContext, background = false)
                        onSynced?.invoke()
                    }
                }
            } catch (_: Throwable) {
                // Never block or crash app launch on background catch-up failure.
            }
        }
    }

    suspend fun sync(context: Context, background: Boolean = false) = mutex.withLock {
        val store = PrivateStore(context)
        val connection = store.read() ?: return@withLock
        if (!connection.timezoneAccepted) {
            store.status = "Confirm the time zone before syncing."
            store.lastError = "Time zone confirmation pending."
            return@withLock
        }
        val health = HealthSteps(context)
        val permissions = health.permissions()
        if (!permissions.contains(HealthSteps.READ_STEPS)) {
            store.status = "Allow steps in Health Connect, then tap Sync now."
            store.lastError = "Missing Health Connect READ_STEPS permission."
            cancel(context)
            return@withLock
        }
        if (background && (!health.supportsBackground() || !permissions.contains(HealthPermission.PERMISSION_READ_HEALTH_DATA_IN_BACKGROUND))) {
            store.status = "Allow background reading for automatic uploads. Sync now still works when this app is open."
            store.lastError = "Missing Health Connect background-read permission."
            cancel(context)
            return@withLock
        }
        try {
            val now = Instant.now()
            val days = health.totals(connection, now)
            if (days.length() == 0) {
                store.status = "No Samsung Health steps available yet. Open Samsung Health and check its Health Connect steps permission."
                store.lastError = "Samsung Health returned 0 step records in the sync window."
                return@withLock
            }
            if (store.read()?.token != connection.token) return@withLock
            val result = withContext(Dispatchers.IO) {
                SyncApi.request(
                    "/api/health-connect/steps",
                    JSONObject()
                        .put("version", 1)
                        .put("source", "samsung-health")
                        .put("timezone", connection.timezone)
                        .put("days", days),
                    connection.token
                )
            }
            if (store.read()?.token != connection.token) return@withLock
            val results = result.getJSONArray("results")
            val kept = (0 until results.length()).count { results.getJSONObject(it).optString("status") == "manual-entry-kept" }
            val latestDay = days.getJSONObject(days.length() - 1)
            store.lastSuccess = now.toString()
            store.lastSyncedDate = latestDay.optString("date", null)
            store.lastSyncedSteps = latestDay.optInt("steps", -1).takeIf { it >= 0 }
            store.lastError = null
            store.status = if (kept > 0) "Upload confirmed. $kept manually entered day(s) kept." else "Samsung Health totals uploaded."
        } catch (error: ApiFailure) {
            if (error.status in setOf(401, 409)) {
                store.clear()
                cancel(context)
                val message = error.message ?: "Pair again in Athanor."
                store.status = message
                store.lastError = message
            } else {
                store.lastError = error.message ?: "Server returned HTTP ${error.status}."
                throw error
            }
        } catch (_: SecurityException) {
            val message = "Health Connect permission changed. Allow steps again."
            store.status = message
            store.lastError = message
            cancel(context)
        }
    }

    suspend fun disconnect(context: Context) = mutex.withLock {
        val store = PrivateStore(context)
        val token = store.read()?.token
        store.clear()
        cancel(context)
        store.status = "Disconnected. Saved Athanor totals are unchanged."
        if (token != null) {
            try {
                withContext(Dispatchers.IO) { SyncApi.request("/api/health-connect/steps", token = token, method = "DELETE") }
            } catch (error: CancellationException) {
                throw error
            } catch (_: Exception) {
                store.status = "Phone stopped syncing. Disconnect on the Athanor website too, to revoke its server key."
            }
        }
    }
}

class StepSyncWorker(context: Context, parameters: WorkerParameters) : CoroutineWorker(context, parameters) {
    override suspend fun doWork(): Result = try {
        SyncEngine.sync(applicationContext, background = true)
        Result.success()
    } catch (error: CancellationException) {
        throw error
    } catch (error: Exception) {
        val store = PrivateStore(applicationContext)
        store.status = "Upload not confirmed. Android will retry when connected."
        store.lastError = error.message ?: "Network or server retry scheduled."
        Result.retry()
    }
}
