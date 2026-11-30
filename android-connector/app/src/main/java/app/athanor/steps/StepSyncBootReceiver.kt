package app.athanor.steps

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Self-heals the periodic Health Connect step sync worker after device reboots
 * and APK updates without requiring the user to reopen Athanor.
 */
class StepSyncBootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (action != Intent.ACTION_BOOT_COMPLETED && action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        val pending = goAsync()
        SyncEngine.onSystemEvent(context.applicationContext) {
            pending.finish()
        }
    }
}
