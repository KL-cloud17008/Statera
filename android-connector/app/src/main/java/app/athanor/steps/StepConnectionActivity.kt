package app.athanor.steps

import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.text.InputFilter
import android.text.InputType
import android.view.View
import android.widget.*
import androidx.activity.ComponentActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.lifecycle.lifecycleScope
import androidx.work.WorkInfo
import androidx.work.WorkManager
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.text.NumberFormat
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

class StepConnectionActivity : ComponentActivity() {
    private lateinit var body: LinearLayout
    private var busy = false
    private var codeInput: EditText? = null
    private var codeDraft = ""
    private var grantedPermissions: Set<String> = emptySet()
    private var workerSummary: String = "Checking schedule…"
    private var scheduled = false
    private val store get() = PrivateStore(this)

    private val permissions = registerForActivityResult(PermissionController.createRequestPermissionResultContract()) {
        operate {
            val current = HealthSteps(this).permissions()
            grantedPermissions = current
            store.status = when {
                !current.contains(HealthSteps.READ_STEPS) -> "Steps permission is needed to sync."
                HealthSteps(this).supportsBackground() && !current.contains(HealthPermission.PERMISSION_READ_HEALTH_DATA_IN_BACKGROUND) ->
                    "Steps allowed. Allow background reading for automatic hourly uploads."
                !HealthSteps(this).supportsBackground() -> "Steps allowed. Open Step connection to sync on this phone."
                else -> "Steps and background reading allowed."
            }
            if (store.read()?.timezoneAccepted == true && current.contains(HealthSteps.READ_STEPS)) {
                SyncEngine.sync(this, background = false)
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        codeDraft = savedInstanceState?.getString("codeDraft") ?: ""
        runCatching {
            WorkManager.getInstance(this).getWorkInfosForUniqueWorkLiveData(SyncEngine.WORK).observe(this) { infos ->
                val active = infos.firstOrNull { !it.state.isFinished }
                scheduled = active != null
                workerSummary = formatWorkerState(active ?: infos.firstOrNull())
                if (!busy) render()
            }
        }
        render()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        outState.putString("codeDraft", codeInput?.text?.toString() ?: codeDraft)
        super.onSaveInstanceState(outState)
    }

    override fun onResume() {
        super.onResume()
        refreshReadinessAndMaybeSync()
    }

    private fun refreshReadinessAndMaybeSync() {
        lifecycleScope.launch {
            try {
                val health = HealthSteps(this@StepConnectionActivity)
                grantedPermissions = health.permissions()
            } catch (error: CancellationException) {
                throw error
            } catch (_: Exception) {
                store.status = "Open Health Connect and check steps permissions."
            }
            if (busy) return@launch
            render()
            SyncEngine.onAppOpen(applicationContext) {
                runOnUiThread { if (!isDestroyed && !busy) render() }
            }
        }
    }

    private fun formatWorkerState(info: WorkInfo?): String {
        if (info == null) return "Not scheduled (pair and allow background reading)"
        return when (info.state) {
            WorkInfo.State.RUNNING -> "Running background upload now"
            WorkInfo.State.ENQUEUED -> {
                val nextMs = info.nextScheduleTimeMillis
                if (nextMs in 1 until Long.MAX_VALUE) {
                    val timeLabel = DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT)
                        .withZone(ZoneId.systemDefault())
                        .format(Instant.ofEpochMilli(nextMs))
                    "Scheduled hourly · next window ~$timeLabel"
                } else {
                    "Scheduled hourly (waiting for window)"
                }
            }
            WorkInfo.State.BLOCKED -> "Waiting for network connection"
            WorkInfo.State.CANCELLED -> "Paused (grant permissions to resume)"
            WorkInfo.State.SUCCEEDED -> "Completed · no active schedule"
            WorkInfo.State.FAILED -> "Stopped · tap Sync now to reset"
        }
    }

    private fun openAppBatterySettings() {
        val appDetails = Intent(
            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.fromParts("package", packageName, null)
        )
        val batteryList = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
        try {
            startActivity(appDetails)
        } catch (_: Exception) {
            try {
                startActivity(batteryList)
            } catch (_: Exception) {
                store.status = "Open Android Settings → Apps → Athanor → Battery → Unrestricted."
                render()
            }
        }
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

    private fun text(
        value: String,
        size: Float = 16f,
        bold: Boolean = false,
        color: Int = Color.rgb(40, 55, 49),
        parent: LinearLayout = body,
        bottomDp: Int = 12
    ): TextView {
        return TextView(this).apply {
            text = value
            textSize = size
            setTextColor(color)
            setLineSpacing(dp(4).toFloat(), 1f)
            if (bold) setTypeface(typeface, Typeface.BOLD)
            layoutParams = LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(bottomDp) }
            parent.addView(this)
        }
    }

    private fun rule(parent: LinearLayout = body, spacingDp: Int = 20) {
        parent.addView(View(this).apply {
            setBackgroundColor(Color.rgb(211, 213, 204))
            layoutParams = LinearLayout.LayoutParams(-1, dp(1)).apply {
                topMargin = dp(spacingDp - 4)
                bottomMargin = dp(spacingDp)
            }
        })
    }

    private fun button(label: String, parent: LinearLayout = body, action: () -> Unit) {
        parent.addView(Button(this).apply {
            text = label
            isAllCaps = false
            textSize = 16f
            minHeight = dp(52)
            isEnabled = !busy
            setOnClickListener { action() }
            layoutParams = LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(8) }
        })
    }

    private fun readinessRow(parent: LinearLayout, label: String, value: String, ok: Boolean) {
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(10) }
        }
        TextView(this).apply {
            text = label.uppercase()
            textSize = 11f
            setTypeface(typeface, Typeface.BOLD)
            setTextColor(Color.rgb(104, 114, 108))
            row.addView(this)
        }
        TextView(this).apply {
            text = (if (ok) "● " else "○ ") + value
            textSize = 14.5f
            setTextColor(if (ok) Color.rgb(40, 55, 49) else Color.rgb(154, 72, 42))
            row.addView(this)
        }
        parent.addView(row)
    }

    private fun open(url: String) {
        try {
            val intent = if (url.startsWith(SyncApi.ORIGIN + "/")) {
                Intent(this, MainActivity::class.java).setData(Uri.parse(url))
            } else {
                Intent(Intent.ACTION_VIEW, Uri.parse(url))
            }
            startActivity(intent)
        } catch (_: Exception) {
            store.status = "Open $url in your browser."
            render()
        }
    }

    private fun render() {
        codeDraft = codeInput?.text?.toString() ?: codeDraft
        codeInput = null
        val scroll = ScrollView(this).apply {
            setBackgroundColor(Color.rgb(247, 245, 238))
            isFillViewport = true
        }
        body = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(24), dp(24), dp(24), dp(32))
        }
        scroll.addView(body)
        ViewCompat.setOnApplyWindowInsetsListener(scroll) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
        setContentView(scroll)

        button("Open Athanor") { open(SyncApi.ORIGIN + "/") }
        text("ATHANOR / STEP CONNECTION", 13f, true)
        text("Your daily movement,\nautomatically recorded.", 28f, true)
        text("Samsung Health → Health Connect → Athanor", 14f, color = Color.rgb(90, 102, 96))
        rule()

        val connection = try {
            store.read()
        } catch (error: PairingUnavailable) {
            text(error.message!!, 17f, true)
            button("Retry saved pairing") { refreshReadinessAndMaybeSync() }
            return
        }
        text(if (busy) "Working…" else store.status, 17f, true).apply {
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        }

        val health = HealthSteps(this)
        val hcAvailable = health.available()
        val hasStepsPerm = hcAvailable && grantedPermissions.contains(HealthSteps.READ_STEPS)
        val bgSupported = hcAvailable && health.supportsBackground()
        val hasBgPerm = bgSupported && grantedPermissions.contains(HealthPermission.PERMISSION_READ_HEALTH_DATA_IN_BACKGROUND)
        val batteryUnrestricted = SyncEngine.isBatteryUnrestricted(this)
        val pairedReady = connection?.timezoneAccepted == true && !store.paused

        // Auto-Sync Readiness Card (Samsung One UI / Doze + Health Connect diagnostics)
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(16), dp(16), dp(14))
            background = GradientDrawable().apply {
                setColor(Color.rgb(252, 251, 247))
                setStroke(dp(1), Color.rgb(205, 207, 198))
                cornerRadius = dp(8).toFloat()
            }
            layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(6); bottomMargin = dp(16) }
        }
        body.addView(card)

        text("AUTO-SYNC READINESS", 12f, true, color = Color.rgb(90, 102, 96), parent = card, bottomDp = 10)

        readinessRow(
            card,
            "Pairing status",
            when {
                connection == null -> "Not paired yet"
                store.paused -> "Uploads paused. Check your connection, then tap Sync now."
                !connection.timezoneAccepted -> "Paired · confirm ${connection.timezone} time zone below"
                else -> "Paired · grouping days in ${connection.timezone}"
            },
            ok = pairedReady
        )
        readinessRow(
            card,
            "Steps permission (READ_STEPS)",
            if (!hcAvailable) "Health Connect unavailable" else if (hasStepsPerm) "Granted" else "Missing — tap Allow below",
            ok = hasStepsPerm
        )
        readinessRow(
            card,
            "Background sync (READ_HEALTH_DATA_IN_BACKGROUND)",
            when {
                !hcAvailable -> "Health Connect unavailable"
                !bgSupported -> "Unsupported on this Health Connect version"
                hasBgPerm -> "Granted"
                else -> "Missing — needed so steps sync without opening Athanor"
            },
            ok = hasBgPerm
        )
        if (hcAvailable && (!hasStepsPerm || (bgSupported && !hasBgPerm))) {
            button(
                when {
                    !bgSupported -> "Allow steps"
                    !hasStepsPerm -> "Allow steps & background reading"
                    else -> "Grant background reading"
                },
                parent = card
            ) {
                permissions.launch(health.requestedPermissions())
            }
        }

        readinessRow(
            card,
            "Samsung / Android battery mode",
            if (batteryUnrestricted) {
                "Exempt from Android battery optimization. Check Samsung Sleeping apps separately."
            } else {
                "Optimized — set App Info → Battery → Unrestricted on Samsung One UI"
            },
            ok = batteryUnrestricted
        )
        if (!batteryUnrestricted) {
            button("Open app battery settings (set Unrestricted)", parent = card) {
                openAppBatterySettings()
            }
        }

        val lastSyncLabel = store.lastSuccess?.let { time ->
            try {
                DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM, FormatStyle.SHORT)
                    .withZone(ZoneId.systemDefault())
                    .format(Instant.parse(time))
            } catch (_: Exception) {
                time
            }
        } ?: "No upload confirmed yet"

        val savedDate = store.lastSyncedDate
        val savedSteps = store.lastSyncedSteps
        val latestDayDetail = if (savedDate != null && savedSteps != null) {
            " ($savedDate · ${NumberFormat.getIntegerInstance().format(savedSteps)} steps)"
        } else if (store.lastUploadSkipped) {
            " (No totals saved in this upload)"
        } else ""

        readinessRow(card, "Last confirmed sync", "$lastSyncLabel$latestDayDetail", ok = store.lastSuccess != null)
        readinessRow(card, "Background worker", workerSummary, ok = scheduled && pairedReady && hasStepsPerm && hasBgPerm)

        store.lastError?.let { reason ->
            readinessRow(card, "Last skip / retry note", reason, ok = false)
        }

        if (!hcAvailable) {
            text("Install or update Health Connect before pairing. On recent Samsung phones it is built into Android Settings.")
            button("Open Health Connect setup") {
                open("https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata")
            }
        }

        rule()
        if (connection == null) {
            text("Pair your phone", 22f, true)
            text("Create a one-time code on Athanor’s Automatic steps page. This app never needs your password.")
            button("Open Athanor pairing page") { open(SyncApi.ORIGIN + "/steps/connect") }
            codeInput = EditText(this).apply {
                hint = "ABCD-EFGH-2345"
                contentDescription = "One-time pairing code"
                inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
                filters = arrayOf(InputFilter.AllCaps(), InputFilter.LengthFilter(18))
                setSingleLine(true)
                textSize = 22f
                setText(codeDraft)
                minHeight = dp(60)
                layoutParams = LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(12) }
                body.addView(this)
            }
            button("Pair with Athanor") {
                val code = codeInput?.text?.toString()?.replace(Regex("[\\s-]"), "")?.uppercase() ?: ""
                if (!Regex("[A-HJ-NP-Z2-9]{12}").matches(code)) {
                    codeInput?.error = "Enter the 12-character code from Athanor."
                    return@button
                }
                operate {
                    val currentPerms = health.permissions()
                    grantedPermissions = currentPerms
                    check(currentPerms.contains(HealthSteps.READ_STEPS)) { "Allow steps first, then pair." }
                    val result = withContext(Dispatchers.IO) {
                        SyncApi.request(
                            "/api/health-connect/pair",
                            JSONObject().put("code", code).put("deviceLabel", Build.MODEL.take(80))
                        )
                    }
                    check(result.getInt("version") == 1 && Regex("[A-Za-z0-9_-]{43}").matches(result.getString("token"))) {
                        "Unexpected pairing response. Create a new code and retry."
                    }
                    LocalDate.parse(result.getString("startedOn"))
                    val zone = ZoneId.of(result.getString("timezone"))
                    val sameZone = zone.rules == ZoneId.systemDefault().rules
                    store.save(Connection(result.getString("token"), zone.id, result.getString("startedOn"), sameZone))
                    codeDraft = ""
                    codeInput?.setText("")
                    store.status = "Paired. Confirm permissions and time zone to begin."
                    if (sameZone) SyncEngine.sync(this)
                }
            }
        } else {
            text("Phone paired", 22f, true)
            text("Daily totals: ${connection.timezone}\nPhone time zone: ${ZoneId.systemDefault().id}", 15f)
            if (!connection.timezoneAccepted) {
                text("These time zones differ. For matching calendar days, change your Athanor time zone in Settings and pair again. Or explicitly choose to group steps using the Athanor time zone.")
                button("Open Athanor Settings") { open(SyncApi.ORIGIN + "/settings") }
                button("Use ${connection.timezone} for daily totals") {
                    operate {
                        store.save(connection.copy(timezoneAccepted = true))
                        SyncEngine.sync(this)
                    }
                }
            } else {
                button("Sync now") { operate { SyncEngine.sync(this) } }
            }
            button("View steps in Athanor") { open(SyncApi.ORIGIN + "/steps") }
            button("Disconnect this phone") { operate { SyncEngine.disconnect(this) } }
        }
        rule()
        text("Steps only. Your choice.", 18f, true)
        text(
            "Only Samsung Health daily step totals from your pairing day onward are sent. Manual entries and corrections are kept. With background access, Android schedules hourly uploads and retries after reboots and updates. Opening Athanor checks for missed uploads. Android may delay sync.",
            14f
        )
        button("Permissions and privacy") { startActivity(Intent(this, PermissionsActivity::class.java)) }
    }

    private fun operate(operation: suspend () -> Unit) {
        if (busy) return
        busy = true
        render()
        lifecycleScope.launch {
            try {
                operation()
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                val message = when (error) {
                    is ApiFailure -> error.message ?: "Retry in a moment."
                    is IllegalStateException -> error.message ?: "Check setup and retry."
                    else -> "Could not confirm the upload. Check your connection and retry safely."
                }
                store.status = message
                store.lastError = message
            } finally {
                try {
                    grantedPermissions = HealthSteps(this@StepConnectionActivity).permissions()
                    SyncEngine.configure(this@StepConnectionActivity)
                } catch (_: Exception) {
                    // Existing status remains visible.
                }
                busy = false
                render()
            }
        }
    }
}
