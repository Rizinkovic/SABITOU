package com.songtechnologies.sabitou

import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.automirrored.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

import android.content.Intent
import android.os.Bundle
import androidx.compose.animation.*
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.platform.LocalContext
import androidx.activity.*
import androidx.activity.compose.setContent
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
        profile == null -> {
            val prefs = LocalContext.current.getSharedPreferences("settings", 0)
            var seen by remember { mutableStateOf(prefs.getBoolean("intro", false)) }
            if (seen) WelcomeScreen(app) else IntroScreen { prefs.edit().putBoolean("intro", true).apply(); seen = true }
        }
        !profile.onboarded -> if (app.boot != null) OnboardingScreen(app) else Screen { BigButton(stringResource(R.string.retry), app::reload) }
        else -> {
            val nav = rememberNavController()
            val route = nav.currentBackStackEntryAsState().value?.destination?.route
            val tabs = listOf(Triple("home", R.string.tab_home, Icons.Filled.Home), Triple("ranking", R.string.ranking, Icons.Filled.Leaderboard), Triple("friends", R.string.friends, Icons.Filled.Group), Triple("profile", R.string.profile, Icons.Filled.Person))
            val bar = tabs.any { it.first == route }
            Column {
            NavHost(nav, startDestination = "home",
                modifier = Modifier.weight(1f).then(if (bar) Modifier.consumeWindowInsets(WindowInsets.navigationBars) else Modifier),
                enterTransition = { fadeIn(tween(220)) + slideInHorizontally(tween(260)) { it / 6 } },
                exitTransition = { fadeOut(tween(150)) },
                popEnterTransition = { fadeIn(tween(220)) },
                popExitTransition = { fadeOut(tween(150)) + slideOutHorizontally(tween(220)) { it / 6 } }) {
                composable("home") {
                    LaunchedEffect(Unit) { app.reload() }
                    HomeScreen(app, onCourse = { nav.navigate("levels/$it") }, onCompetition = { nav.navigate("competition") }, onProfile = { nav.navigate("profile") }, onDuel = { nav.navigate("duel") }, onClash = { nav.navigate("clash") })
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
                composable("profile") {
                    Box {
                        ProfileScreen(app) { nav.navigate("stats") }
                        IconButton({ nav.navigate("settings") }, Modifier.align(Alignment.TopEnd).safeDrawingPadding()) { Icon(Icons.Filled.Settings, stringResource(R.string.settings)) }
                    }
                }
                composable("settings") { SettingsScreen(app) { nav.navigate("account") } }
                composable("account") { AccountScreen(app) }
                composable("stats") { StatsScreen(app) }
                composable("duel") { DuelScreen(app) { nav.navigate("match/$it") } }
                composable("clash") { ClashScreen(app) { nav.navigate("match/$it") } }
                composable("match/{id}") { entry ->
                    SecureWindow()
                    MatchScreen(app.api, entry.arguments?.getString("id").orEmpty()) { nav.popBackStack("home", false) }
                }
                composable("ranking") { RankingScreen(app.api, app.profile?.username) }
            }
            if (bar) NavigationBar {
                tabs.forEach { (to, label, icon) ->
                    NavigationBarItem(route == to, { nav.navigate(to) { popUpTo("home"); launchSingleTop = true } }, { Icon(icon, null) }, label = { Text(stringResource(label), maxLines = 1) })
                }
            }
            }
        }
    }
}
