package com.carlospeter.vanishar

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.net.Uri
import android.provider.Settings
import androidx.core.content.FileProvider
import androidx.work.*
import com.carlospeter.vanishar.core.Update
import com.carlospeter.vanishar.core.Updates
import java.io.File
import java.io.IOException
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

private const val CHANNEL = "updates"
const val DOWNLOAD = "download"

/** Updates from the official GitHub releases, as PhoneUse does it. Nothing is installed without Android's own confirmation. */
object Updater {
    private fun open(url: String): HttpURLConnection {
        if (!url.startsWith("https://")) throw IOException("Only HTTPS downloads are allowed")
        return (URL(url).openConnection() as HttpURLConnection).apply {
            connectTimeout = 20_000
            readTimeout = 60_000
            setRequestProperty("User-Agent", "VanishAR/${BuildConfig.VERSION_NAME}")
        }
    }

    private fun prefs(context: Context) = context.getSharedPreferences("updates", Context.MODE_PRIVATE)
    private fun folder(context: Context) = File(context.filesDir, "updates").apply { mkdirs() }
    private fun parse(body: String) = Updates.find(body, BuildConfig.VERSION_NAME.removeSuffix("-dev"))

    /** The newest release above this version, or null. Throws when GitHub cannot be asked. */
    fun check(context: Context): Update? {
        val p = prefs(context)
        val c = open(Updates.RELEASES_URL)
        p.getString("etag", null)?.let { c.setRequestProperty("If-None-Match", it) }
        val body = try {
            when (c.responseCode) {
                304 -> p.getString("body", "[]")!!
                200 -> c.inputStream.bufferedReader().readText().also {
                    p.edit().putString("etag", c.getHeaderField("ETag")).putString("body", it).apply()
                }
                403, 429 -> throw IOException("GitHub's rate limit is used up. Try again later.")
                else -> throw IOException("GitHub answered ${c.responseCode}")
            }
        } finally {
            c.disconnect()
        }
        return parse(body)
    }

    /** What the last successful check found, for showing when offline. */
    fun remembered(context: Context): Update? = prefs(context).getString("body", null)?.let { runCatching { parse(it) }.getOrNull() }

    fun dismissed(context: Context): String? = prefs(context).getString("dismissed", null)

    /** "Later": do not interrupt about this release again. A newer one still will. */
    fun dismiss(context: Context, version: String) = prefs(context).edit().putString("dismissed", version).apply()

    /** A downloaded, verified update waiting to be installed. */
    fun pending(context: Context): File? {
        val file = File(folder(context), "update.apk")
        if (!file.exists()) return null
        val apk = context.packageManager.getPackageArchiveInfo(file.path, 0) ?: return null
        val mine = context.packageManager.getPackageInfo(context.packageName, 0)
        if (apk.longVersionCode < mine.longVersionCode || apk.versionName == mine.versionName) {
            file.delete()
            return null
        }
        return file
    }

    fun download(context: Context) {
        val request = OneTimeWorkRequestBuilder<DownloadWorker>()
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork(DOWNLOAD, ExistingWorkPolicy.KEEP, request)
    }

    fun cancel(context: Context) = WorkManager.getInstance(context).cancelUniqueWork(DOWNLOAD)

    private fun signers(info: PackageInfo?): Set<String> = info?.signingInfo?.apkContentsSigners.orEmpty()
        .map { s -> MessageDigest.getInstance("SHA-256").digest(s.toByteArray()).joinToString("") { "%02x".format(it) } }.toSet()

    /** Downloads, resuming a partial file, then verifies size, checksum, package, signer and version. */
    internal fun fetch(context: Context, stopped: () -> Boolean, progress: (Int) -> Unit) {
        val update = check(context) ?: return
        val part = File(folder(context), "${update.version.filter { it.isLetterOrDigit() || it == '.' || it == '-' }}.part")
        folder(context).listFiles()?.filter { it != part }?.forEach { it.delete() }
        val c = open(update.url)
        if (part.length() > 0) c.setRequestProperty("Range", "bytes=${part.length()}-")
        try {
            val code = c.responseCode
            if (code != 200 && code != 206 && code != 416) throw IOException("Download failed ($code)")
            if (code != 416) {
                RandomAccessFile(part, "rw").use { out ->
                    if (code == 206) out.seek(out.length()) else out.setLength(0)
                    val buffer = ByteArray(65536)
                    var shown = -1
                    c.inputStream.use { input ->
                        while (!stopped()) {
                            val n = input.read(buffer)
                            if (n < 0) break
                            out.write(buffer, 0, n)
                            if (out.filePointer > 500_000_000) throw IOException("The file is far too large")
                            val percent = if (update.size > 0) (out.filePointer * 100 / update.size).toInt() else 0
                            if (percent != shown) { shown = percent; progress(percent) }
                        }
                    }
                }
            }
        } finally {
            c.disconnect()
        }
        if (stopped()) return
        // A connection that ends early must not count as a finished download; the part is kept and resumed.
        if (update.size > 0 && part.length() < update.size) throw IOException("The download was interrupted")
        fun refuse(why: String): Nothing {
            part.delete()
            throw SecurityException(why)
        }
        if (update.size > 0 && part.length() != update.size) refuse("The download has the wrong size")
        val sums = open(update.sumsUrl).let { s ->
            try {
                if (s.responseCode != 200) throw IOException("Could not fetch the checksum file")
                s.inputStream.bufferedReader().readText()
            } finally {
                s.disconnect()
            }
        }
        val expected = Updates.checksumFor(sums, update.name) ?: refuse("The release publishes no checksum for this file")
        val digest = MessageDigest.getInstance("SHA-256")
        part.inputStream().use { input ->
            val buffer = ByteArray(65536)
            while (true) { val n = input.read(buffer); if (n < 0) break; digest.update(buffer, 0, n) }
        }
        if (digest.digest().joinToString("") { "%02x".format(it) } != expected) refuse("The download does not match the published checksum")
        val pm = context.packageManager
        val apk = pm.getPackageArchiveInfo(part.path, PackageManager.GET_SIGNING_CERTIFICATES)
        val mine = pm.getPackageInfo(context.packageName, PackageManager.GET_SIGNING_CERTIFICATES)
        if (apk?.packageName != context.packageName || signers(mine).isEmpty() || signers(apk) != signers(mine)) {
            refuse("The download is not signed with the same key as this app")
        }
        if (apk!!.longVersionCode < mine.longVersionCode) refuse("The download is older than this app")
        part.renameTo(File(folder(context), "update.apk"))
    }

    /** Opens Android's installer, or first the page where the owner allows installs from VanishAR. */
    fun install(context: Context) {
        val apk = pending(context) ?: return
        if (!context.packageManager.canRequestPackageInstalls()) {
            context.startActivity(
                Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}"))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            )
            return
        }
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.updates", apk)
        context.startActivity(
            Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK),
        )
    }

    internal fun builder(context: Context): Notification.Builder {
        context.getSystemService(NotificationManager::class.java)
            .createNotificationChannel(NotificationChannel(CHANNEL, "Updates", NotificationManager.IMPORTANCE_LOW))
        return Notification.Builder(context, CHANNEL).setSmallIcon(R.drawable.ic_monochrome)
    }

    internal fun notify(context: Context, title: String, text: String) {
        val open = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        context.getSystemService(NotificationManager::class.java)
            .notify(3, builder(context).setContentTitle(title).setContentText(text).setContentIntent(open).setAutoCancel(true).build())
    }

    fun schedule(context: Context, on: Boolean) {
        val work = WorkManager.getInstance(context)
        if (!on) { work.cancelUniqueWork("check"); return }
        work.enqueueUniquePeriodicWork(
            "check", ExistingPeriodicWorkPolicy.KEEP,
            PeriodicWorkRequestBuilder<CheckWorker>(12, TimeUnit.HOURS)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .setInitialDelay(1, TimeUnit.HOURS).build(),
        )
    }

    /** True once for each release the background check has not yet announced or the owner put off. */
    internal fun announceOnce(context: Context, version: String): Boolean {
        if (dismissed(context) == version || prefs(context).getString("announced", null) == version) return false
        prefs(context).edit().putString("announced", version).apply()
        return true
    }

    fun autoCheck(context: Context) = prefs(context).getBoolean("auto", true)
    fun setAutoCheck(context: Context, on: Boolean) { prefs(context).edit().putBoolean("auto", on).apply(); schedule(context, on) }
}

class CheckWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        if (Updater.pending(applicationContext) != null) {
            Updater.notify(applicationContext, "Update ready to install", "Open VanishAR when it suits you.")
            return Result.success()
        }
        val update = runCatching { Updater.check(applicationContext) }.getOrElse { return Result.retry() } ?: return Result.success()
        if (Updater.announceOnce(applicationContext, update.version)) {
            Updater.notify(applicationContext, "VanishAR ${update.version} is available", "Tap to see what is new and fixed.")
        }
        return Result.success()
    }
}

class DownloadWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    private fun progress(percent: Int) = Updater.builder(applicationContext)
        .setContentTitle("Downloading update").setProgress(100, percent, percent == 0).setOngoing(true).build()

    override fun doWork(): Result {
        // Android may refuse a foreground start from the background; the download then runs as ordinary work.
        runCatching { setForegroundAsync(ForegroundInfo(6, progress(0), ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)).get() }
        return try {
            Updater.fetch(applicationContext, { isStopped }) { percent ->
                setProgressAsync(workDataOf("percent" to percent))
                if (percent % 5 == 0) applicationContext.getSystemService(NotificationManager::class.java).notify(6, progress(percent))
            }
            if (!isStopped) Updater.notify(applicationContext, "Update ready to install", "Verified and saved. Install it when it suits you.")
            Result.success()
        } catch (e: SecurityException) {
            Updater.notify(applicationContext, "Update refused", e.message ?: "It failed verification")
            Result.failure(workDataOf("error" to e.message))
        } catch (e: IOException) {
            if (runAttemptCount < 3) Result.retry() else Result.failure(workDataOf("error" to e.message))
        }
    }
}
