package app.athanor.steps

import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.drawable.AdaptiveIconDrawable
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.VectorDrawable
import com.google.androidbrowserhelper.trusted.ManageDataLauncherActivity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** Exercises the Android lifecycle and real merged manifest, rather than only URL parsing. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28, 35])
class LauncherActivityTest {
    @Test fun `launcher uses the light blue adaptive icon from the installed package`() {
        val app = RuntimeEnvironment.getApplication()
        val info = app.packageManager.getApplicationInfo(app.packageName, 0)
        assertEquals(R.mipmap.ic_athanor, info.icon)
        val icon = app.getDrawable(info.icon) as AdaptiveIconDrawable
        assertEquals(Color.rgb(168, 201, 246), (icon.background as ColorDrawable).color)
        assertTrue(icon.foreground is VectorDrawable)
    }

    @Test fun `launcher creates with no installed browser without crashing`() {
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        Robolectric.buildActivity(MainActivity::class.java, intent).use { controller ->
            controller.create().start().resume()
        }
    }

    @Test fun `browser settings activity required during every launch is registered`() {
        val context = RuntimeEnvironment.getApplication()
        val component = ComponentName(context, ManageDataLauncherActivity::class.java)
        val info = context.packageManager.getActivityInfo(component,
            PackageManager.GET_META_DATA or PackageManager.MATCH_DISABLED_COMPONENTS)
        assertEquals("https://stateraone.vercel.app/",
            info.metaData.getString("android.support.customtabs.trusted.MANAGE_SPACE_URL"))
    }

    @Test fun `boot and package-replaced receiver is registered in manifest`() {
        val context = RuntimeEnvironment.getApplication()
        val receiver = ComponentName(context, StepSyncBootReceiver::class.java)
        val info = context.packageManager.getReceiverInfo(receiver, 0)
        assertTrue(info.enabled)
        assertTrue(info.exported)
    }
}
