package com.songtechnologies.sabitou

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.SoundPool
import android.os.VibrationEffect
import android.os.Vibrator

/** Preloaded sounds and haptics. Respects the settings switches and the ringer mode. */
object Fx {
    private lateinit var app: Context
    private val pool = SoundPool.Builder().setMaxStreams(3).setAudioAttributes(
        AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
    ).build()
    private val ids = mutableMapOf<Int, Int>()
    private val prefs get() = app.getSharedPreferences("settings", Context.MODE_PRIVATE)

    var sound: Boolean
        get() = prefs.getBoolean("sound", true)
        set(value) = prefs.edit().putBoolean("sound", value).apply()
    var vibration: Boolean
        get() = prefs.getBoolean("vibration", true)
        set(value) = prefs.edit().putBoolean("vibration", value).apply()

    fun init(context: Context) {
        if (::app.isInitialized) return
        app = context.applicationContext
        listOf(R.raw.correct, R.raw.wrong, R.raw.tick, R.raw.level_complete, R.raw.match_found).forEach { ids[it] = pool.load(app, it, 1) }
    }

    fun play(sound: Int, millis: Long = 0) {
        val mode = app.getSystemService(AudioManager::class.java).ringerMode
        if (this.sound && mode == AudioManager.RINGER_MODE_NORMAL) ids[sound]?.let { pool.play(it, 1f, 1f, 1, 0, 1f) }
        if (millis > 0 && vibration && mode != AudioManager.RINGER_MODE_SILENT) {
            app.getSystemService(Vibrator::class.java).vibrate(VibrationEffect.createOneShot(millis, VibrationEffect.DEFAULT_AMPLITUDE))
        }
    }
}
