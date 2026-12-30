package com.songtechnologies.sabitou

import android.content.Intent
import android.os.Bundle
import androidx.activity.*
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.compose.*
import com.songtechnologies.sabitou.data.RoundBody
import com.songtechnologies.sabitou.data.StartBody

class MainActivity : ComponentActivity() {
    private val app: AppViewModel by viewModels()

    override fun attachBaseContext(base: android.content.Context) = super.attachBaseContext(Prefs.localized(base))

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        Fx.init(this)
        Prefs.load(this)
        if (savedInstanceState == null) open(intent)
        setContent { SabitouTheme { Surface(Modifier.fillMaxSize()) { Root(app) } } }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        open(intent)
    }

    private fun open(intent: Intent) {
        val link = intent.data ?: return
        if (link.getQueryParameter("purpose") == "sign_in") link.getQueryParameter("token")?.let(app::verify)
    }
}

@Composable
fun Root(app: AppViewModel) {
    val profile = app.profile
    when {
        profile == null -> WelcomeScreen(app)
        !profile.onboarded -> if (app.boot != null) OnboardingScreen(app) else Screen { BigButton(stringResource(R.string.retry), app::reload) }
        else -> {
            val nav = rememberNavController()
            NavHost(nav, startDestination = "home") {
                composable("home") {
                    LaunchedEffect(Unit) { app.reload() }
                    HomeScreen(app, onCourse = { nav.navigate("levels/$it") }, onRanking = { nav.navigate("ranking") }, onCompetition = { nav.navigate("competition") }, onFriends = { nav.navigate("friends") }, onProfile = { nav.navigate("profile") }, onSettings = { nav.navigate("settings") }, onDuel = { nav.navigate("duel") }, onClash = { nav.navigate("clash") })
                }
                composable("levels/{course}") { entry ->
                    val course = entry.arguments?.getString("course").orEmpty()
                    val current = (app.boot?.progress?.firstOrNull { it.courseCode == course }?.highestLevel ?: 0) + 1
                    LevelsScreen(current) { nav.navigate("quiz/$course/$current") }
                }
                composable("quiz/{course}/{level}") { entry ->
                    val course = entry.arguments?.getString("course").orEmpty()
                    val level = entry.arguments?.getString("level")?.toIntOrNull() ?: 1
                    QuizScreen(viewModel { QuizViewModel(app.api) { start(StartBody(java.util.UUID.randomUUID().toString(), course, level, language)) } }) { nav.popBackStack("home", false) }
                }
                composable("competition") { CompetitionScreen(app.api) { nav.navigate("round/$it") } }
                composable("round/{id}") { entry ->
                    val id = entry.arguments?.getString("id").orEmpty()
                    SecureWindow()
                    QuizScreen(viewModel { QuizViewModel(app.api) { startRound(id, RoundBody(java.util.UUID.randomUUID().toString(), language)) } }) { nav.popBackStack("home", false) }
                }
                composable("friends") { FriendsScreen(app.api) }
                composable("profile") { ProfileScreen(app) }
                composable("settings") { SettingsScreen(app) }
                composable("duel") { DuelScreen(app) { nav.navigate("match/$it") } }
                composable("clash") { ClashScreen(app) { nav.navigate("match/$it") } }
                composable("match/{id}") { entry ->
                    SecureWindow()
                    MatchScreen(app.api, entry.arguments?.getString("id").orEmpty()) { nav.popBackStack("home", false) }
                }
                composable("ranking") { RankingScreen(app.api) }
            }
        }
    }
}
