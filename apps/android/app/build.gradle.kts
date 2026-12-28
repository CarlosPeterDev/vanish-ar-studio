plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Releases take their version from the tag: vMAJOR.MINOR.PATCH.
val version = System.getenv("VERSION_NAME")?.removePrefix("v")?.takeIf { it.isNotBlank() } ?: "2.2.0"
val (major, minor, patch) = version.substringBefore('-').split('.').map { it.toInt() }
check(minor < 1000 && patch < 1000) { "Minor and patch versions must be below 1000" }

// Shaders, effect manifests and meshes are the same files the web and Windows apps use.
val sharedAssets = layout.buildDirectory.dir("shared-assets")
val copyShared by tasks.registering(Sync::class) {
    from("../../../packages/vfx-core") { include("effects/**", "shaders/**", "meshes/**") }
    into(sharedAssets)
}
tasks.named("preBuild") { dependsOn(copyShared) }

android {
    namespace = "com.carlospeter.vanishar"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.carlospeter.vanishar"
        minSdk = 29
        targetSdk = 35
        versionCode = major * 1_000_000 + minor * 1000 + patch
        versionName = version
    }
    // One permanent key, kept in the repository on purpose: the app is not sold through a store, and every
    // build must carry the same signature so that it installs over the previous one. Never change it.
    signingConfigs {
        create("vanishar") {
            storeFile = rootProject.file("signing/vanishar.keystore")
            storePassword = "vanishar-public"
            keyAlias = "vanishar"
            keyPassword = "vanishar-public"
        }
    }
    buildTypes {
        debug {
            signingConfig = signingConfigs.getByName("vanishar")
            applicationIdSuffix = ".dev"
            versionNameSuffix = "-dev"
        }
        release {
            signingConfig = signingConfigs.getByName("vanishar")
            ndk { abiFilters += listOf("arm64-v8a", "armeabi-v7a") }
        }
    }
    // "github" updates itself from GitHub releases; "play" leaves updating to Google Play, as Play requires.
    flavorDimensions += "channel"
    productFlavors {
        create("github") { dimension = "channel" }
        create("play") { dimension = "channel" }
    }
    sourceSets.getByName("main").assets.srcDir(sharedAssets)
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    buildFeatures { buildConfig = true }
    androidResources { noCompress += listOf("tflite", "task") }
}

kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }

dependencies {
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.camera:camera-core:1.4.2")
    implementation("androidx.camera:camera-camera2:1.4.2")
    implementation("androidx.camera:camera-lifecycle:1.4.2")
    implementation("com.google.mediapipe:tasks-vision:0.10.26")
    "githubImplementation"("androidx.work:work-runtime-ktx:2.10.0")
    "playImplementation"("com.google.android.play:app-update-ktx:2.1.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}
