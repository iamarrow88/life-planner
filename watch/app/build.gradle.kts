import java.util.Properties
import org.jetbrains.kotlin.gradle.dsl.JvmTarget


plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

// Адрес и ключ берутся из watch/capture.properties (файл не в git) и вшиваются в приложение при сборке.
val capture = Properties().apply {
    val f = rootProject.file("capture.properties")
    if (f.exists()) f.reader(Charsets.UTF_8).use { load(it) }
}
fun cap(name: String) = (capture.getProperty(name) ?: "").trim().replace("\\", "\\\\").replace("\"", "\\\"")

android {
    namespace = "by.kolaapp.watch"
    compileSdk = 35

    defaultConfig {
        applicationId = "by.kolaapp.watch"
        minSdk = 30          // Wear OS 3+; Galaxy Watch7 — Wear OS 6 (API 36)
        targetSdk = 35
        versionCode = 1
        versionName = "1.0"
        buildConfigField("String", "CAPTURE_URL", "\"${cap("capture.url")}\"")
        buildConfigField("String", "CAPTURE_KEY", "\"${cap("capture.key")}\"")
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("debug")   // для личной установки достаточно
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2024.10.01"))
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.wear.compose:compose-material:1.4.1")
    implementation("androidx.wear.compose:compose-foundation:1.4.1")
    implementation("androidx.wear:wear-input:1.1.0")
    implementation("androidx.work:work-runtime-ktx:2.9.1")
    implementation(libs.androidx.appcompat)
    implementation("androidx.core:core-ktx:1.15.0")
    implementation(libs.material)
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")
    testImplementation(libs.junit)
    androidTestImplementation(libs.androidx.espresso.core)
    androidTestImplementation(libs.androidx.junit)
}
