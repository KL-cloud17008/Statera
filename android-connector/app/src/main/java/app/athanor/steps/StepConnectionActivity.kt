package app.athanor.steps

import android.app.AlertDialog
import android.content.Intent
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
import androidx.core.view.doOnLayout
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
    private var page: ScrollView? = null
    private var disconnectDialog: AlertDialog? = null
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
                SyncEngine.sync(this, SyncTrigger.SETUP)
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

    override fun onDestroy() {
        disconnectDialog?.dismiss()
        super.onDestroy()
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
            WorkInfo.State.CANCELLED -> "Paused · check pairing and permissions"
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
        color: Int = getColor(R.color.ink),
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
            setBackgroundColor(getColor(R.color.rule))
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
            textSize = 14f
            minHeight = dp(48)
            elevation = 0f
            stateListAnimator = null
            backgroundTintList = android.content.res.ColorStateList.valueOf(getColor(R.color.surface))
            setTextColor(getColor(R.color.ink))
            alpha = if (busy) 0.6f else 1f
            isEnabled = !busy
            setOnClickListener { action() }
            layoutParams = if (parent.orientation == LinearLayout.HORIZONTAL) {
                LinearLayout.LayoutParams(0, -2, 1f)
            } else LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(8) }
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
            setTextColor(getColor(R.color.secondary))
            row.addView(this)
        }
        TextView(this).apply {
            text = (if (ok) "● " else "○ ") + value
            textSize = 14.5f
            setTextColor(if (ok) getColor(R.color.ink) else getColor(R.color.attention))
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

    private fun uploadHistory(card: LinearLayout, history: PrivateStore) {
        val formatter = DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM, FormatStyle.SHORT)
            .withZone(ZoneId.systemDefault())
        fun receipt(iso: String, trigger: SyncTrigger?): String {
            val source = when (trigger) {
                SyncTrigger.MANUAL -> "Manual"
                SyncTrigger.APP_OPEN -> "App opened"
                SyncTrigger.SETUP -> "Setup"
                SyncTrigger.PERIODIC -> "Scheduled"
                SyncTrigger.RESTORE -> "After restart or update"
                null -> "Source unknown"
            }
            val time = runCatching { formatter.format(Instant.parse(iso)) }.getOrDefault("Time unavailable")
            return "$source · $time"
        }
        fun total(date: String?, steps: Int?): String {
            if (date == null || steps == null) return ""
            return "\n${NumberFormat.getIntegerInstance().format(steps)} steps · $date"
        }

        val cause = history.lastSyncTrigger
        val savedAt = history.lastBackgroundSavedAt
        val skippedAt = history.lastBackgroundSkippedAt
        val background = buildString {
            if (savedAt == null) {
                append("Waiting for the first background total.")
            } else {
                append(receipt(savedAt, history.lastBackgroundSavedTrigger))
                append(total(history.lastBackgroundDate, history.lastBackgroundSteps))
            }
            if (skippedAt != null) {
                append("\n${receipt(skippedAt, history.lastBackgroundSkippedTrigger)}\nNo totals saved in that check.")
            }
        }
        readinessRow(card, "Last background upload", background, ok = savedAt != null)

        // Old releases stored one timestamp for every sync. Keep it, without
        // claiming Android ran in the background or guessing how it was triggered.
        val latestAt = history.lastSuccess
        if (latestAt != null && cause?.background != true) {
            val detail = if (history.lastUploadSkipped) "\nNo totals saved in this upload."
                else total(history.lastSyncedDate, history.lastSyncedSteps)
            readinessRow(card, "Last confirmed sync", receipt(latestAt, cause) + detail, ok = true)
        }
    }

    private fun render() {
        codeDraft = codeInput?.text?.toString() ?: codeDraft
        codeInput = null
        val previousScroll = page?.scrollY ?: 0
        val scroll = ScrollView(this).apply {
            setBackgroundColor(getColor(R.color.canvas))
            isFillViewport = true
        }
        body = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(16), dp(16), dp(24))
        }
        scroll.addView(body)
        ViewCompat.setOnApplyWindowInsetsListener(scroll) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
        page = scroll
        setContentView(scroll)
        if (previousScroll > 0) scroll.doOnLayout { it.scrollTo(0, previousScroll) }

        val navigation = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            layoutParams = LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(16) }
        }
        body.addView(navigation)
        button("Dashboard", navigation) { open(SyncApi.ORIGIN + "/") }
        button("Training", navigation) { open(SyncApi.ORIGIN + "/workout") }
        text("Step connection", 24f, true, bottomDp = 4)
        text("Samsung Health → Health Connect → Athanor", 14f, color = getColor(R.color.secondary))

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
        if (connection?.timezoneAccepted == true) {
            button("Sync now") { operate { SyncEngine.sync(this, SyncTrigger.MANUAL) } }
        }

        // Auto-Sync Readiness Card (Samsung One UI / Doze + Health Connect diagnostics)
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(16), dp(16), dp(14))
            background = GradientDrawable().apply {
                setColor(getColor(R.color.surface))
                setStroke(dp(1), getColor(R.color.rule))
                cornerRadius = dp(3).toFloat()
            }
            layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(6); bottomMargin = dp(16) }
        }
        body.addView(card)

        text("AUTO-SYNC READINESS", 12f, true, color = getColor(R.color.secondary), parent = card, bottomDp = 10)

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
        if (connection != null || store.lastSuccess != null) uploadHistory(card, store)
        readinessRow(card, "Background worker", workerSummary, ok = scheduled && pairedReady && hasStepsPerm && hasBgPerm)
        store.lastError?.let { reason ->
            readinessRow(card, "Last skip / retry note", reason, ok = false)
        }
        readinessRow(
            card,
            "Steps permission",
            if (!hcAvailable) "Health Connect unavailable" else if (hasStepsPerm) "Granted" else "Missing — tap Allow below",
            ok = hasStepsPerm
        )
        readinessRow(
            card,
            "Background access",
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
                    if (sameZone) SyncEngine.sync(this, SyncTrigger.SETUP)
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
                        SyncEngine.sync(this, SyncTrigger.SETUP)
                    }
                }
            }
            button("View steps in Athanor") { open(SyncApi.ORIGIN + "/steps") }
            button("Disconnect this phone") { confirmDisconnect() }
        }
        rule()
        text("Steps only. Your choice.", 18f, true)
        text(
            "Only Samsung Health daily step totals from your pairing day onward are sent. Manual entries and corrections are kept. With background access, Android schedules hourly uploads and retries after reboots and updates. Opening Athanor checks for missed uploads. Android may delay sync.",
            14f
        )
        button("Permissions and privacy") { startActivity(Intent(this, PermissionsActivity::class.java)) }
    }

    internal fun confirmDisconnect() {
        if (busy || disconnectDialog?.isShowing == true) return
        disconnectDialog = AlertDialog.Builder(this)
            .setTitle("Disconnect this phone?")
            .setMessage("Automatic uploads will stop. Your saved steps and workouts will stay in Athanor. You’ll need a new pairing code to reconnect.")
            .setNegativeButton("Keep paired", null)
            .setPositiveButton("Disconnect") { _, _ -> operate { SyncEngine.disconnect(this) } }
            .setOnDismissListener { disconnectDialog = null }
            .show()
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
