package app.athanor.steps

import android.net.Uri
import android.os.Bundle
import com.google.androidbrowserhelper.trusted.LauncherActivity

/** Opens the complete ledger in a verified Trusted Web Activity and self-heals step sync. */
class MainActivity : LauncherActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        runCatching { SyncEngine.onAppOpen(applicationContext) }
    }

    override fun getLaunchingUrl(): Uri = Uri.parse(AppDestination.launchUrl(intent?.dataString))
}
