plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}
android {
    namespace = "com.songtechnologies.sabitou"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.songtechnologies.sabitou"
        minSdk = 26; targetSdk = 36; versionCode = 1; versionName = "1.0.0"
        fun setting(name: String, fallback: String) = (project.findProperty(name) as String?) ?: fallback
        buildConfigField("String", "API_URL", "\"${setting("SABITOU_API_URL", "https://api.invalid/")}\"")
        buildConfigField("String", "GOOGLE_CLIENT_ID", "\"${setting("GOOGLE_CLIENT_ID", "")}\"")
        manifestPlaceholders["linkHost"] = setting("APP_LINK_HOST", "sabitou.srichard.site")
    }
    buildFeatures { compose = true; buildConfig = true }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
}
dependencies {
    implementation("com.google.firebase:firebase-messaging:24.1.0")
    implementation(project(":core-data"))
    implementation("androidx.credentials:credentials:1.3.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.3.0")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.1.1")
    implementation(project(":core-domain"))
    implementation(platform("androidx.compose:compose-bom:2024.12.01"))
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.navigation:navigation-compose:2.8.5")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
}

if (file("google-services.json").exists()) apply(plugin = "com.google.gms.google-services")
