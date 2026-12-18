plugins {
    id("com.android.application") version "9.0.1" apply false
    // AGP 9 compila Kotlin él mismo (Kotlin integrado): ya no va el complemento org.jetbrains.kotlin.android
    id("org.jetbrains.kotlin.plugin.compose") version "2.2.10" apply false
}
