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
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject
import java.time.Duration
import java.time.Instant
import java.util.concurrent.TimeUnit

// Persist stable identifiers so an upgrade or minification cannot relabel an old receipt.
enum class SyncTrigger(val id: String, val background: Boolean = false, val onlyIfStale: Boolean = false) {
    MANUAL("manual"),
    SETUP("setup"),
    APP_OPEN("open", onlyIfStale = true),
    PERIODIC("periodic", background = true),
    RESTORE("restore", background = true, onlyIfStale = true)
}

object SyncEngine {
    const val WORK = "athanor-step-sync"
    internal const val IMMEDIATE_WORK = "athanor-step-sync-immediate"
    internal const val RESTORE = "restore-schedule"
    const val FOREGROUND_STALE_MINUTES = 30L
    private val mutex = Mutex()
    private val appScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    fun shouldTriggerForegroundSync(lastSuccessIso: String?, now: Instant = Instant.now()): Boolean {
        if (lastSuccessIso.isNullOrBlank()) return true
        return try {
            val previous = Instant.parse(lastSuccessIso)
            previous > now || Duration.between(previous, now).toMinutes() >= FOREGROUND_STALE_MINUTES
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

    suspend fun configure(context: Context): Boolean {
        val store = PrivateStore(context)
        if (store.paused || store.read()?.timezoneAccepted != true) {
            cancel(context)
            return false
        }
        val health = HealthSteps(context)
        check(health.available()) { "Health Connect is unavailable. Check setup and retry." }
        val permissions = health.permissions()
        if (!health.supportsBackground() || !permissions.containsAll(health.requestedPermissions())) {
            cancel(context)
            return false
        }
        ensurePeriodicSchedule(context)
        return true
    }

    internal suspend fun ensurePeriodicSchedule(context: Context) {
        val constraints = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
        val work = PeriodicWorkRequestBuilder<StepSyncWorker>(1, TimeUnit.HOURS, 15, TimeUnit.MINUTES)
            .setConstraints(constraints)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.MINUTES)
            .build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.KEEP, work).await()
    }

    /** Reconfigures periodic WorkManager schedule after device reboot or APK upgrade, plus catch-up if stale. */
    fun onSystemEvent(context: Context, onComplete: (() -> Unit)? = null) {
        val appContext = context.applicationContext
        appScope.launch {
            try {
                // Finish the broadcast only after enqueue. Keystore and Health Connect
                // access belong in the retryable worker, especially during boot.
                withTimeoutOrNull(8_000) {
                    if (!PrivateStore(appContext).hasPairing) return@withTimeoutOrNull
                    val immediate = OneTimeWorkRequestBuilder<StepSyncWorker>()
                        .setInputData(workDataOf(RESTORE to true))
                        .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                        .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.MINUTES)
                        .build()
                    WorkManager.getInstance(appContext)
                        .enqueueUniqueWork(IMMEDIATE_WORK, ExistingWorkPolicy.KEEP, immediate).await()
                }
            } catch (error: CancellationException) {
                throw error
            } catch (_: Exception) {
                // Safe no-op in uninitialized test/boot states; next app open or WorkManager tick retries.
            } finally {
                onComplete?.invoke()
            }
        }
    }

    /** Repair the schedule and catch up on launch, even without background access. */
    fun onAppOpen(context: Context, onSynced: (() -> Unit)? = null) {
        val appContext = context.applicationContext
        appScope.launch {
            try {
                configure(appContext)
            } catch (error: CancellationException) {
                throw error
            } catch (_: Exception) {
                // WorkManager failure must not prevent a foreground read.
            }
            try {
                sync(appContext, SyncTrigger.APP_OPEN)
            } catch (error: CancellationException) {
                throw error
            } catch (_: Exception) {
                // The next scheduled upload or app open can retry.
            } finally {
                onSynced?.invoke()
            }
        }
    }

    suspend fun sync(context: Context, trigger: SyncTrigger) = mutex.withLock {
        val store = PrivateStore(context)
        if (store.paused && trigger != SyncTrigger.MANUAL) return@withLock
        if (trigger.onlyIfStale && !shouldTriggerForegroundSync(store.lastSuccess)) return@withLock
        val connection = store.read() ?: return@withLock
        if (!connection.timezoneAccepted) {
            store.status = "Confirm the time zone before syncing."
            store.lastError = "Time zone confirmation pending."
            return@withLock
        }
        val health = HealthSteps(context)
        check(health.available()) { "Health Connect is unavailable. Check setup and retry." }
        val permissions = health.permissions()
        if (!permissions.contains(HealthSteps.READ_STEPS)) {
            store.status = "Allow steps in Health Connect, then tap Sync now."
            store.lastError = "Missing Health Connect READ_STEPS permission."
            cancel(context)
            return@withLock
        }
        if (trigger.background && (!health.supportsBackground() || !permissions.contains(HealthPermission.PERMISSION_READ_HEALTH_DATA_IN_BACKGROUND))) {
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
            store.recordUpload(Instant.now(), days, result.getJSONArray("results"), trigger)
        } catch (error: ApiFailure) {
            if (error.status in setOf(401, 409)) {
                // A failed HTTP request is not an instruction to delete local credentials.
                val message = if (error.status == 409) "Check your account time zone. If it changed, disconnect and pair again."
                    else "Check the connection in Athanor. If revoked, disconnect this phone and pair again."
                store.pauseUploads(message)
                cancel(context)
            } else {
                store.lastError = "Server returned HTTP ${error.status}. Retry later."
                throw error
            }
        } catch (_: SecurityException) {
            val message = "Health Connect permission changed. Allow steps again."
            store.status = message
            store.lastError = message
            // A foreground read can be interrupted as the browser opens. Keep
            // scheduled work unless a permission check confirms revocation.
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
        val restore = inputData.getBoolean(SyncEngine.RESTORE, false)
        if (!restore || SyncEngine.configure(applicationContext)) {
            SyncEngine.sync(applicationContext, if (restore) SyncTrigger.RESTORE else SyncTrigger.PERIODIC)
        }
        Result.success()
    } catch (error: CancellationException) {
        throw error
    } catch (error: Exception) {
        val store = PrivateStore(applicationContext)
        store.status = if (error is PairingUnavailable) error.message!!
            else "Upload not confirmed. Android will retry."
        store.lastError = store.status
        Result.retry()
    }
}
