package com.songtechnologies.sabitou
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.res.*
import androidx.compose.ui.unit.dp
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.*
import com.songtechnologies.sabitou.data.*
import com.songtechnologies.sabitou.domain.*
import kotlinx.coroutines.*
import java.util.Locale

import android.app.Application
import android.content.Context
import androidx.credentials.*
import com.google.android.libraries.identity.googleid.*
import java.time.LocalDate

val language: String get() = if (Locale.getDefault().language == "fr") "fr" else "en"

fun errorCode(e: Throwable): String = (e as? retrofit2.HttpException)?.response()?.errorBody()?.string()
    ?.let { Regex("\"code\"\\s*:\\s*\"([A-Z_]+)\"").find(it)?.groupValues?.get(1) } ?: "NETWORK"

class AppViewModel(app: Application) : AndroidViewModel(app) {
    private val store = Net.get(app).first
    val api = Net.get(app).second
    var boot by mutableStateOf<Bootstrap?>(null); private set
    var profile by mutableStateOf<Profile?>(null); private set
    var error by mutableStateOf<String?>(null); private set
    var busy by mutableStateOf(false); private set
    var linkSent by mutableStateOf(false); private set

    init { run { } }

    /** Runs a request, then reloads the catalogue and profile. */
    private fun run(block: suspend () -> Unit) {
        if (busy) return
        busy = true; error = null
        viewModelScope.launch {
            try {
                block()
                profile = if (store.session != null) api.me() else null
                boot = api.bootstrap()
                if (profile != null) registerPush(getApplication(), api)
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) { error = errorCode(e) }
            busy = false
        }
    }

    fun reload() = run { }
    fun saveLook(body: LookBody) = run { api.saveLook(body) }
    fun logout() = run {
        store.session?.let { api.logout(RefreshBody(it.refreshToken)) }
        store.session = null
    }
    fun deleteAccount() = run {
        val response = api.deleteAccount()
        if (!response.isSuccessful) throw retrofit2.HttpException(response)
        store.session = null
    }
    /** An email link confirms a pending domain change; otherwise it signs the user in. */
    fun verify(token: String) = run {
        val pending = flags.getString("domain", null)
        if (pending != null && store.session != null) {
            flags.edit().remove("domain").apply()
            api.saveDomain(DomainBody(pending, confirm = true, emailToken = token))
        } else store.session = api.verify(TokenBody(token))
    }
    private val flags get() = getApplication<Application>().getSharedPreferences("pending", Context.MODE_PRIVATE)
    fun saveUsername(name: String) = run { api.saveUsername(UsernameBody(name)) }
    fun saveCourses(codes: List<String>) = run { api.saveCourses(CoursesBody(codes)) }
    fun changeDomainByEmail(code: String) = run {
        flags.edit().putString("domain", code).apply()
        linkSent = api.emailLink(EmailBody(profileEmail(), language)).isSuccessful
    }
    fun changeDomainWithGoogle(context: Context, code: String) = run {
        api.saveDomain(DomainBody(code, confirm = true, googleIdToken = googleToken(context)))
    }
    private suspend fun profileEmail() = api.me().email
    private suspend fun googleToken(context: Context): String {
        val option = GetSignInWithGoogleOption.Builder(BuildConfig.GOOGLE_CLIENT_ID).build()
        val request = GetCredentialRequest.Builder().addCredentialOption(option).build()
        val data = CredentialManager.create(context).getCredential(context, request).credential.data
        return GoogleIdTokenCredential.createFrom(data).idToken
    }
    fun email(address: String) = run { api.emailLink(EmailBody(address, language)).also { linkSent = it.isSuccessful } }

    fun google(context: Context) = run {
        val option = GetSignInWithGoogleOption.Builder(BuildConfig.GOOGLE_CLIENT_ID).build()
        val request = GetCredentialRequest.Builder().addCredentialOption(option).build()
        val data = CredentialManager.create(context).getCredential(context, request).credential.data
        store.session = api.google(GoogleBody(GoogleIdTokenCredential.createFrom(data).idToken, language))
    }

    fun signUp(d: Signup) = run {
        val consents = buildMap {
            put("terms", true); put("privacy", true)
            if (d.isMinor(LocalDate.now())) put("parental", true)
        }
        val saved = api.saveMe(MeBody(d.name.trim(), d.sex!!.name.lowercase(), d.birth.trim(), d.phone, d.country, language, consents))
        if ("username" in saved.missing) api.saveUsername(UsernameBody(d.username))
        if ("domainCode" in saved.missing) api.saveDomain(DomainBody(d.domain!!))
        api.saveCourses(CoursesBody(d.courses.toList()))
    }
}
