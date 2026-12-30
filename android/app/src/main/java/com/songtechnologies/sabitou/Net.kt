package com.songtechnologies.sabitou

import android.content.Context
import com.songtechnologies.sabitou.data.*

/** One client for the whole process, so two token refreshes can never run at once. */
object Net {
    private var instance: Pair<SecureStore, Api>? = null

    @Synchronized
    fun get(context: Context): Pair<SecureStore, Api> = instance ?: SecureStore(context.applicationContext)
        .let { it to createApi(BuildConfig.API_URL, it) }.also { instance = it }
}
