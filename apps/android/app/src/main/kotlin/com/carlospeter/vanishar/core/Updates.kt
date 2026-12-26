package com.carlospeter.vanishar.core

import org.json.JSONArray

/** Update rules shared with the desktop app (spec/updates.json). Same behaviour as PhoneUse. */
data class Update(val version: String, val notes: String, val url: String, val name: String, val size: Long, val sumsUrl: String, val published: String)

object Updates {
    const val RELEASES_URL = "https://api.github.com/repos/CarlosPeterDev/vanish-ar-studio/releases?per_page=30"
    private const val PREFIX = "https://github.com/CarlosPeterDev/vanish-ar-studio/releases/download/"
    private val VERSION = Regex("""^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.]+))?$""")

    fun isNewer(candidate: String, current: String): Boolean {
        val a = VERSION.find(candidate.trim()) ?: return false
        val b = VERSION.find(current.trim()) ?: return false
        for (i in 1..3) {
            val x = a.groupValues[i].toLong()
            val y = b.groupValues[i].toLong()
            if (x != y) return x > y
        }
        val p = a.groupValues[4]
        val q = b.groupValues[4]
        if (p.isEmpty() || q.isEmpty()) return p.isEmpty() && q.isNotEmpty()
        return natural(p, q) > 0
    }

    private fun natural(a: String, b: String): Int {
        val x = a.split('.')
        val y = b.split('.')
        for (i in 0 until minOf(x.size, y.size)) {
            val n = x[i].toLongOrNull()
            val m = y[i].toLongOrNull()
            val c = if (n != null && m != null) n.compareTo(m) else x[i].compareTo(y[i])
            if (c != 0) return c
        }
        return x.size.compareTo(y.size)
    }

    /** Newest stable release with an APK and a checksum file; notes cover any skipped releases too. */
    fun find(json: String, current: String, suffix: String = ".apk"): Update? {
        val releases = JSONArray(json)
        val found = ArrayList<Update>()
        for (i in 0 until releases.length()) {
            val r = releases.getJSONObject(i)
            val tag = r.optString("tag_name")
            if (r.optBoolean("draft") || r.optBoolean("prerelease") || !isNewer(tag, current)) continue
            val assets = r.optJSONArray("assets") ?: continue
            val all = (0 until assets.length()).map { assets.getJSONObject(it) }
                .filter { it.optString("browser_download_url").startsWith(PREFIX) }
            val apk = all.firstOrNull { it.optString("name").endsWith(suffix) } ?: continue
            val sums = all.firstOrNull { it.optString("name") == "SHA256SUMS.txt" } ?: continue
            found.add(
                Update(tag, r.optString("body").takeIf { it != "null" }.orEmpty(), apk.getString("browser_download_url"), apk.getString("name"),
                    apk.optLong("size"), sums.getString("browser_download_url"), r.optString("published_at").take(10)),
            )
        }
        val sorted = found.sortedWith { a, b -> if (isNewer(a.version, b.version)) -1 else if (isNewer(b.version, a.version)) 1 else 0 }
        val newest = sorted.firstOrNull() ?: return null
        val older = sorted.drop(1).joinToString("") { "\n\nAlso new in ${it.version}\n${it.notes}" }
        return newest.copy(notes = newest.notes + older)
    }

    fun checksumFor(sums: String, name: String): String? = sums.lineSequence()
        .mapNotNull { Regex("""^([0-9a-f]{64})\s+\*?(.+?)\s*$""").find(it) }
        .firstOrNull { it.groupValues[2] == name }?.groupValues?.get(1)
}
