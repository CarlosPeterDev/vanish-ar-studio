package com.carlospeter.vanishar

import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import com.google.android.play.core.appupdate.AppUpdateInfo
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.InstallStatus
import com.google.android.play.core.install.model.UpdateAvailability

/** Play builds update only through Google Play, which shows its own consent screen. */
class AppUpdater(private val activity: ComponentActivity) {
    private val manager = AppUpdateManagerFactory.create(activity)
    private val launcher = activity.registerForActivityResult(ActivityResultContracts.StartIntentSenderForResult()) {}

    fun start() = check(false)
    fun checkNow() = check(true)
    fun resume() {
        manager.appUpdateInfo.addOnSuccessListener { if (it.installStatus() == InstallStatus.DOWNLOADED) finish() }
    }

    private fun check(asked: Boolean) {
        manager.appUpdateInfo.addOnSuccessListener { info: AppUpdateInfo ->
            when {
                info.installStatus() == InstallStatus.DOWNLOADED -> finish()
                info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE && info.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE) ->
                    manager.startUpdateFlowForResult(info, launcher, AppUpdateOptions.newBuilder(AppUpdateType.FLEXIBLE).build())
                asked -> toast("You have the latest version.")
            }
        }.addOnFailureListener { if (asked) toast("Google Play could not be reached.") }
    }

    private fun finish() {
        android.app.AlertDialog.Builder(activity).setMessage("The update is downloaded. Restart to finish installing?")
            .setPositiveButton("Restart") { _, _ -> manager.completeUpdate() }.setNegativeButton("Later", null).show()
    }

    private fun toast(text: String) = Toast.makeText(activity, text, Toast.LENGTH_SHORT).show()
}
