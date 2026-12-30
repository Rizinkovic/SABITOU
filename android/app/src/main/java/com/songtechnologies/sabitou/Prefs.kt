package com.songtechnologies.sabitou

import android.content.Context
import android.content.res.Configuration
import androidx.compose.runtime.*
import java.util.Locale

object Prefs {
    /** 0 follows the system, 1 is light, 2 is dark. */
    var theme by mutableStateOf(0)
        private set
    private val system: Locale = Locale.getDefault()

    private fun of(context: Context) = context.getSharedPreferences("settings", Context.MODE_PRIVATE)
    fun load(context: Context) { theme = of(context).getInt("theme", 0) }
    fun setTheme(context: Context, value: Int) { theme = value; of(context).edit().putInt("theme", value).apply() }
    fun setLanguage(context: Context, value: String) = of(context).edit().putString("language", value).apply()

    fun localized(context: Context): Context {
        val locale = of(context).getString("language", null)?.let { Locale(it) } ?: system
        Locale.setDefault(locale)
        val config = Configuration(context.resources.configuration).apply { setLocale(locale) }
        return context.createConfigurationContext(config)
    }
}
