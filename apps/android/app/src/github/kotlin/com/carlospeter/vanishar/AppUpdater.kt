package com.carlospeter.vanishar

import android.Manifest
import android.app.AlertDialog
import android.app.ProgressDialog
import android.os.Build
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.work.WorkInfo
import androidx.work.WorkManager
import com.carlospeter.vanishar.core.Update
import kotlin.concurrent.thread

/** The update prompt, progress and install steps shown in the app. */
@Suppress("DEPRECATION")
class AppUpdater(private val activity: ComponentActivity) {
    private var progress: ProgressDialog? = null
    private var checking = false
    private var waiting = false // a download the user started from this screen
    private var offered = false
    private val notifications = activity.registerForActivityResult(ActivityResultContracts.RequestPermission()) { begin() }

    fun start() {
        Updater.schedule(activity, Updater.autoCheck(activity))
        WorkManager.getInstance(activity).getWorkInfosForUniqueWorkLiveData(DOWNLOAD).observe(activity) { infos ->
            val info = infos.lastOrNull() ?: return@observe
            if (info.state == WorkInfo.State.RUNNING) progress?.progress = info.progress.getInt("percent", 0)
            if (!waiting || !info.state.isFinished) return@observe
            waiting = false
            progress?.dismiss(); progress = null
            if (info.state == WorkInfo.State.SUCCEEDED) ready()
            else if (info.state == WorkInfo.State.FAILED) message("Update failed", info.outputData.getString("error") ?: "Please try again.")
        }
        if (Updater.pending(activity) != null) ready() else if (Updater.autoCheck(activity)) check(false)
    }

    fun resume() {}

    fun checkNow() {
        if (Updater.pending(activity) != null) ready() else check(true)
    }

    private fun check(asked: Boolean) {
        if (checking) return
        checking = true
        thread(isDaemon = true) {
            val result = runCatching { Updater.check(activity.applicationContext) }
            activity.runOnUiThread {
                checking = false
                if (activity.isFinishing || activity.isDestroyed) return@runOnUiThread
                val update = result.getOrElse { Updater.remembered(activity) }
                when {
                    update != null && (asked || Updater.dismissed(activity) != update.version) -> offer(update)
                    asked && result.isFailure -> message("Could not check", result.exceptionOrNull()?.message?.takeIf { it.startsWith("GitHub") } ?: "Could not reach GitHub. Check your connection.")
                    asked -> center("You have the latest version (${BuildConfig.VERSION_NAME}).")
                }
            }
        }
    }

    private fun center(text: String) {
        val auto = Updater.autoCheck(activity)
        AlertDialog.Builder(activity).setTitle("Updates").setMessage("$text\n\nAutomatic checks are ${if (auto) "on" else "off"}.")
            .setPositiveButton("OK", null)
            .setNeutralButton(if (auto) "Turn automatic off" else "Turn automatic on") { _, _ -> Updater.setAutoCheck(activity, !auto) }
            .show()
    }

    private fun offer(update: Update) {
        if (offered) return
        offered = true
        AlertDialog.Builder(activity)
            .setTitle("VanishAR ${update.version}")
            .setMessage("Released ${update.published}\n\n${update.notes}")
            .setPositiveButton("Download update") { _, _ ->
                if (Build.VERSION.SDK_INT >= 33) notifications.launch(Manifest.permission.POST_NOTIFICATIONS) else begin()
            }
            .setNegativeButton("Later") { _, _ -> Updater.dismiss(activity, update.version) }
            .setOnDismissListener { offered = false }
            .show()
    }

    private fun begin() {
        waiting = true
        progress = ProgressDialog(activity).apply {
            setTitle("Downloading update")
            setProgressStyle(ProgressDialog.STYLE_HORIZONTAL)
            max = 100
            setCancelable(false)
            setButton(ProgressDialog.BUTTON_NEGATIVE, "Cancel") { _, _ -> waiting = false; Updater.cancel(activity) }
            setButton(ProgressDialog.BUTTON_NEUTRAL, "Hide") { _, _ -> }
            show()
        }
        Updater.download(activity)
    }

    private fun ready() {
        AlertDialog.Builder(activity).setTitle("Update ready")
            .setMessage("The download is verified. Android will ask you to confirm the installation.")
            .setPositiveButton("Install") { _, _ ->
                runCatching { Updater.install(activity) }.onFailure { Toast.makeText(activity, "Could not open the installer.", Toast.LENGTH_LONG).show() }
            }
            .setNegativeButton("Later", null).show()
    }

    private fun message(title: String, text: String) {
        AlertDialog.Builder(activity).setTitle(title).setMessage(text).setPositiveButton("OK", null).show()
    }
}
